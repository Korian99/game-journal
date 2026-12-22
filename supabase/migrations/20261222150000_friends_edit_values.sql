-- Amigos: "modificó" posts show what each field changed to ("Consola: Switch 2"),
-- not only its name. feed_edits keeps the new values beside the field names;
-- the game and record halves of one save still add up, and a later save that
-- day still replaces the post. Posts from before this keep their field names
-- and take the values the game has now.
alter table public.feed_edits add column changes jsonb not null default '{}'::jsonb;

update public.feed_edits e set changes = coalesce((
  select jsonb_object_agg(k, (coalesce(p.data, '{}'::jsonb) || g.data) -> k)
  from unnest(e.fields) k
  join public.games g on g.id = e.game_id
  left join lateral (
    select data from public.playthroughs
    where game_id = e.game_id and deleted_at is null order by updated_at desc limit 1
  ) p on true
), '{}'::jsonb);

-- The new values of the keys that changed, skipping the ones in skip.
create function private.changed_values(before jsonb, after jsonb, skip text[]) returns jsonb
language sql immutable set search_path='' as $$
  select coalesce(jsonb_object_agg(k, coalesce(after->k, 'null'::jsonb)), '{}'::jsonb)
  from unnest(private.changed_keys(before, after, skip)) k
$$;
revoke all on function private.changed_values(jsonb, jsonb, text[]) from public, anon, authenticated, service_role;

drop function private.record_feed_edit(uuid, uuid, text[]);
create function private.record_feed_edit(owner uuid, game uuid, changed jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare keys text[] := array(select jsonb_object_keys(coalesce(changed, '{}'::jsonb)) order by 1);
begin
  if coalesce(current_setting('game_journal.quiet_reviews', true), '') = 'on'
    or (select auth.uid()) is distinct from owner or cardinality(keys) = 0 then
    return;
  end if;
  insert into public.feed_edits as e (owner_id, game_id, day, at, fields, changes)
  values (owner, game, (now() at time zone 'America/Argentina/Buenos_Aires')::date, now(), keys, changed)
  on conflict (owner_id, game_id, day) do update set
    fields = case when e.at = excluded.at
      then array(select distinct unnest(e.fields || excluded.fields) order by 1)
      else excluded.fields end,
    changes = case when e.at = excluded.at then e.changes || excluded.changes else excluded.changes end,
    at = excluded.at;
end $$;
revoke all on function private.record_feed_edit(uuid, uuid, jsonb) from public, anon, authenticated, service_role;

create or replace function private.playthrough_feed_edit() returns trigger
language plpgsql security definer set search_path='' as $$
declare skip text[] := array['started', 'finished', 'rating', 'reason', 'notes'];
begin
  if new.started_playing_at is distinct from old.started_playing_at
    or new.finished_playing_at is distinct from old.finished_playing_at then
    skip := array_append(skip, 'status');
  end if;
  perform private.record_feed_edit(new.owner_id, new.game_id, private.changed_values(old.data, new.data, skip));
  return null;
end $$;

create or replace function private.game_feed_edit() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  perform private.record_feed_edit(new.owner_id, new.id, private.changed_values(old.data, new.data, '{}'));
  return null;
end $$;

-- The timeline's "modificó" posts carry the new values.
create or replace function public.read_friend_feed(
  before timestamptz default null, max_items int default 30,
  before_kind text default null, before_id uuid default null
)
returns jsonb language sql stable security definer set search_path='' as $$
  with me as (select (select auth.uid()) as id where private.is_member()),
  shown as (
    select f.member_id as owner, m.display_name as name, f.show_reviews, f.show_sessions, f.show_details, false as mine
    from public.friendships f
    join me on f.friend_id = me.id
    join public.members m on m.id = f.member_id and m.active
    union all
    select me.id, m.display_name, true, true, true, true
    from me join public.members m on m.id = me.id
  ),
  items as (
    select 'review' as kind, p.id, p.reviewed_at as at, s.owner, s.name, s.mine, g.data as game,
      jsonb_build_object(
        'status', p.data->'status',
        'rating', p.data->'rating',
        'reason', case when s.show_details then nullif(btrim(coalesce(p.data->>'reason', '')), '') end,
        'comments', case when s.show_details then nullif(btrim(coalesce(p.data->>'notes', '')), '') end
      ) as detail
    from shown s
    join public.playthroughs p on p.owner_id = s.owner and p.deleted_at is null and p.reviewed_at is not null
    join public.games g on g.id = p.game_id
    where s.show_reviews and (before is null or p.reviewed_at <= before)
    union all
    select 'session', ps.id, ps.created_at, s.owner, s.name, s.mine, g.data,
      jsonb_build_object('playedOn', ps.played_on, 'hours', ps.hours, 'note', ps.note, 'status', p.data->'status')
    from shown s
    join public.play_sessions ps on ps.owner_id = s.owner
    join public.playthroughs p on p.id = ps.entry_id and p.deleted_at is null
    join public.games g on g.id = p.game_id
    where s.show_sessions and (before is null or ps.created_at <= before)
    union all
    select 'started', p.id, p.started_playing_at, s.owner, s.name, s.mine, g.data,
      jsonb_build_object('status', p.data->'status', 'device', nullif(btrim(coalesce(p.data->>'device', '')), ''))
    from shown s
    join public.playthroughs p on p.owner_id = s.owner and p.deleted_at is null and p.started_playing_at is not null
    join public.games g on g.id = p.game_id
    where s.show_sessions and (before is null or p.started_playing_at <= before)
    union all
    select 'finished', p.id, p.finished_playing_at, s.owner, s.name, s.mine, g.data,
      jsonb_build_object(
        'status', p.data->'status',
        'device', nullif(btrim(coalesce(p.data->>'device', '')), ''),
        'rating', case when s.show_reviews then p.data->'rating' end
      )
    from shown s
    join public.playthroughs p on p.owner_id = s.owner and p.deleted_at is null and p.finished_playing_at is not null
    join public.games g on g.id = p.game_id
    where s.show_sessions and (before is null or p.finished_playing_at <= before)
    union all
    select 'edit', e.id, e.at, s.owner, s.name, s.mine, g.data,
      jsonb_build_object('fields', to_jsonb(e.fields), 'changes', e.changes, 'status', (
        select p.data->'status' from public.playthroughs p
        where p.game_id = e.game_id and p.deleted_at is null order by p.updated_at desc limit 1))
    from shown s
    join public.feed_edits e on e.owner_id = s.owner
    join public.games g on g.id = e.game_id
    where s.show_sessions and (before is null or e.at <= before)
      and exists(select 1 from public.playthroughs p where p.game_id = e.game_id and p.deleted_at is null)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'kind', kind, 'id', id, 'at', at, 'friendId', owner, 'friend', name, 'mine', mine,
    'title', game->'title', 'cover', game->'cover') || detail order by at desc, kind, id), '[]'::jsonb)
  from (
    select * from items
    where before is null or at < before or (kind, id) > (before_kind, before_id)
    order by at desc, kind, id limit greatest(1, least(coalesce(max_items, 30), 100))
  ) page
$$;
