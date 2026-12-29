-- Synthetic accounts in an isolated disposable database only.
begin;
insert into auth.users(id,email) values
 ('95959595-1111-4111-8111-111111111111','reaccion-uno@example.invalid'),
 ('95959595-2222-4222-8222-222222222222','reaccion-dos@example.invalid'),
 ('95959595-3333-4333-8333-333333333333','reaccion-tres@example.invalid');
insert into public.members(id,display_name,role,active) values
 ('95959595-1111-4111-8111-111111111111','Uno','member',true),
 ('95959595-2222-4222-8222-222222222222','Dos','member',true),
 ('95959595-3333-4333-8333-333333333333','Tres','member',true);
insert into public.games(id,owner_id,data) values
 ('95959595-aaaa-4aaa-8aaa-aaaaaaaaaaa1','95959595-1111-4111-8111-111111111111','{"title":"Hades II"}');
insert into public.playthroughs(id,owner_id,game_id,data) values
 ('95959595-bbbb-4bbb-8bbb-bbbbbbbbbbb1','95959595-1111-4111-8111-111111111111','95959595-aaaa-4aaa-8aaa-aaaaaaaaaaa1','{"status":"completed","rating":90}');
insert into public.play_sessions(id,owner_id,entry_id,played_on,note) values
 ('95959595-cccc-4ccc-8ccc-ccccccccccc1','95959595-1111-4111-8111-111111111111','95959595-bbbb-4bbb-8bbb-bbbbbbbbbbb1','2026-12-20','Primer jefe');
insert into public.feed_edits(id,owner_id,game_id,day,at,fields) values
 ('95959595-dddd-4ddd-8ddd-ddddddddddd1','95959595-1111-4111-8111-111111111111','95959595-aaaa-4aaa-8aaa-aaaaaaaaaaa1','2026-12-20',now(),array['hours']);

-- What the timeline shows of a post: "Dos 🔥 false, ...".
create function pg_temp.reactions(post_kind text) returns text language sql as $$
  select string_agg(concat_ws(' ', r->>'name', r->>'emoji', r->>'mine'), ', ' order by n)
  from jsonb_array_elements(public.read_friend_feed()) item, jsonb_array_elements(item->'reactions') with ordinality as x(r, n)
  where item->>'kind' = post_kind and item->>'title' = 'Hades II'
$$;
create function pg_temp.refused(post_kind text, post uuid, reaction text) returns text language plpgsql as $$
begin
  perform public.set_feed_reaction(post_kind, post, reaction, true);
  return null;
exception when others then return sqlerrm; end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','95959595-2222-4222-8222-222222222222',true);
do $$begin
  perform public.set_feed_reaction('review','95959595-bbbb-4bbb-8bbb-bbbbbbbbbbb1','🔥',true);
  perform public.set_feed_reaction('review','95959595-bbbb-4bbb-8bbb-bbbbbbbbbbb1','🔥',true);
  perform public.set_feed_reaction('review','95959595-bbbb-4bbb-8bbb-bbbbbbbbbbb1','👍',true);
  perform public.set_feed_reaction('session','95959595-cccc-4ccc-8ccc-ccccccccccc1','😂',true);
  perform public.set_feed_reaction('edit','95959595-dddd-4ddd-8ddd-ddddddddddd1','😮',true);
  perform public.set_feed_reaction('session','95959595-cccc-4ccc-8ccc-ccccccccccc1','💩',true);
  if pg_temp.reactions('review') is distinct from 'Dos 🔥 true, Dos 👍 true' then raise exception 'Bad review reactions %', pg_temp.reactions('review'); end if;
  if pg_temp.reactions('session') is distinct from 'Dos 😂 true, Dos 💩 true' or pg_temp.reactions('edit') is distinct from 'Dos 😮 true'
    then raise exception 'Bad session or edit reactions'; end if;
  perform public.set_feed_reaction('review','95959595-bbbb-4bbb-8bbb-bbbbbbbbbbb1','👍',false);
  if pg_temp.reactions('review') is distinct from 'Dos 🔥 true' then raise exception 'Reaction not taken back'; end if;
  -- Only the six emojis, and only posts that exist.
  if pg_temp.refused('review','95959595-bbbb-4bbb-8bbb-bbbbbbbbbbb1','❤️') is null then raise exception 'Other emoji accepted'; end if;
  if pg_temp.refused('started','95959595-bbbb-4bbb-8bbb-bbbbbbbbbbb1','🔥') is distinct from 'NOT_FOUND' then raise exception 'Reacted to a post that is not there'; end if;
  if pg_temp.refused('future','95959595-bbbb-4bbb-8bbb-bbbbbbbbbbb1','🔥') is distinct from 'NOT_FOUND' then raise exception 'Unknown kind accepted'; end if;
  begin
    perform 1 from public.feed_reactions;
    raise exception 'feed_reactions readable';
  exception when insufficient_privilege then null; end;
end $$;
-- The author sees who reacted, but doesn't react to their own post.
select set_config('request.jwt.claim.sub','95959595-1111-4111-8111-111111111111',true);
do $$begin
  if pg_temp.reactions('review') is distinct from 'Dos 🔥 false' then raise exception 'Author sees %', pg_temp.reactions('review'); end if;
  if pg_temp.refused('review','95959595-bbbb-4bbb-8bbb-bbbbbbbbbbb1','🔥') is distinct from 'NOT_FOUND' then raise exception 'Reacted to own post'; end if;
  -- The switches decide who can react too.
  update public.friendships set show_reviews=false, show_sessions=false where friend_id='95959595-3333-4333-8333-333333333333';
end $$;
select set_config('request.jwt.claim.sub','95959595-3333-4333-8333-333333333333',true);
do $$begin
  if pg_temp.refused('review','95959595-bbbb-4bbb-8bbb-bbbbbbbbbbb1','🔥') is distinct from 'NOT_FOUND'
    or pg_temp.refused('session','95959595-cccc-4ccc-8ccc-ccccccccccc1','🔥') is distinct from 'NOT_FOUND'
    or pg_temp.refused('edit','95959595-dddd-4ddd-8ddd-ddddddddddd1','🔥') is distinct from 'NOT_FOUND'
    then raise exception 'Reacted to a hidden post'; end if;
end $$;
select set_config('request.jwt.claim.sub','95959595-1111-4111-8111-111111111111',true);
update public.friendships set show_reviews=true, show_sessions=true where friend_id='95959595-3333-4333-8333-333333333333';
-- People who are not friends don't see each other's reactions.
select set_config('request.jwt.claim.sub','95959595-3333-4333-8333-333333333333',true);
do $$begin
  perform public.set_feed_reaction('review','95959595-bbbb-4bbb-8bbb-bbbbbbbbbbb1','🔥',true);
  if pg_temp.reactions('review') is distinct from 'Dos 🔥 false, Tres 🔥 true' then raise exception 'Tres sees %', pg_temp.reactions('review'); end if;
  perform public.remove_friend('95959595-2222-4222-8222-222222222222');
  if pg_temp.reactions('review') is distinct from 'Tres 🔥 true' then raise exception 'Removed friend still shown'; end if;
end $$;
reset role;
-- Deleting what was posted deletes its reactions.
delete from public.games where id='95959595-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
do $$begin
  if exists(select 1 from public.feed_reactions where post_id::text like '95959595%') then raise exception 'Orphan reactions'; end if;
end $$;
set local role anon;
do $$begin
  begin
    perform public.set_feed_reaction('review','95959595-bbbb-4bbb-8bbb-bbbbbbbbbbb1','🔥',true);
    raise exception 'Anonymous reaction';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
