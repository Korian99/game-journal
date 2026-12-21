-- Amigos: "terminó" and "lo dejó" posts. finished_playing_at records when a
-- game moves to Terminado or Abandonado, or when its "Terminé" date
-- (data.finished) is filled in or changed while it is in one of them. The
-- Sheets import and backup restores run with game_journal.quiet_reviews and
-- leave it alone.
alter table public.playthroughs add column finished_playing_at timestamptz;
create index playthroughs_finished_playing on public.playthroughs(finished_playing_at desc)
  where finished_playing_at is not null and deleted_at is null;

create function private.stamp_finished_playing() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if coalesce(current_setting('game_journal.quiet_reviews', true), '') = 'on' then
    return new;
  end if;
  if new.data->>'status' in ('completed', 'abandoned')
    and (tg_op = 'INSERT'
      or coalesce(old.data->>'status', '') is distinct from new.data->>'status'
      or (nullif(btrim(coalesce(new.data->>'finished', '')), '') is not null
        and btrim(coalesce(new.data->>'finished', '')) <> btrim(coalesce(old.data->>'finished', '')))) then
    new.finished_playing_at := clock_timestamp();
  elsif tg_op = 'UPDATE' then
    new.finished_playing_at := old.finished_playing_at;
  end if;
  return new;
end $$;
revoke all on function private.stamp_finished_playing() from public, anon, authenticated, service_role;
create trigger stamp_finished_playing before insert or update of data, finished_playing_at on public.playthroughs
  for each row execute function private.stamp_finished_playing();

-- Day one shows games finished or dropped in the last 30 days, dated on that
-- Terminé day. Dropped games without a Terminé date can't be dated and are left out.
-- The app stores dates as DD/MM/YYYY; older rows may use YYYY-MM-DD.
select set_config('game_journal.quiet_reviews', 'on', false);
with finished as (
  select id, case
      when data->>'finished' ~ '^\d{4}-\d{2}-\d{2}$' then to_date(data->>'finished', 'YYYY-MM-DD')
      when data->>'finished' ~ '^\d{1,2}/\d{1,2}/\d{4}$' then to_date(data->>'finished', 'DD/MM/YYYY')
    end as day
  from public.playthroughs
  where deleted_at is null and data->>'status' in ('completed', 'abandoned')
)
update public.playthroughs p
  set finished_playing_at = (f.day + time '12:00') at time zone 'America/Argentina/Buenos_Aires'
  from finished f
  where p.id = f.id and f.day > current_date - 30 and f.day <= current_date;
select set_config('game_journal.quiet_reviews', '', false);

-- The timeline gains "terminó" / "lo dejó" posts. Like "empezó a jugar", they follow each
-- friend's Sesiones switch; the score shows only with their Reseñas switch.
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
    where s.show_sessions and (before is null or p.finished_playing_at < before)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'kind', kind, 'id', id, 'at', at, 'friendId', owner, 'friend', name, 'mine', mine,
    'title', game->'title', 'cover', game->'cover') || detail order by at desc, kind, id), '[]'::jsonb)
  from (select * from items order by at desc, kind, id limit greatest(1, least(coalesce(max_items, 30), 100))) page
$$;
