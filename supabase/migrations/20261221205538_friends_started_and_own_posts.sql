-- Amigos: "empezó a jugar" posts and your own posts in the timeline.
-- started_playing_at records when "Empecé" (data.started) is filled in or
-- changed while the game is Jugando. The app fills Empecé when a game moves to
-- Jugando, so this is that moment, with its time for the timeline. A game that
-- goes back to Jugando with its Empecé date already set doesn't post again.
-- The Sheets import and backup restores run with game_journal.quiet_reviews
-- and leave it alone.
alter table public.playthroughs add column started_playing_at timestamptz;
create index playthroughs_started_playing on public.playthroughs(started_playing_at desc)
  where started_playing_at is not null and deleted_at is null;

create function private.stamp_started_playing() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if coalesce(current_setting('game_journal.quiet_reviews', true), '') = 'on' then
    return new;
  end if;
  if new.data->>'status' = 'playing'
    and nullif(btrim(coalesce(new.data->>'started', '')), '') is not null
    and (tg_op = 'INSERT'
      or btrim(coalesce(new.data->>'started', '')) <> btrim(coalesce(old.data->>'started', ''))) then
    new.started_playing_at := clock_timestamp();
  elsif tg_op = 'UPDATE' then
    new.started_playing_at := old.started_playing_at;
  end if;
  return new;
end $$;
revoke all on function private.stamp_started_playing() from public, anon, authenticated, service_role;
create trigger stamp_started_playing before insert or update of data, started_playing_at on public.playthroughs
  for each row execute function private.stamp_started_playing();

-- Day one shows games in Jugando whose Empecé is in the last 30 days, dated
-- on that Empecé day. The app stores Empecé as DD/MM/YYYY; older rows may
-- use YYYY-MM-DD.
select set_config('game_journal.quiet_reviews', 'on', false);
with started as (
  select id, case
      when data->>'started' ~ '^\d{4}-\d{2}-\d{2}$' then to_date(data->>'started', 'YYYY-MM-DD')
      when data->>'started' ~ '^\d{1,2}/\d{1,2}/\d{4}$' then to_date(data->>'started', 'DD/MM/YYYY')
    end as day
  from public.playthroughs
  where deleted_at is null and data->>'status' = 'playing'
)
update public.playthroughs p
  set started_playing_at = (s.day + time '12:00') at time zone 'America/Argentina/Buenos_Aires'
  from started s
  where p.id = s.id and s.day > current_date - 30 and s.day <= current_date;
select set_config('game_journal.quiet_reviews', '', false);

-- The timeline: your own posts and your friends' posts, newest first, as an
-- explicit safe projection. "Empezó a jugar" follows each friend's Sesiones switch.
create or replace function public.read_friend_feed(before timestamptz default null, max_items int default 30)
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
    where s.show_reviews and (before is null or p.reviewed_at < before)
    union all
    select 'session', ps.id, ps.created_at, s.owner, s.name, s.mine, g.data,
      jsonb_build_object('playedOn', ps.played_on, 'hours', ps.hours, 'note', ps.note, 'status', p.data->'status')
    from shown s
    join public.play_sessions ps on ps.owner_id = s.owner
    join public.playthroughs p on p.id = ps.entry_id and p.deleted_at is null
    join public.games g on g.id = p.game_id
    where s.show_sessions and (before is null or ps.created_at < before)
    union all
    select 'started', p.id, p.started_playing_at, s.owner, s.name, s.mine, g.data,
      jsonb_build_object('status', p.data->'status', 'device', nullif(btrim(coalesce(p.data->>'device', '')), ''))
    from shown s
    join public.playthroughs p on p.owner_id = s.owner and p.deleted_at is null and p.started_playing_at is not null
    join public.games g on g.id = p.game_id
    where s.show_sessions and (before is null or p.started_playing_at < before)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'kind', kind, 'id', id, 'at', at, 'friendId', owner, 'friend', name, 'mine', mine,
    'title', game->'title', 'cover', game->'cover') || detail order by at desc, kind, id), '[]'::jsonb)
  from (select * from items order by at desc, kind, id limit greatest(1, least(coalesce(max_items, 30), 100))) page
$$;
