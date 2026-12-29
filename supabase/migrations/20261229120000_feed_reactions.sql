-- Amigos: reactions. A friend's post can get any of six emojis from each
-- person. The feed has no table of its own, so a reaction names the post by its
-- kind and id, the same pair the timeline uses.
create table public.feed_reactions (
  post_id uuid not null,
  kind text not null check (kind in ('review', 'session', 'started', 'finished', 'edit')),
  member_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (emoji in ('👍', '🔥', '😂', '😮', '😢', '💩')),
  created_at timestamptz not null default clock_timestamp(),
  primary key (post_id, kind, member_id, emoji)
);
create index feed_reactions_member on public.feed_reactions(member_id);
alter table public.feed_reactions enable row level security;
revoke all on public.feed_reactions from public, anon, authenticated;

-- A post_id can't be a foreign key, so deleting what it points to cleans up here.
create function private.drop_feed_reactions() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  delete from public.feed_reactions where post_id = old.id;
  return null;
end $$;
revoke all on function private.drop_feed_reactions() from public, anon, authenticated, service_role;
create trigger drop_feed_reactions after delete on public.playthroughs
  for each row execute function private.drop_feed_reactions();
create trigger drop_feed_reactions after delete on public.play_sessions
  for each row execute function private.drop_feed_reactions();
create trigger drop_feed_reactions after delete on public.feed_edits
  for each row execute function private.drop_feed_reactions();

-- Whether this is a friend's post that the timeline shows you. It follows the
-- same switches as read_friend_feed. Your own posts don't count.
create function private.sees_friend_post(post_kind text, post uuid) returns boolean
language sql stable security definer set search_path='' as $$
  with shown as (
    select f.member_id as owner, f.show_reviews, f.show_sessions
    from public.friendships f
    join public.members m on m.id = f.member_id and m.active
    where f.friend_id = (select auth.uid()) and private.is_member()
  )
  select case post_kind
    when 'session' then exists(
      select 1 from public.play_sessions ps
      join shown s on s.owner = ps.owner_id and s.show_sessions
      join public.playthroughs p on p.id = ps.entry_id and p.deleted_at is null
      where ps.id = post)
    when 'edit' then exists(
      select 1 from public.feed_edits e
      join shown s on s.owner = e.owner_id and s.show_sessions
      join public.playthroughs p on p.game_id = e.game_id and p.deleted_at is null
      where e.id = post)
    else exists(
      select 1 from public.playthroughs p
      join shown s on s.owner = p.owner_id
      where p.id = post and p.deleted_at is null and case post_kind
        when 'review' then s.show_reviews and p.reviewed_at is not null
        when 'started' then s.show_sessions and p.started_playing_at is not null
        when 'finished' then s.show_sessions and p.finished_playing_at is not null
        else false end)
  end
$$;
revoke all on function private.sees_friend_post(text, uuid) from public, anon, authenticated, service_role;

create function public.set_feed_reaction(post_kind text, post uuid, reaction text, active boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not private.is_member() then raise exception 'No autorizado' using errcode = '42501'; end if;
  -- Yours can always be taken back, also from a post you no longer see.
  if not active then
    delete from public.feed_reactions
      where post_id = post and kind = post_kind and emoji = reaction and member_id = (select auth.uid());
    return;
  end if;
  if not private.sees_friend_post(post_kind, post) then raise exception 'NOT_FOUND'; end if;
  insert into public.feed_reactions(post_id, kind, member_id, emoji)
    values (post, post_kind, (select auth.uid()), reaction)
  on conflict do nothing;
end $$;
revoke all on function public.set_feed_reaction(text, uuid, text, boolean) from public, anon;
grant execute on function public.set_feed_reaction(text, uuid, text, boolean) to authenticated;

-- Each post now carries its reactions. You see your own and your friends'.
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
    'title', game->'title', 'cover', game->'cover', 'reactions', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'emoji', r.emoji, 'by', r.member_id, 'name', m.display_name, 'mine', r.member_id = me.id)
        order by r.created_at, r.member_id, r.emoji), '[]'::jsonb)
      from public.feed_reactions r
      join me on true
      join public.members m on m.id = r.member_id and m.active
      where r.post_id = page.id and r.kind = page.kind and (r.member_id = me.id or exists(
        select 1 from public.friendships f where f.member_id = r.member_id and f.friend_id = me.id))
    )) || detail order by at desc, kind, id), '[]'::jsonb)
  from (
    select * from items
    where before is null or at < before or (kind, id) > (before_kind, before_id)
    order by at desc, kind, id limit greatest(1, least(coalesce(max_items, 30), 100))
  ) page
$$;
