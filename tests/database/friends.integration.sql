-- Synthetic accounts in an isolated disposable database only.
begin;
insert into auth.users(id,email) values
 ('97979797-1111-4111-8111-111111111111','amigos-admin@example.invalid'),
 ('97979797-2222-4222-8222-222222222222','amigos-dos@example.invalid'),
 ('97979797-3333-4333-8333-333333333333','amigos-tres@example.invalid'),
 ('97979797-4444-4444-8444-444444444444','amigos-baja@example.invalid');
insert into public.members(id,display_name,role,active) values
 ('97979797-1111-4111-8111-111111111111','Admin','admin',true),
 ('97979797-2222-4222-8222-222222222222','dos@example.invalid','member',true),
 ('97979797-3333-4333-8333-333333333333','Tres','member',true),
 ('97979797-4444-4444-8444-444444444444','Baja','member',false);
do $$begin
  -- Everyone active is friends with everyone, in both directions; inactive members are left out.
  if (select count(*) from public.friendships where member_id::text like '97979797%' and friend_id::text like '97979797%')<>6
    then raise exception 'Expected 6 friendship rows'; end if;
  if exists(select 1 from public.friendships where '97979797-4444-4444-8444-444444444444' in (member_id,friend_id))
    then raise exception 'Inactive member befriended'; end if;
  -- An email name keeps only the part before the @.
  if (select display_name from public.members where id='97979797-2222-4222-8222-222222222222')<>'dos'
    then raise exception 'Email name not shortened'; end if;
  -- Status-only edits don't move the review date; the bulk import runs quietly.
  if position('game_journal.quiet_reviews' in pg_get_functiondef('public.apply_import(uuid,jsonb)'::regprocedure))=0
    or to_regprocedure('private.apply_import(uuid,jsonb)') is null then raise exception 'apply_import not quiet'; end if;
end $$;
insert into public.games(id,owner_id,data) values
 ('97979797-aaaa-4aaa-8aaa-aaaaaaaaaaa1','97979797-2222-4222-8222-222222222222','{"title":"Silksong"}'),
 ('97979797-aaaa-4aaa-8aaa-aaaaaaaaaaa2','97979797-2222-4222-8222-222222222222','{"title":"Sin reseña"}'),
 ('97979797-aaaa-4aaa-8aaa-aaaaaaaaaaa3','97979797-1111-4111-8111-111111111111','{"title":"Del admin"}');
insert into public.playthroughs(id,owner_id,game_id,data) values
 ('97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb1','97979797-2222-4222-8222-222222222222','97979797-aaaa-4aaa-8aaa-aaaaaaaaaaa1','{"status":"completed","rating":9,"reason":"La música","notes":"Difícil pero justo"}'),
 ('97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2','97979797-2222-4222-8222-222222222222','97979797-aaaa-4aaa-8aaa-aaaaaaaaaaa2','{"status":"playing","rating":null,"reason":"  ","notes":""}'),
 ('97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb3','97979797-1111-4111-8111-111111111111','97979797-aaaa-4aaa-8aaa-aaaaaaaaaaa3','{"status":"completed","rating":7}');
insert into public.play_sessions(owner_id,entry_id,played_on,note,hours) values
 ('97979797-2222-4222-8222-222222222222','97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2','2026-12-20','Primer jefe',2);
do $$declare stamp timestamptz;begin
  if (select reviewed_at from public.playthroughs where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2') is not null
    then raise exception 'Empty review stamped'; end if;
  select reviewed_at into stamp from public.playthroughs where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
  if stamp is null then raise exception 'Review not stamped'; end if;
  update public.playthroughs set data=data||'{"status":"abandoned","hours":40}' where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
  if (select reviewed_at from public.playthroughs where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb1')<>stamp
    then raise exception 'Status edit moved the review'; end if;
  update public.playthroughs set reviewed_at=now()-interval '1 year' where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
  if (select reviewed_at from public.playthroughs where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb1')<>stamp
    then raise exception 'reviewed_at written directly'; end if;
  update public.playthroughs set data=data||'{"rating":10}' where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
  if (select reviewed_at from public.playthroughs where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb1')<=stamp
    then raise exception 'Score change not stamped'; end if;
  select reviewed_at into stamp from public.playthroughs where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb3';
  perform set_config('game_journal.quiet_reviews','on',true);
  update public.playthroughs set data=data||'{"rating":8}' where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb3';
  if (select reviewed_at from public.playthroughs where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb3')<>stamp
    then raise exception 'Quiet edit moved the review'; end if;
  perform set_config('game_journal.quiet_reviews','',true);
end $$;

set local role authenticated;
-- The admin reads friends' posts with every field.
select set_config('request.jwt.claim.sub','97979797-1111-4111-8111-111111111111',true);
do $$declare feed jsonb := jsonb_path_query_array(public.read_friend_feed(), '$[*] ? (@.mine == false && @.kind != "started" && @.kind != "finished" && @.kind != "edit")');begin
  if (select count(*) from public.friendships)<>2 then raise exception 'Reads other people''s friendships'; end if;
  if jsonb_array_length(feed)<>2 then raise exception 'Expected review + session, got %', feed; end if;
  -- Newest first: the score change came after the session.
  if feed->1->>'kind'<>'session' or feed->1->>'note'<>'Primer jefe' or feed->1->>'friend'<>'dos' then raise exception 'Bad session %', feed->1; end if;
  if feed->0->>'kind'<>'review' or feed->0->>'reason'<>'La música' or feed->0->>'comments'<>'Difícil pero justo'
    or (feed->0->>'rating')::int<>10 or feed->0->>'title'<>'Silksong' then raise exception 'Bad review %', feed->0; end if;
  if feed->0 ? 'memorability' or feed->0 ? 'hours' then raise exception 'Extra fields %', feed->0; end if;
  if jsonb_array_length(public.read_friend_feed(null,1))<>1 then raise exception 'Limit ignored'; end if;
  if jsonb_array_length(jsonb_path_query_array(public.read_friend_feed((feed->0->>'at')::timestamptz,30), '$[*] ? (@.mine == false && @.kind != "started" && @.kind != "finished" && @.kind != "edit")'))<>1 then raise exception 'Cursor ignored'; end if;
  -- Admin renames a friend.
  perform public.set_member_name('97979797-3333-4333-8333-333333333333','Nico');
end $$;

-- "Dos" hides details and sessions from the admin only.
select set_config('request.jwt.claim.sub','97979797-2222-4222-8222-222222222222',true);
do $$declare affected int;begin
  update public.friendships set show_details=false, show_sessions=false where friend_id='97979797-1111-4111-8111-111111111111';
  get diagnostics affected=row_count;
  if affected<>1 then raise exception 'Own switch not updated'; end if;
  update public.friendships set show_reviews=false where member_id='97979797-1111-4111-8111-111111111111';
  get diagnostics affected=row_count;
  if affected<>0 then raise exception 'Changed someone else''s switch'; end if;
  begin
    insert into public.friendships(member_id,friend_id) values(auth.uid(),'97979797-4444-4444-8444-444444444444');
    raise exception 'Direct insert allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.set_member_name('97979797-1111-4111-8111-111111111111','Hacker');
    raise exception 'Renamed the admin';
  exception when insufficient_privilege then null; end;
  begin
    perform public.set_member_name(auth.uid(),repeat('x',41));
    raise exception 'Long name accepted';
  exception when invalid_parameter_value then null; end;
  perform public.set_member_name(auth.uid(),'  Rogelio ');
  begin
    perform public.add_friend('97979797-4444-4444-8444-444444444444');
    raise exception 'Befriended inactive member';
  exception when invalid_parameter_value then null; end;
end $$;
select set_config('request.jwt.claim.sub','97979797-1111-4111-8111-111111111111',true);
do $$declare feed jsonb := jsonb_path_query_array(public.read_friend_feed(), '$[*] ? (@.mine == false && @.kind != "started" && @.kind != "finished" && @.kind != "edit")');begin
  if jsonb_array_length(feed)<>1 or feed->0->>'kind'<>'review' then raise exception 'Sessions not hidden %', feed; end if;
  if feed->0 ? 'reason' and feed->0->>'reason' is not null then raise exception 'Details not hidden %', feed->0; end if;
  -- The scores follow the reviews switch, and never carry the text.
  if public.read_friend_scores()<>'[{"friendId":"97979797-2222-4222-8222-222222222222","title":"Silksong","cover":null,"rating":10}]'::jsonb
    then raise exception 'Bad scores %', public.read_friend_scores(); end if;
  if feed->0->>'friend'<>'Rogelio' then raise exception 'Own rename failed %', feed->0; end if;
  if (select display_name from public.members where id='97979797-3333-4333-8333-333333333333')<>'Nico' then raise exception 'Admin rename failed'; end if;
end $$;
-- Tres still sees everything from Dos.
select set_config('request.jwt.claim.sub','97979797-3333-4333-8333-333333333333',true);
do $$declare feed jsonb := jsonb_path_query_array(public.read_friend_feed(), '$[*] ? (@.mine == false && @.kind != "started" && @.kind != "finished" && @.kind != "edit")');begin
  if jsonb_array_length(feed)<>3 then raise exception 'Tres should see 3 posts, got %', feed; end if;
  -- Removing a friend works both ways.
  perform public.remove_friend('97979797-2222-4222-8222-222222222222');
  if exists(select 1 from public.friendships where friend_id='97979797-2222-4222-8222-222222222222') then raise exception 'Friendship kept'; end if;
  if jsonb_path_exists(public.read_friend_scores(), '$[*] ? (@.friendId == "97979797-2222-4222-8222-222222222222")') then raise exception 'Removed friend still has scores'; end if;
  if jsonb_array_length(jsonb_path_query_array(public.read_friend_feed(), '$[*] ? (@.mine == false && @.kind != "started" && @.kind != "finished" && @.kind != "edit")'))<>1 then raise exception 'Removed friend still in feed'; end if;
end $$;
select set_config('request.jwt.claim.sub','97979797-2222-4222-8222-222222222222',true);
do $$begin
  if exists(select 1 from public.friendships where friend_id='97979797-3333-4333-8333-333333333333') then raise exception 'Other side kept'; end if;
  perform public.add_friend('97979797-3333-4333-8333-333333333333');
  perform public.add_friend('97979797-3333-4333-8333-333333333333');
end $$;
select set_config('request.jwt.claim.sub','97979797-3333-4333-8333-333333333333',true);
do $$begin
  if jsonb_array_length(jsonb_path_query_array(public.read_friend_feed(), '$[*] ? (@.mine == false && @.kind != "started" && @.kind != "finished" && @.kind != "edit")'))<>3 then raise exception 'Re-added friend missing'; end if;
end $$;
-- Hiding your reviews hides your scores too.
select set_config('request.jwt.claim.sub','97979797-2222-4222-8222-222222222222',true);
update public.friendships set show_reviews=false where friend_id='97979797-3333-4333-8333-333333333333';
select set_config('request.jwt.claim.sub','97979797-3333-4333-8333-333333333333',true);
do $$begin
  if jsonb_path_exists(public.read_friend_scores(), '$[*] ? (@.friendId == "97979797-2222-4222-8222-222222222222")') then raise exception 'Hidden scores shown'; end if;
end $$;
select set_config('request.jwt.claim.sub','97979797-2222-4222-8222-222222222222',true);
update public.friendships set show_reviews=true where friend_id='97979797-3333-4333-8333-333333333333';
-- A game in the trash disappears from the feed, with its sessions.
select set_config('request.jwt.claim.sub','97979797-2222-4222-8222-222222222222',true);
select public.trash_record('97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2');
select set_config('request.jwt.claim.sub','97979797-3333-4333-8333-333333333333',true);
do $$begin
  if jsonb_array_length(jsonb_path_query_array(public.read_friend_feed(), '$[*] ? (@.mine == false && @.kind != "started" && @.kind != "finished" && @.kind != "edit")'))<>2 then raise exception 'Trashed game still in feed'; end if;
end $$;
-- "Empezó a jugar": Tres sees Dos start a game; status edits that stay Jugando don't repost.
select set_config('request.jwt.claim.sub','97979797-2222-4222-8222-222222222222',true);
select public.restore_record('97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2');
reset role;
do $$declare stamp timestamptz;begin
  -- Jugando without Empecé doesn't post; filling Empecé does.
  if (select started_playing_at from public.playthroughs where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2') is not null then raise exception 'Posted without Empecé'; end if;
  update public.playthroughs set data=data||'{"started":"2026-12-20","device":"Switch 2"}' where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  select started_playing_at into stamp from public.playthroughs where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  if stamp is null then raise exception 'Empecé did not post'; end if;
  update public.playthroughs set data=data||'{"hours":3}' where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  if (select started_playing_at from public.playthroughs where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2')<>stamp then raise exception 'Edit while Jugando reposted'; end if;
  -- Back to Jugando with the same Empecé doesn't post again.
  update public.playthroughs set data=data||'{"status":"paused"}' where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  update public.playthroughs set data=data||'{"status":"playing"}' where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  if (select started_playing_at from public.playthroughs where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2')<>stamp then raise exception 'Resuming reposted'; end if;
  -- A finished game with Empecé doesn't post.
  update public.playthroughs set data=data||'{"started":"2026-11-01"}' where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
  if (select started_playing_at from public.playthroughs where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb1') is not null then raise exception 'Completed game marked as started'; end if;
  -- Moving to Terminado posts "terminó"; editing doesn't post again.
  update public.playthroughs set finished_playing_at=null where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  if (select finished_playing_at from public.playthroughs where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2') is not null then raise exception 'Playing game marked as finished'; end if;
  update public.playthroughs set data=data||'{"status":"completed","finished":"2026-12-21"}' where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  select finished_playing_at into stamp from public.playthroughs where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  if stamp is null then raise exception 'Terminado did not post'; end if;
  update public.playthroughs set data=data||'{"hours":12}' where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  if (select finished_playing_at from public.playthroughs where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2')<>stamp then raise exception 'Edit while Terminado reposted'; end if;
  -- Changing Terminé posts again; so does moving to Abandonado, even without a date.
  update public.playthroughs set data=data||'{"finished":"2026-12-22"}' where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  if (select finished_playing_at from public.playthroughs where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2')<=stamp then raise exception 'New Terminé did not post'; end if;
  update public.playthroughs set data=data||'{"status":"playing","finished":""}' where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  select finished_playing_at into stamp from public.playthroughs where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  update public.playthroughs set data=data||'{"status":"abandoned"}' where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  if (select finished_playing_at from public.playthroughs where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2')<=stamp then raise exception 'Abandonado did not post'; end if;
  -- Pausing doesn't post.
  update public.playthroughs set data=data||'{"status":"paused"}' where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  select finished_playing_at into stamp from public.playthroughs where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  update public.playthroughs set data=data||'{"hours":13}' where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  if (select finished_playing_at from public.playthroughs where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2')<>stamp then raise exception 'Paused game reposted'; end if;
  update public.playthroughs set data=data||'{"status":"abandoned"}' where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  -- The import stays quiet.
  perform set_config('game_journal.quiet_reviews','on',true);
  update public.playthroughs set data=data||'{"status":"completed","finished":"2026-12-23"}' where id='97979797-bbbb-4bbb-8bbb-bbbbbbbbbbb3';
  perform set_config('game_journal.quiet_reviews','',true);
end $$;
set local role authenticated;
do $$begin
  -- Your own posts are in your timeline, marked as yours.
  if jsonb_array_length(jsonb_path_query_array(public.read_friend_feed(), '$[*] ? (@.mine == true && @.kind != "finished" && @.kind != "edit")'))<>3
    then raise exception 'Own posts missing %', public.read_friend_feed(); end if;
end $$;
select set_config('request.jwt.claim.sub','97979797-3333-4333-8333-333333333333',true);
do $$declare started jsonb := jsonb_path_query_array(public.read_friend_feed(), '$[*] ? (@.kind == "started")');begin
  if jsonb_array_length(started)<>1 or started->0->>'title'<>'Sin reseña' or started->0->>'device'<>'Switch 2'
    or started->0->>'status'<>'abandoned' or (started->0->>'mine')::boolean then raise exception 'Bad started post %', started; end if;
  if exists(select 1 from jsonb_array_elements(public.read_friend_feed()) item where (item->>'mine')::boolean)
    then raise exception 'Tres has no posts of its own'; end if;
  if jsonb_array_length(jsonb_path_query_array(public.read_friend_feed(), '$[*] ? (@.kind == "finished" && @.title == "Sin reseña" && @.status == "abandoned")'))<>1
    then raise exception 'Missing lo dejó post %', public.read_friend_feed(); end if;
end $$;
-- It follows the Sesiones switch.
select set_config('request.jwt.claim.sub','97979797-2222-4222-8222-222222222222',true);
update public.friendships set show_sessions=false where friend_id='97979797-3333-4333-8333-333333333333';
select set_config('request.jwt.claim.sub','97979797-3333-4333-8333-333333333333',true);
do $$begin
  if jsonb_array_length(jsonb_path_query_array(public.read_friend_feed(), '$[*] ? (@.kind == "started")'))<>0
    then raise exception 'Started post ignores the Sesiones switch'; end if;
  if jsonb_array_length(jsonb_path_query_array(public.read_friend_feed(), '$[*] ? (@.kind == "finished" && @.friendId == "97979797-2222-4222-8222-222222222222")'))<>0
    then raise exception 'Finished post ignores the Sesiones switch'; end if;
end $$;
reset role;
set local role anon;
do $$begin
  begin
    perform public.read_friend_feed();
    raise exception 'Anonymous feed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
-- A new member starts as everyone's friend.
insert into auth.users(id,email) values ('97979797-5555-4555-8555-555555555555','nuevo@example.invalid');
insert into public.members(id,display_name) values ('97979797-5555-4555-8555-555555555555','nuevo@example.invalid');
do $$begin
  if (select count(*) from public.friendships where friend_id='97979797-5555-4555-8555-555555555555' and member_id::text like '97979797%')<>3
    then raise exception 'New member not befriended'; end if;
end $$;
rollback;
