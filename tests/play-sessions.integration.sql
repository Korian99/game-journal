-- Synthetic accounts in an isolated disposable database only.
begin;
insert into auth.users(id,email) values
 ('86868686-1111-4111-8111-111111111111','sessions-one@example.invalid'),
 ('86868686-2222-4222-8222-222222222222','sessions-two@example.invalid');
insert into public.members(id,display_name,active) values
 ('86868686-1111-4111-8111-111111111111','Sessions one',true),
 ('86868686-2222-4222-8222-222222222222','Sessions two',true);
insert into public.games(id,owner_id,data) values
 ('86868686-aaaa-4aaa-8aaa-aaaaaaaaaaa1','86868686-1111-4111-8111-111111111111','{"title":"Mine"}'),
 ('86868686-aaaa-4aaa-8aaa-aaaaaaaaaaa2','86868686-2222-4222-8222-222222222222','{"title":"Theirs"}');
insert into public.playthroughs(id,owner_id,game_id,data) values
 ('86868686-bbbb-4bbb-8bbb-bbbbbbbbbbb1','86868686-1111-4111-8111-111111111111','86868686-aaaa-4aaa-8aaa-aaaaaaaaaaa1','{"status":"wishlist"}'),
 ('86868686-bbbb-4bbb-8bbb-bbbbbbbbbbb2','86868686-2222-4222-8222-222222222222','86868686-aaaa-4aaa-8aaa-aaaaaaaaaaa2','{"status":"playing"}');
set local role authenticated;
select set_config('request.jwt.claim.sub','86868686-1111-4111-8111-111111111111',true);
do $$declare sid uuid; stamp timestamptz; affected integer;begin
  insert into public.play_sessions(owner_id,entry_id,played_on,note,hours)
    values(auth.uid(),'86868686-bbbb-4bbb-8bbb-bbbbbbbbbbb1','2026-12-16','Primer jefe',1.5)
    returning id,updated_at into sid,stamp;
  -- Any list, and the entry itself is untouched.
  if (select data from public.playthroughs where id='86868686-bbbb-4bbb-8bbb-bbbbbbbbbbb1')<>'{"status":"wishlist"}'::jsonb
    then raise exception 'Entry changed'; end if;
  update public.play_sessions set note='Primer jefe, otra vez',hours=null where id=sid;
  if (select updated_at from public.play_sessions where id=sid)<=stamp then raise exception 'updated_at not touched'; end if;
  begin
    update public.play_sessions set entry_id='86868686-bbbb-4bbb-8bbb-bbbbbbbbbbb2' where id=sid;
    raise exception 'Session moved to another game';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.play_sessions(owner_id,entry_id,played_on,note)
      values(auth.uid(),'86868686-bbbb-4bbb-8bbb-bbbbbbbbbbb2','2026-12-16','Not my game');
    raise exception 'Session on someone else''s game';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.play_sessions(owner_id,entry_id,played_on,note)
      values('86868686-2222-4222-8222-222222222222','86868686-bbbb-4bbb-8bbb-bbbbbbbbbbb2','2026-12-16','As someone else');
    raise exception 'Cross-owner insert';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.play_sessions(owner_id,entry_id,played_on,note,hours)
      values(auth.uid(),'86868686-bbbb-4bbb-8bbb-bbbbbbbbbbb1','2026-12-16','Too long',25);
    raise exception 'Hours over 24 accepted';
  exception when check_violation then null; end;
  begin
    insert into public.play_sessions(owner_id,entry_id,played_on,note)
      values(auth.uid(),'86868686-bbbb-4bbb-8bbb-bbbbbbbbbbb1','2026-12-16','   ');
    raise exception 'Blank note accepted';
  exception when check_violation then null; end;
  -- A game in the trash keeps its sessions read-only.
  perform public.trash_record('86868686-bbbb-4bbb-8bbb-bbbbbbbbbbb1');
  if not exists(select 1 from public.play_sessions where id=sid) then raise exception 'Trashed sessions hidden'; end if;
  update public.play_sessions set note='Edited in trash' where id=sid;
  get diagnostics affected=row_count;
  if affected<>0 then raise exception 'Trashed session edited'; end if;
  begin
    insert into public.play_sessions(owner_id,entry_id,played_on,note)
      values(auth.uid(),'86868686-bbbb-4bbb-8bbb-bbbbbbbbbbb1','2026-12-17','In trash');
    raise exception 'Session added to trashed game';
  exception when insufficient_privilege then null; end;
  perform public.restore_record('86868686-bbbb-4bbb-8bbb-bbbbbbbbbbb1');
  delete from public.play_sessions where id=sid;
  get diagnostics affected=row_count;
  if affected<>1 then raise exception 'Delete failed'; end if;
  insert into public.play_sessions(owner_id,entry_id,played_on,note)
    values(auth.uid(),'86868686-bbbb-4bbb-8bbb-bbbbbbbbbbb1','2026-12-17','Purged with the game');
end $$;
select set_config('request.jwt.claim.sub','86868686-2222-4222-8222-222222222222',true);
do $$declare affected integer;begin
  if exists(select 1 from public.play_sessions) then raise exception 'Cross-owner read'; end if;
  delete from public.play_sessions;
  get diagnostics affected=row_count;
  if affected<>0 then raise exception 'Cross-owner delete'; end if;
end $$;
set local role anon;
do $$begin
  begin
    perform 1 from public.play_sessions;
    raise exception 'Anonymous read';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
-- Purging a game removes its sessions.
select set_config('request.jwt.claim.sub','86868686-1111-4111-8111-111111111111',true);
set local role authenticated;
select public.trash_record('86868686-bbbb-4bbb-8bbb-bbbbbbbbbbb1');
select public.purge_record('86868686-bbbb-4bbb-8bbb-bbbbbbbbbbb1');
reset role;
do $$begin
  if exists(select 1 from public.play_sessions where entry_id='86868686-bbbb-4bbb-8bbb-bbbbbbbbbbb1') then raise exception 'Purge kept sessions'; end if;
end $$;
rollback;
