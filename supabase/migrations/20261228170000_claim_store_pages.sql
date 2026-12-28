-- Ask each store page once and share the answer with every game that links it, whoever owns it.
-- Also stop asking a store for a while when it refuses requests.
create table private.store_pauses(
  store text primary key,
  refused_at timestamptz not null default now(),
  response_status int not null,
  paused_until timestamptz not null
);

-- Just under the three hours between scheduled checks, so the next one asks again.
create function public.pause_store(store_name text, response_status int) returns void
language sql security definer set search_path = '' as $$
  insert into private.store_pauses(store, response_status, paused_until)
  values (store_name, response_status, now() + interval '170 minutes')
  on conflict (store) do update set
    refused_at = now(),
    response_status = excluded.response_status,
    paused_until = excluded.paused_until;
$$;
create function public.paused_stores() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(store order by store), '{}') from private.store_pauses where paused_until > now();
$$;
revoke all on function public.pause_store(text, int), public.paused_stores() from public, anon, authenticated;
grant execute on function public.pause_store(text, int), public.paused_stores() to service_role;

-- Up to eight pages with work due, each with all the offers that can use its answer.
-- A manual refresh picks pages from the member's games, but still updates everyone who links them.
create or replace function public.claim_offers(member_id uuid default null)
returns setof public.offers
language plpgsql security definer set search_path = '' as $$
begin
  -- One claim at a time, so two workers never split the same page.
  perform pg_advisory_xact_lock(741323);
  return query
  with eligible as materialized (
    select x.id, x.store, x.product, x.region, x.checked_at,
      (member_id is null or x.owner_id = member_id)
      and (x.checked_at is null or x.checked_at < now() -
        case when member_id is null then interval '170 minutes' else interval '5 minutes' end) as due
    from public.offers x
    join public.members m on m.id = x.owner_id and m.active
    where exists (
        select 1 from public.playthroughs p
        where p.game_id = x.game_id and p.owner_id = x.owner_id
          and p.deleted_at is null and p.data->>'status' in ('wishlist', 'upcoming')
      )
      and (x.lease_until is null or x.lease_until < now())
      and not exists (
        select 1 from private.store_pauses s where s.store = x.store and s.paused_until > now()
      )
  ), pages as (
    select e.store, e.product, e.region
    from eligible e
    where e.due
    group by e.store, e.product, e.region
    order by min(coalesce(e.checked_at, '-infinity'))
    limit 8
  ), claimable as (
    select o.id
    from public.offers o
    join eligible e on e.id = o.id
    join pages p on p.store = e.store and p.product = e.product and p.region = e.region
    for update of o skip locked
  )
  update public.offers o
  set lease_until = now() + interval '3 minutes'
  where o.id in (select c.id from claimable c)
  returning o.*;
end $$;
revoke all on function public.claim_offers(uuid) from public, anon, authenticated;
grant execute on function public.claim_offers(uuid) to service_role;
