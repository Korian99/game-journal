-- Amigos: paging back skipped posts that share their time with the last post of
-- a page, such as the "empezó a jugar" and "terminó" posts of one save. The
-- next page now starts after that exact post: its time, kind and id. Without
-- the kind and id it pages by time alone, as the app did before.
-- A new signature replaces the old one: two versions with defaults would make
-- the API's calls ambiguous.
drop function public.read_friend_feed(timestamptz, int);
create function public.read_friend_feed(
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
      jsonb_build_object('fields', to_jsonb(e.fields), 'status', (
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

revoke all on function public.read_friend_feed(timestamptz, int, text, uuid) from public, anon;
grant execute on function public.read_friend_feed(timestamptz, int, text, uuid) to authenticated;
