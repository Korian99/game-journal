-- Synthetic accounts in an isolated disposable database only.
-- "Modificó" posts: one per game per day, a later save replaces it. Each
-- transaction below stands for one save.
begin;
insert into auth.users(id,email) values
 ('98989898-1111-4111-8111-111111111111','edits-uno@example.invalid'),
 ('98989898-2222-4222-8222-222222222222','edits-dos@example.invalid');
insert into public.members(id,display_name,role,active) values
 ('98989898-1111-4111-8111-111111111111','Uno','member',true),
 ('98989898-2222-4222-8222-222222222222','Dos','member',true);
insert into public.games(id,owner_id,data) values
 ('98989898-aaaa-4aaa-8aaa-aaaaaaaaaaa1','98989898-1111-4111-8111-111111111111','{"title":"Hades II","hype":3}');
insert into public.playthroughs(id,owner_id,game_id,data) values
 ('98989898-bbbb-4bbb-8bbb-bbbbbbbbbbb1','98989898-1111-4111-8111-111111111111','98989898-aaaa-4aaa-8aaa-aaaaaaaaaaa1','{"status":"playing","started":"01/12/2026","hours":2,"device":"Switch"}');
commit;

-- Automatic updates (no signed-in owner) don't post.
begin;
update public.games set data=data||'{"title":"Hades 2"}' where id='98989898-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
do $$begin
  if exists(select 1 from public.feed_edits where game_id='98989898-aaaa-4aaa-8aaa-aaaaaaaaaaa1') then raise exception 'Automatic update posted'; end if;
end $$;
commit;

-- One save that touches the game and the record: the fields add up.
begin;
select set_config('request.jwt.claim.sub','98989898-1111-4111-8111-111111111111',true);
update public.games set data=data||'{"hype":5}' where id='98989898-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
update public.playthroughs set data=data||'{"hours":4,"rating":80,"reason":"Rejugable"}' where id='98989898-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
do $$begin
  if (select fields from public.feed_edits where game_id='98989898-aaaa-4aaa-8aaa-aaaaaaaaaaa1')<>array['hours','hype']
    then raise exception 'Expected hours and hype, got %', (select fields from public.feed_edits); end if;
  if (select changes from public.feed_edits where game_id='98989898-aaaa-4aaa-8aaa-aaaaaaaaaaa1')<>'{"hours":4,"hype":5}'::jsonb
    then raise exception 'Expected the new values, got %', (select changes from public.feed_edits); end if;
end $$;
commit;

-- A later save the same day replaces the post.
begin;
select set_config('request.jwt.claim.sub','98989898-1111-4111-8111-111111111111',true);
update public.playthroughs set data=data||'{"device":"Switch 2"}' where id='98989898-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
do $$begin
  if (select count(*) from public.feed_edits where game_id='98989898-aaaa-4aaa-8aaa-aaaaaaaaaaa1')<>1 then raise exception 'Second post for the same day'; end if;
  if (select fields from public.feed_edits where game_id='98989898-aaaa-4aaa-8aaa-aaaaaaaaaaa1')<>array['device']
    then raise exception 'Later save did not replace, got %', (select fields from public.feed_edits); end if;
  if (select changes from public.feed_edits where game_id='98989898-aaaa-4aaa-8aaa-aaaaaaaaaaa1')<>'{"device":"Switch 2"}'::jsonb
    then raise exception 'Later save kept old values, got %', (select changes from public.feed_edits); end if;
end $$;
commit;

-- Fields with their own posts don't post an edit; Estado doesn't either when it made a "terminó" post.
begin;
select set_config('request.jwt.claim.sub','98989898-1111-4111-8111-111111111111',true);
update public.playthroughs set data=data||'{"status":"completed","finished":"21/12/2026","notes":"Fin"}' where id='98989898-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
do $$begin
  if (select fields from public.feed_edits where game_id='98989898-aaaa-4aaa-8aaa-aaaaaaaaaaa1')<>array['device']
    then raise exception 'Own-post fields made an edit post, got %', (select fields from public.feed_edits); end if;
end $$;
commit;

-- Pausing is an Estado edit. A quiet restore doesn't post.
begin;
select set_config('request.jwt.claim.sub','98989898-1111-4111-8111-111111111111',true);
update public.playthroughs set data=data||'{"status":"paused"}' where id='98989898-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
select set_config('game_journal.quiet_reviews','on',true);
update public.playthroughs set data=data||'{"period":"Diciembre"}' where id='98989898-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
do $$begin
  if (select fields from public.feed_edits where game_id='98989898-aaaa-4aaa-8aaa-aaaaaaaaaaa1')<>array['status']
    then raise exception 'Expected status only, got %', (select fields from public.feed_edits); end if;
end $$;
commit;

-- A cleared field posts null; the next day starts a new post.
begin;
select set_config('request.jwt.claim.sub','98989898-1111-4111-8111-111111111111',true);
update public.feed_edits set day=day-1, at=at-interval '1 day' where game_id='98989898-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
update public.playthroughs set data=data-'device' where id='98989898-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
do $$begin
  if (select changes from public.feed_edits where game_id='98989898-aaaa-4aaa-8aaa-aaaaaaaaaaa1' order by at desc limit 1)<>'{"device":null}'::jsonb
    then raise exception 'Cleared field, got %', (select array_agg(changes) from public.feed_edits); end if;
end $$;
delete from public.feed_edits where game_id='98989898-aaaa-4aaa-8aaa-aaaaaaaaaaa1' and changes ? 'device';
update public.feed_edits set day=day+1, at=at+interval '1 day' where game_id='98989898-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
commit;

-- Friends see it in the timeline, behind the Sesiones switch; trashed games drop out.
begin;
select set_config('request.jwt.claim.sub','98989898-2222-4222-8222-222222222222',true);
set local role authenticated;
do $$declare edits jsonb := jsonb_path_query_array(public.read_friend_feed(), '$[*] ? (@.kind == "edit")');begin
  if jsonb_array_length(edits)<>1 or edits->0->>'title'<>'Hades 2' or edits->0->'fields'<>'["status"]'::jsonb
    or edits->0->>'status'<>'paused' or edits->0->'changes'<>'{"status":"paused"}'::jsonb
    or (edits->0->>'mine')::boolean then raise exception 'Bad edit post %', edits; end if;
end $$;
reset role;
update public.friendships set show_sessions=false where member_id='98989898-1111-4111-8111-111111111111';
set local role authenticated;
do $$begin
  if jsonb_array_length(jsonb_path_query_array(public.read_friend_feed(), '$[*] ? (@.kind == "edit")'))<>0
    then raise exception 'Edit post ignores the Sesiones switch'; end if;
end $$;
reset role;
update public.friendships set show_sessions=true where member_id='98989898-1111-4111-8111-111111111111';
update public.playthroughs set deleted_at=now() where id='98989898-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
set local role authenticated;
do $$begin
  if jsonb_array_length(jsonb_path_query_array(public.read_friend_feed(), '$[*] ? (@.kind == "edit")'))<>0
    then raise exception 'Trashed game still has an edit post'; end if;
end $$;
reset role;
-- Nobody reads the table directly.
set local role authenticated;
do $$begin
  begin
    perform 1 from public.feed_edits;
    raise exception 'feed_edits readable';
  exception when insufficient_privilege then null; end;
end $$;
rollback;

begin;
delete from public.members where id::text like '98989898%';
delete from auth.users where id::text like '98989898%';
commit;
