-- Synthetic accounts in an isolated disposable database only.
-- Paging the Amigos timeline shows every post once, also when posts share a time.
begin;
insert into auth.users(id,email) values
 ('96969696-1111-4111-8111-111111111111','paging-reader@example.invalid'),
 ('96969696-2222-4222-8222-222222222222','paging-friend@example.invalid');
insert into public.members(id,display_name,active) values
 ('96969696-1111-4111-8111-111111111111','Reader',true),
 ('96969696-2222-4222-8222-222222222222','Friend',true);
insert into public.games(id,owner_id,data) values
 ('96969696-aaaa-4aaa-8aaa-aaaaaaaaaaa1','96969696-2222-4222-8222-222222222222','{"title":"Hades II"}');
-- One save makes "reseñó", "empezó a jugar" and "terminó" posts.
insert into public.playthroughs(id,owner_id,game_id,data) values
 ('96969696-bbbb-4bbb-8bbb-bbbbbbbbbbb1','96969696-2222-4222-8222-222222222222','96969696-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  '{"status":"completed","rating":9,"started":"2026-12-01","finished":"2026-12-20"}');
-- Three groups of sessions with the same time, down to the microsecond.
insert into public.play_sessions(owner_id,entry_id,played_on,note,created_at)
select '96969696-2222-4222-8222-222222222222','96969696-bbbb-4bbb-8bbb-bbbbbbbbbbb1','2026-12-10','Sesión '||n,
  timestamptz '2026-12-10 12:00:00.123456+00' - (n / 4) * interval '1 microsecond'
from generate_series(0,11) n;
set local role authenticated;
select set_config('request.jwt.claim.sub','96969696-1111-4111-8111-111111111111',true);
do $$
declare everything jsonb := public.read_friend_feed(null,100); size int; page jsonb; last jsonb; paged jsonb;
begin
  if jsonb_array_length(everything)<13 then raise exception 'Expected the sessions and the review, got %', everything; end if;
  if (select count(distinct item->>'at') from jsonb_array_elements(everything) item where item->>'kind'='session')<>3
    then raise exception 'The sessions should share three times'; end if;
  foreach size in array array[1,2,3,5] loop
    paged := '[]'; last := null;
    loop
      page := public.read_friend_feed((last->>'at')::timestamptz,size,last->>'kind',(last->>'id')::uuid);
      exit when jsonb_array_length(page)=0;
      paged := paged || page;
      last := page->-1;
      if jsonb_array_length(paged)>100 then raise exception 'Paging by % does not advance', size; end if;
    end loop;
    if paged<>everything then raise exception 'Paging by % gave % of % posts', size, jsonb_array_length(paged), jsonb_array_length(everything); end if;
  end loop;
  -- Pages opened before the exact cursor existed still page by time alone.
  if exists(select 1 from jsonb_array_elements(public.read_friend_feed(timestamptz '2026-12-10 12:00:00.123456+00',100)) item
    where (item->>'at')::timestamptz >= timestamptz '2026-12-10 12:00:00.123456+00') then raise exception 'Time cursor ignored'; end if;
end $$;
rollback;
