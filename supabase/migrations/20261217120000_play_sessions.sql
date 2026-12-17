-- Play sessions: short dated notes about a game, kept apart from the entry data.
create table public.play_sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  entry_id uuid not null references public.playthroughs(id) on delete cascade,
  played_on date not null check (played_on between date '1970-01-01' and date '2200-12-31'),
  note text not null check (char_length(btrim(note)) between 1 and 2000),
  hours numeric(5,2) check (hours is null or (hours > 0 and hours <= 24)),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);
create index play_sessions_entry on public.play_sessions(owner_id, entry_id, played_on desc);

alter table public.play_sessions enable row level security;
revoke all on public.play_sessions from public, anon, authenticated;
grant select, insert, delete on public.play_sessions to authenticated;
-- A session never moves to another game or owner.
grant update(played_on, note, hours) on public.play_sessions to authenticated;
grant all on public.play_sessions to service_role;

-- Sessions of a game in the trash stay readable and are restored with it,
-- but can only be written while the game is active.
create function private.owns_active_entry(entry uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.playthroughs p
    where p.id = entry and p.owner_id = (select auth.uid()) and p.deleted_at is null)
$$;
revoke all on function private.owns_active_entry(uuid) from public, anon, authenticated, service_role;
grant execute on function private.owns_active_entry(uuid) to authenticated;

create policy play_sessions_read on public.play_sessions for select to authenticated
  using (private.is_member() and owner_id = (select auth.uid()));
create policy play_sessions_insert on public.play_sessions for insert to authenticated
  with check (private.is_member() and owner_id = (select auth.uid()) and private.owns_active_entry(entry_id));
create policy play_sessions_update on public.play_sessions for update to authenticated
  using (private.is_member() and owner_id = (select auth.uid()) and private.owns_active_entry(entry_id))
  with check (private.is_member() and owner_id = (select auth.uid()) and private.owns_active_entry(entry_id));
create policy play_sessions_delete on public.play_sessions for delete to authenticated
  using (private.is_member() and owner_id = (select auth.uid()) and private.owns_active_entry(entry_id));

create function private.touch_play_session() returns trigger
language plpgsql set search_path='' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;
revoke all on function private.touch_play_session() from public, anon, authenticated, service_role;
create trigger touch_play_session before update on public.play_sessions
  for each row execute function private.touch_play_session();

-- Snapshot format 9 adds play sessions.
create or replace function private.capture_daily_backup(member_id uuid) returns uuid
language plpgsql security invoker set search_path='' as $$
declare run uuid; snapshot jsonb; stamp timestamptz := clock_timestamp();
begin
  perform pg_advisory_xact_lock(hashtextextended('game-journal-backup:' || member_id::text, 0));
  select r.id into run from public.backup_runs r
    join private.backup_snapshots s on s.run_id=r.id
    where r.owner_id=member_id and r.status='succeeded'
      and r.backup_day=(stamp at time zone 'America/Argentina/Buenos_Aires')::date
    order by r.completed_at desc limit 1;
  if run is not null then return run; end if;
  insert into public.backup_runs(owner_id,status) values(member_id,'running') returning id into run;
  begin
    -- One SQL statement gives all source tables the same MVCC snapshot.
    select jsonb_build_object(
      'version',9,'kind','game-journal-daily','ownerId',member_id,'exportedAt',stamp,
      'records',coalesce((select jsonb_agg(g.data||p.data||jsonb_build_object(
        'id',p.id,'gameId',g.id,'sourceKey',coalesce(p.source_key,''),
        'sourceSnapshot',p.source_snapshot,'updated_at',p.updated_at) order by p.id)
        from public.playthroughs p join public.games g on g.id=p.game_id and g.owner_id=p.owner_id
        where p.owner_id=member_id and p.deleted_at is null),'[]'::jsonb),
      'trash',coalesce((select jsonb_agg(g.data||p.data||jsonb_build_object('id',p.id,'gameId',g.id,'deleted_at',p.deleted_at,'updated_at',p.updated_at,'sourceKey',coalesce(p.source_key,''),'sourceSnapshot',p.source_snapshot)) from public.playthroughs p join public.games g on g.id=p.game_id and g.owner_id=p.owner_id where p.owner_id=member_id and p.deleted_at is not null),'[]'::jsonb),
      'offers',coalesce((select jsonb_agg(to_jsonb(o) order by o.id) from public.offers o where o.owner_id=member_id),'[]'::jsonb),
      'priceHistory',coalesce((select jsonb_agg(to_jsonb(h) order by h.id) from public.price_history h where h.owner_id=member_id),'[]'::jsonb),
      'sourceTables',jsonb_build_object(
        'member_appearance',(select to_jsonb(a) from public.member_appearance a where a.member_id=$1),
        'play_sessions',coalesce((select jsonb_agg(to_jsonb(ps) order by ps.entry_id,ps.played_on,ps.id) from public.play_sessions ps where ps.owner_id=member_id),'[]'::jsonb),
        'games',coalesce((select jsonb_agg(to_jsonb(g) order by g.id) from public.games g where g.owner_id=member_id),'[]'::jsonb),
        'game_series',coalesce((select jsonb_agg(to_jsonb(s) order by s.id) from public.game_series s where s.owner_id=member_id),'[]'::jsonb),
        'game_series_members',coalesce((select jsonb_agg(to_jsonb(sm) order by sm.series_id,sm.position) from public.game_series_members sm where sm.owner_id=member_id),'[]'::jsonb),
        'playthroughs',coalesce((select jsonb_agg(to_jsonb(p) order by p.id) from public.playthroughs p where p.owner_id=member_id),'[]'::jsonb),
        'imports',coalesce((select jsonb_agg(to_jsonb(i) order by i.id) from public.imports i where i.owner_id=member_id),'[]'::jsonb),
        'shared_entries',coalesce((select jsonb_agg(to_jsonb(s) order by s.id) from public.shared_entries s where s.owner_id=member_id),'[]'::jsonb),
        'notifications',coalesce((select jsonb_agg(to_jsonb(n) order by n.id) from public.notifications n where n.owner_id=member_id),'[]'::jsonb),
        'scoring_guide',coalesce((select jsonb_agg(to_jsonb(s) order by s.score_threshold desc) from public.scoring_guide s where s.owner_id=member_id),'[]'::jsonb),
        'data_check_preferences',coalesce((select jsonb_agg(to_jsonb(c)) from public.data_check_preferences c where c.owner_id=member_id),'[]'::jsonb),
        'data_check_dismissals',coalesce((select jsonb_agg(to_jsonb(d) order by d.entry_id,d.kind) from public.data_check_dismissals d where d.owner_id=member_id),'[]'::jsonb),
        'notification_preferences',(select to_jsonb(pref) from public.notification_preferences pref where pref.owner_id=member_id),
        'member',(select to_jsonb(m) from public.members m where m.id=member_id)
      )
    ) into snapshot;
    insert into private.backup_snapshots(run_id,owner_id,payload) values(run,member_id,snapshot);
    update public.backup_runs set status='succeeded',completed_at=clock_timestamp(),
      record_count=jsonb_array_length(snapshot->'records'),
      offer_count=jsonb_array_length(snapshot->'offers'),
      history_count=jsonb_array_length(snapshot->'priceHistory'),
      byte_count=octet_length(snapshot::text),
      sha256=encode(extensions.digest(snapshot::text,'sha256'),'hex')
    where id=run;
    -- Keep the latest 30 successful snapshots, never prune after a failed capture.
    delete from private.backup_snapshots s where s.owner_id=member_id and s.run_id in (
      select r.id from public.backup_runs r join private.backup_snapshots b on b.run_id=r.id
      where r.owner_id=member_id and r.status='succeeded'
      order by r.completed_at desc,r.id desc offset 30
    );
    delete from public.backup_runs r where r.owner_id=member_id
      and r.started_at < stamp-interval '90 days'
      and not exists(select 1 from private.backup_snapshots s where s.run_id=r.id);
  exception when others then
    -- The subtransaction rolls back a partial snapshot. No payloads/errors in public logs.
    update public.backup_runs set status='failed',completed_at=clock_timestamp(),error_code=sqlstate
      where id=run;
  end;
  return run;
end $$;

