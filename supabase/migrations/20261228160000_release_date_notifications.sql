-- Notify when a store announces or changes the release date of a game in Próximos.
alter table public.notification_preferences add column release_dates boolean not null default true;
grant update(release_dates) on public.notification_preferences to authenticated;
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check(kind in ('discount','target','release','release-date','test'));
-- The last date this page gave: null before its first check, '' when it had none.
alter table public.offers add column store_release text;

create function private.release_label(release text) returns text language sql immutable set search_path='' as $$
 select case
  when release ~ '^[0-9]{4}$' then release
  when release ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then substring(release,9,2)||'/'||substring(release,6,2)||'/'||substring(release,1,4)
  when release ~ '^[0-9]{4}-q[1-4]$' then upper(substring(release,6))||' '||substring(release,1,4)
  when release ~ '^[0-9]{4}-(spring|summer|autumn|winter)$' then
   case substring(release,6) when 'spring' then 'Primavera' when 'summer' then 'Verano' when 'autumn' then 'Otoño' else 'Invierno' end||' '||substring(release,1,4)
 end;
$$;
revoke all on function private.release_label(text) from public,anon,authenticated,service_role;

create function private.enqueue_release_date(page public.offers,before text,after text) returns uuid language plpgsql security invoker set search_path='' as $$
declare nid uuid; latest text;
begin
 -- Compare the page with itself: two stores with different dates must not alert at every check.
 if page.store_release is null or page.store_release=after or before is not distinct from after then return null;end if;
 -- The release alert covers a date that has already arrived.
 if after ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and after::date<=(now() at time zone 'America/Buenos_Aires')::date then return null;end if;
 -- Another page of the same game may have announced this date already.
 select split_part(n.event_key,':',3) into latest from public.notifications n
 where n.game_id=page.game_id and n.kind='release-date' order by n.created_at desc limit 1;
 if latest=after then return null;end if;
 insert into public.notifications(owner_id,game_id,offer_id,kind,event_key,title,body,url,created_at)
 select g.owner_id,g.id,page.id,'release-date','release-date:'||g.id::text||':'||after||':'||gen_random_uuid()::text,
 coalesce(g.data->>'title','Game Journal'),
 case when private.release_label(before) is null then 'Ya tiene fecha de lanzamiento: '||private.release_label(after)
  else 'Cambió la fecha de lanzamiento: '||private.release_label(after)||' (antes: '||private.release_label(before)||')' end,
 '/?tab=upcoming',clock_timestamp()
 from public.games g join public.members m on m.id=g.owner_id and m.active
 join public.notification_preferences pref on pref.owner_id=g.owner_id and pref.release_dates
 where g.id=page.game_id returning id into nid;
 return nid;
end $$;
revoke all on function private.enqueue_release_date(public.offers,text,text) from public,anon,authenticated,service_role;

-- Same as before, plus the alert and the page's own date.
create or replace function public.record_quote(offer_id uuid,quote jsonb,expected text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 old public.offers;np numeric;nc text;nd int;notification public.notifications;changed boolean;store_name text;
 release_value text;release_year int;release_before text;
begin
 select * into old from public.offers where id=offer_id for update;if old.id is null then return null;end if;
 -- Serialize against save_record, which holds this row before changing playthrough status.
 perform 1 from public.games g where g.id=old.game_id and g.owner_id=old.owner_id for update;
 if not exists(select 1 from public.playthroughs p where p.game_id=old.game_id and p.owner_id=old.owner_id and p.deleted_at is null and p.data->>'status' in ('wishlist','upcoming')) then return null;end if;
 if old.checked_at is distinct from expected::timestamptz then return null;end if;
 -- A price can be unavailable while the matching product title is still valid.
 -- One preferred offer prevents names/languages alternating between store refreshes.
 if jsonb_typeof(quote->'name')='string' then
   store_name=btrim(regexp_replace(quote->>'name','[[:space:]]+',' ','g'));
   if length(store_name) between 1 and 300 and old.id=(
     select o.id from public.offers o
     where o.game_id=old.game_id and o.owner_id=old.owner_id
     order by (o.store='steam') desc,(o.region='AR') desc,o.region,o.product,o.id
     limit 1
   ) then
     update public.games g set data=jsonb_set(g.data,'{title}',to_jsonb(store_name),true)
     where g.id=old.game_id and g.owner_id=old.owner_id
       and g.data->>'title' is distinct from store_name;
   end if;
 end if;
 -- Store dates are applied only to games with a live upcoming playthrough.
 release_value=quote->>'releaseDate';
 if jsonb_typeof(quote->'releaseDate')='string' and exists(
   select 1 from public.playthroughs p where p.game_id=old.game_id and p.owner_id=old.owner_id
     and p.deleted_at is null and p.data->>'status'='upcoming'
 ) then
   if release_value ~ '^[0-9]{4}(-q[1-4])?$' then
     release_year=substring(release_value,1,4)::int;
   elsif release_value ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
     begin
       perform release_value::date;
       release_year=substring(release_value,1,4)::int;
     exception when invalid_datetime_format or datetime_field_overflow then
       release_value=null;
     end;
   else
     release_value=null;
   end if;
   if release_value is not null and release_year between 1950 and 2200 then
     select coalesce(g.data->>'release',g.data->>'year') into release_before from public.games g where g.id=old.game_id;
     update public.games g
       set data=g.data||jsonb_build_object('release',release_value,'year',release_year)
       where g.id=old.game_id and g.owner_id=old.owner_id
         and (g.data->>'release' is distinct from release_value
           or g.data->>'year' is distinct from release_year::text);
     perform private.enqueue_release_date(old,release_before,release_value);
   end if;
 end if;
 -- Remember what this page says. A valid page without a date only sets the first reference.
 update public.offers set store_release=coalesce(release_value,store_release,'')
 where id=old.id and jsonb_typeof(quote->'name')='string';
 np=(quote->>'price')::numeric;nc=quote->>'currency';nd=coalesce((quote->>'discount')::int,0);
 if old.store='steam' and old.status='upcoming' and quote->>'status' in ('available','free','early_access') then perform private.enqueue_release(old.game_id);end if;
 if np is null or nc is null then update public.offers set status=coalesce(quote->>'status','unavailable'),checked_at=now(),lease_until=null,error='Precio no disponible; se conserva el anterior' where id=old.id;return null;end if;
 changed=old.price is distinct from np or old.currency is distinct from nc or old.discount<>nd;
 update public.offers set price=np,regular_price=(quote->>'regular')::numeric,currency=nc,discount=nd,status=quote->>'status',checked_at=now(),last_success_at=now(),error=null,lease_until=null where id=old.id;
 if changed then insert into public.price_history(offer_id,owner_id,price,currency,discount)values(old.id,old.owner_id,np,nc,nd);end if;
 perform private.enqueue_price_change(old,np,nc,nd);
 return null;
end $$;
revoke all on function public.record_quote(uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.record_quote(uuid,jsonb,text) to service_role;

-- Same as before, plus the new kind.
create or replace function public.claim_notification_deliveries(member_id uuid default null) returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
 insert into public.notification_deliveries(event_id,subscription_id,owner_id)
 select n.id,s.id,n.owner_id from public.notifications n
 join public.push_subscriptions s on s.owner_id=n.owner_id and s.created_at<=n.created_at
 join public.members m on m.id=n.owner_id and m.active join public.notification_preferences pref on pref.owner_id=n.owner_id
 where n.kind<>'test' and n.created_at>now()-interval '24 hours' and (member_id is null or n.owner_id=member_id)
 and case n.kind when 'discount' then pref.discounts when 'target' then pref.targets when 'release' then pref.releases when 'release-date' then pref.release_dates else false end
 on conflict do nothing;
 update public.notification_deliveries set status='failed' where status='pending' and attempts>=8
 and(lease_until is null or lease_until<now()) and(member_id is null or owner_id=member_id);
 with claimed as(
 update public.notification_deliveries d set lease_until=now()+interval '2 minutes',lease_token=gen_random_uuid(),attempts=attempts+1
 where(d.event_id,d.subscription_id) in(
 select x.event_id,x.subscription_id from public.notification_deliveries x join public.notifications n on n.id=x.event_id
 join public.members m on m.id=x.owner_id and m.active join public.notification_preferences pref on pref.owner_id=x.owner_id
 where x.status='pending' and x.attempts<8 and x.next_attempt_at<=now() and(x.lease_until is null or x.lease_until<now())
 and n.created_at>now()-interval '24 hours' and(member_id is null or x.owner_id=member_id)
 and case n.kind when 'discount' then pref.discounts when 'target' then pref.targets when 'release' then pref.releases when 'release-date' then pref.release_dates when 'test' then true else false end
 order by n.created_at,x.subscription_id for update of x skip locked limit 40) returning d.*)
 select coalesce(jsonb_agg(jsonb_build_object('event_id',c.event_id,'subscription_id',c.subscription_id,'lease_token',c.lease_token,
 'subscription',s.subscription,'title',n.title,'body',n.body,'url',n.url)),'[]'::jsonb) into result
 from claimed c join public.notifications n on n.id=c.event_id join public.push_subscriptions s on s.id=c.subscription_id;
 return result;
end $$;
