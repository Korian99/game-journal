-- Friends and the Amigos feed.
-- Every member starts as a friend of every other active member. Either side can
-- end the friendship (both directions go) or add the other back later.
-- A row (member_id, friend_id) means member_id is friends with friend_id, and
-- its switches say what member_id shows friend_id. Both directions always exist
-- together, because only the functions below add or remove rows.
create table public.friendships (
  member_id uuid not null references public.members(id) on delete cascade,
  friend_id uuid not null references public.members(id) on delete cascade,
  show_reviews boolean not null default true,
  show_sessions boolean not null default true,
  show_details boolean not null default true,
  created_at timestamptz not null default clock_timestamp(),
  primary key (member_id, friend_id),
  check (member_id <> friend_id)
);
create index friendships_friend on public.friendships(friend_id);

alter table public.friendships enable row level security;
revoke all on public.friendships from public, anon, authenticated;
grant select on public.friendships to authenticated;
grant update(show_reviews, show_sessions, show_details) on public.friendships to authenticated;
grant all on public.friendships to service_role;
create policy friendships_read on public.friendships for select to authenticated
  using (private.is_member() and member_id = (select auth.uid()));
create policy friendships_update on public.friendships for update to authenticated
  using (private.is_member() and member_id = (select auth.uid()))
  with check (private.is_member() and member_id = (select auth.uid()));

-- New members become friends with everyone already in the app.
create function private.befriend_new_member() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.active then
    insert into public.friendships(member_id, friend_id)
      select new.id, m.id from public.members m where m.active and m.id <> new.id
      union all
      select m.id, new.id from public.members m where m.active and m.id <> new.id
    on conflict do nothing;
  end if;
  return null;
end $$;
revoke all on function private.befriend_new_member() from public, anon, authenticated, service_role;
create trigger befriend_new_member after insert on public.members
  for each row execute function private.befriend_new_member();

insert into public.friendships(member_id, friend_id)
  select a.id, b.id from public.members a join public.members b on a.id <> b.id
  where a.active and b.active
on conflict do nothing;

create function public.add_friend(friend uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not private.is_member() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if friend = (select auth.uid()) or not exists(select 1 from public.members where id = friend and active) then
    raise exception 'Persona inválida' using errcode = '22023';
  end if;
  insert into public.friendships(member_id, friend_id)
    values ((select auth.uid()), friend), (friend, (select auth.uid()))
  on conflict do nothing;
end $$;

create function public.remove_friend(friend uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not private.is_member() then raise exception 'No autorizado' using errcode = '42501'; end if;
  delete from public.friendships
    where (member_id = (select auth.uid()) and friend_id = friend)
       or (member_id = friend and friend_id = (select auth.uid()));
end $$;
revoke all on function public.add_friend(uuid), public.remove_friend(uuid) from public, anon;
grant execute on function public.add_friend(uuid), public.remove_friend(uuid) to authenticated;

-- Names. Invites store the email as the name; show only the part before the @.
create function private.short_member_name() returns trigger
language plpgsql set search_path='' as $$
begin
  if position('@' in new.display_name) > 1 then
    new.display_name := left(split_part(new.display_name, '@', 1), 40);
  end if;
  return new;
end $$;
revoke all on function private.short_member_name() from public, anon, authenticated, service_role;
create trigger short_member_name before insert on public.members
  for each row execute function private.short_member_name();
update public.members set display_name = left(split_part(display_name, '@', 1), 40)
  where position('@' in display_name) > 1;

-- Each person can rename themselves; the admin can rename anyone.
create function public.set_member_name(target uuid, name text) returns void
language plpgsql security definer set search_path='' as $$
declare clean text := btrim(coalesce(name, ''));
begin
  if not private.is_member() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if target <> (select auth.uid()) and not exists(
    select 1 from public.members where id = (select auth.uid()) and active and role = 'admin'
  ) then raise exception 'Solo administrador' using errcode = '42501'; end if;
  if char_length(clean) not between 1 and 40 then
    raise exception 'El nombre debe tener entre 1 y 40 caracteres' using errcode = '22023';
  end if;
  update public.members set display_name = clean where id = target;
  if not found then raise exception 'Persona inválida' using errcode = '22023'; end if;
end $$;
revoke all on function public.set_member_name(uuid, text) from public, anon;
grant execute on function public.set_member_name(uuid, text) to authenticated;

-- Reviews. reviewed_at moves when the score, "Por qué" or "Comentarios
-- adicionales" change to a non-empty value. Bulk paths (Sheets import, backup
-- restore) set game_journal.quiet_reviews so they don't flood friends' feeds.
alter table public.playthroughs add column reviewed_at timestamptz;
create index playthroughs_reviewed on public.playthroughs(reviewed_at desc)
  where reviewed_at is not null and deleted_at is null;

create function private.review_fields(data jsonb) returns jsonb
language sql immutable set search_path='' as $$
  select jsonb_build_object(
    'rating', nullif(data->'rating', 'null'::jsonb),
    'reason', nullif(btrim(coalesce(data->>'reason', '')), ''),
    'notes', nullif(btrim(coalesce(data->>'notes', '')), ''))
$$;
revoke all on function private.review_fields(jsonb) from public, anon, authenticated, service_role;

create function private.stamp_review() returns trigger
language plpgsql security definer set search_path='' as $$
declare fields jsonb := jsonb_strip_nulls(private.review_fields(new.data));
begin
  if coalesce(current_setting('game_journal.quiet_reviews', true), '') = 'on' then
    return new;
  end if;
  if fields <> '{}'::jsonb and (tg_op = 'INSERT'
    or fields is distinct from jsonb_strip_nulls(private.review_fields(old.data))) then
    new.reviewed_at := clock_timestamp();
  elsif tg_op = 'UPDATE' then
    new.reviewed_at := old.reviewed_at;
  end if;
  return new;
end $$;
revoke all on function private.stamp_review() from public, anon, authenticated, service_role;
create trigger stamp_review before insert or update of data, reviewed_at on public.playthroughs
  for each row execute function private.stamp_review();

-- The Sheets import runs quietly. Setting the flag on the function itself
-- (alter function ... set) needs a superuser on Supabase, so the import moves
-- to private and a thin public wrapper sets it. Redefine private.apply_import
-- for import changes, not this wrapper.
alter function public.apply_import(uuid, jsonb) set schema private;
create function public.apply_import(batch_id uuid, resolutions jsonb default '{}')
returns int language plpgsql security invoker set search_path='' as $$
declare applied int;
begin
  perform set_config('game_journal.quiet_reviews', 'on', true);
  applied := private.apply_import(batch_id, resolutions);
  perform set_config('game_journal.quiet_reviews', '', true);
  return applied;
end $$;
revoke all on function private.apply_import(uuid, jsonb), public.apply_import(uuid, jsonb) from public, anon;
grant execute on function private.apply_import(uuid, jsonb), public.apply_import(uuid, jsonb) to authenticated;

-- Day one shows the last 30 days of reviews.
select set_config('game_journal.quiet_reviews', 'on', false);
update public.playthroughs set reviewed_at = updated_at
  where deleted_at is null and updated_at > now() - interval '30 days'
    and jsonb_strip_nulls(private.review_fields(data)) <> '{}'::jsonb;
select set_config('game_journal.quiet_reviews', '', false);

-- The feed: friends' reviews and sessions, newest first, as an explicit safe
-- projection. A friend sees a kind of post only while its switch is on.
create function public.read_friend_feed(before timestamptz default null, max_items int default 30)
returns jsonb language sql stable security definer set search_path='' as $$
  with me as (select (select auth.uid()) as id where private.is_member()),
  shown as (
    select f.member_id as owner, m.display_name as name, f.show_reviews, f.show_sessions, f.show_details
    from public.friendships f
    join me on f.friend_id = me.id
    join public.members m on m.id = f.member_id and m.active
  ),
  items as (
    select 'review' as kind, p.id, p.reviewed_at as at, s.owner, s.name, g.data as game,
      jsonb_build_object(
        'status', p.data->'status',
        'rating', p.data->'rating',
        'reason', case when s.show_details then nullif(btrim(coalesce(p.data->>'reason', '')), '') end,
        'comments', case when s.show_details then nullif(btrim(coalesce(p.data->>'notes', '')), '') end
      ) as detail
    from shown s
    join public.playthroughs p on p.owner_id = s.owner and p.deleted_at is null and p.reviewed_at is not null
    join public.games g on g.id = p.game_id
    where s.show_reviews and (before is null or p.reviewed_at < before)
    union all
    select 'session', ps.id, ps.created_at, s.owner, s.name, g.data,
      jsonb_build_object('playedOn', ps.played_on, 'hours', ps.hours, 'note', ps.note, 'status', p.data->'status')
    from shown s
    join public.play_sessions ps on ps.owner_id = s.owner
    join public.playthroughs p on p.id = ps.entry_id and p.deleted_at is null
    join public.games g on g.id = p.game_id
    where s.show_sessions and (before is null or ps.created_at < before)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'kind', kind, 'id', id, 'at', at, 'friendId', owner, 'friend', name,
    'title', game->'title', 'cover', game->'cover') || detail order by at desc, id), '[]'::jsonb)
  from (select * from items order by at desc, id limit greatest(1, least(coalesce(max_items, 30), 100))) page
$$;
-- Deliberate SECURITY DEFINER: returns only the projection above, gated by a live friendship.
revoke all on function public.read_friend_feed(timestamptz, int) from public, anon;
grant execute on function public.read_friend_feed(timestamptz, int) to authenticated;
