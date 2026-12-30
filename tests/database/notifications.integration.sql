
-- Disposable data, no network or push messages; always rollback.
begin;
insert into auth.users(id,email) values('99999999-9999-4999-8999-999999999991','notify-one@example.invalid'),('99999999-9999-4999-8999-999999999992','notify-two@example.invalid');
insert into public.members(id,display_name) values('99999999-9999-4999-8999-999999999991','Notify one'),('99999999-9999-4999-8999-999999999992','Notify two');
do $tests$
declare gid uuid; oid uuid; other uuid; n integer; q jsonb; delivery jsonb; first_device uuid; second_device uuid;
begin
 insert into public.games(owner_id,data) values('99999999-9999-4999-8999-999999999991','{"title":"Notification fixture"}') returning id into gid;
 insert into public.playthroughs(owner_id,game_id,data) values('99999999-9999-4999-8999-999999999991',gid,'{"status":"wishlist"}');
 insert into public.offers(owner_id,game_id,url,store,product,region,target_price,target_currency)
 values('99999999-9999-4999-8999-999999999991',gid,'https://store.steampowered.com/app/620/','steam','620','AR',10,'USD') returning id into oid;
 -- First quote is baseline, not an alert even if discounted.
 perform public.record_quote(oid,'{"price":20,"regular":40,"currency":"USD","discount":50,"status":"available"}',null);
 if exists(select 1 from public.notifications where offer_id=oid) then raise exception 'First quote spam';end if;
 perform public.record_quote(oid,'{"price":15,"regular":40,"currency":"USD","discount":63,"status":"available"}',(select checked_at::text from public.offers where id=oid));
 if (select count(*) from public.notifications where offer_id=oid and kind='discount')<>1 then raise exception 'New discount above target missing';end if;
 perform public.record_quote(oid,'{"price":9,"regular":40,"currency":"USD","discount":78,"status":"available"}',(select checked_at::text from public.offers where id=oid));
 if (select count(*) from public.notifications where offer_id=oid)<>2 or not exists(select 1 from public.notifications where offer_id=oid and kind='target') then raise exception 'Threshold should produce ONE target event';end if;
 perform public.record_quote(oid,'{"price":9,"regular":40,"currency":"USD","discount":78,"status":"available"}',(select checked_at::text from public.offers where id=oid));
 if (select count(*) from public.notifications where offer_id=oid)<>2 then raise exception 'Repeated quote spam';end if;
 -- Disable all discount alerts.
 update public.notification_preferences set discounts=false,targets=false where owner_id='99999999-9999-4999-8999-999999999991';
 perform public.record_quote(oid,'{"price":8,"regular":40,"currency":"USD","discount":80,"status":"available"}',(select checked_at::text from public.offers where id=oid));
 if (select count(*) from public.notifications where offer_id=oid)<>2 then raise exception 'Disabled discount alerts ignored';end if;
 update public.notification_preferences set discounts=true,targets=true where owner_id='99999999-9999-4999-8999-999999999991';
 -- Release events work without a store link, are idempotent, and never move the game.
 update public.playthroughs set data='{"status":"upcoming"}' where game_id=gid;
 perform public.enqueue_due_releases(array[gid,gid]);
 if (select count(*) from public.notifications where game_id=gid and kind='release')<>1 then raise exception 'Release deduplication failed';end if;
 if (select data->>'status' from public.playthroughs where game_id=gid)<>'upcoming' then raise exception 'Release moved game';end if;
 -- Devices existed before these test events; no real push endpoints are contacted.
 insert into public.push_subscriptions(owner_id,endpoint,subscription,created_at) values
 ('99999999-9999-4999-8999-999999999991','https://fcm.googleapis.com/notify-fixture-one','{"endpoint":"https://fcm.googleapis.com/notify-fixture-one"}',now()-interval '1 hour') returning id into first_device;
 insert into public.push_subscriptions(owner_id,endpoint,subscription,created_at) values
 ('99999999-9999-4999-8999-999999999991','https://fcm.googleapis.com/notify-fixture-two','{"endpoint":"https://fcm.googleapis.com/notify-fixture-two"}',now()-interval '1 hour') returning id into second_device;
 perform set_config('test.notify_device',first_device::text,true);
 q:=public.claim_notification_deliveries('99999999-9999-4999-8999-999999999991');
 if jsonb_array_length(q)<>6 then raise exception 'Expected 3 events * 2 devices, got %',jsonb_array_length(q);end if;
 if jsonb_array_length(public.claim_notification_deliveries('99999999-9999-4999-8999-999999999991'))<>0 then raise exception 'Concurrent worker duplicated claims';end if;
 for delivery in select * from jsonb_array_elements(q) loop
  perform public.finish_notification_delivery((delivery->>'event_id')::uuid,(delivery->>'subscription_id')::uuid,(delivery->>'lease_token')::uuid,
   case when (delivery->>'subscription_id')::uuid=first_device then 'sent' else 'retry' end);
 end loop;
 update public.notification_deliveries set next_attempt_at=now() where owner_id='99999999-9999-4999-8999-999999999991';
 q:=public.claim_notification_deliveries('99999999-9999-4999-8999-999999999991');
 if jsonb_array_length(q)<>3 then raise exception 'Successful devices were re-sent';end if;
 for delivery in select * from jsonb_array_elements(q) loop
  if public.finish_notification_delivery((delivery->>'event_id')::uuid,(delivery->>'subscription_id')::uuid,gen_random_uuid(),'sent') then raise exception 'Stale lease accepted';end if;
  perform public.finish_notification_delivery((delivery->>'event_id')::uuid,(delivery->>'subscription_id')::uuid,(delivery->>'lease_token')::uuid,'sent');
 end loop;
 if exists(select 1 from public.notifications where game_id=gid and delivered_at is null) then raise exception 'Delivered events not recorded';end if;

 -- Strictly below Objetivo, not equal; muted pages and completed games never alert.
 select count(*) into n from public.notifications where game_id=gid;
 update public.notification_preferences set discounts=false,targets=true where owner_id='99999999-9999-4999-8999-999999999991';
 update public.offers set target_price=4 where id=oid;
 perform public.record_quote(oid,'{"price":4,"regular":40,"currency":"USD","discount":90,"status":"available"}',(select checked_at::text from public.offers where id=oid));
 if(select count(*) from public.notifications where game_id=gid)<>n then raise exception 'Equal to threshold is not below it';end if;
 perform public.record_quote(oid,'{"price":3,"regular":40,"currency":"USD","discount":93,"status":"available"}',(select checked_at::text from public.offers where id=oid));
 if(select count(*) from public.notifications where game_id=gid)<>n+1 then raise exception 'Strictly below threshold missing';end if;
 update public.offers set watched=false where id=oid;
 perform public.record_quote(oid,'{"price":2,"regular":40,"currency":"USD","discount":95,"status":"available"}',(select checked_at::text from public.offers where id=oid));
 update public.offers set watched=true where id=oid;
 update public.playthroughs set data='{"status":"completed"}' where game_id=gid;
 perform public.record_quote(oid,'{"price":1,"regular":40,"currency":"USD","discount":98,"status":"available"}',(select checked_at::text from public.offers where id=oid));
 if(select count(*) from public.notifications where game_id=gid)<>n+1 then raise exception 'Muted/completed game alert';end if;
 -- Sale alerts mention the lowest recorded price. What creates an alert does not change.
 declare lid uuid; last_body text;
 begin
 update public.notification_preferences set discounts=true,targets=true where owner_id='99999999-9999-4999-8999-999999999991';
 update public.playthroughs set data='{"status":"wishlist"}' where game_id=gid;
 insert into public.offers(owner_id,game_id,url,store,product,region) values('99999999-9999-4999-8999-999999999991',gid,'https://store.steampowered.com/app/400/','steam','400','AR') returning id into lid;
 perform public.record_quote(lid,'{"price":20,"regular":20,"currency":"USD","discount":0,"status":"available"}',null);
 perform public.record_quote(lid,'{"price":10,"regular":20,"currency":"USD","discount":50,"status":"available"}',(select checked_at::text from public.offers where id=lid));
 select body into last_body from public.notifications where offer_id=lid;
 if last_body not like 'Nuevo descuento: STEAM · AR · USD 10 · 50\% OFF · Mínimo registrado desde el __/__/____' then raise exception 'New low: %',last_body;end if;
 perform public.record_quote(lid,'{"price":20,"regular":20,"currency":"USD","discount":0,"status":"available"}',(select checked_at::text from public.offers where id=lid));
 perform public.record_quote(lid,'{"price":12,"regular":20,"currency":"USD","discount":40,"status":"available"}',(select checked_at::text from public.offers where id=lid));
 if (select count(*) from public.notifications where offer_id=lid and body like '%USD 12 · 40\% OFF')<>1 then raise exception 'A sale above the low must not mention it';end if;
 -- One transaction has one clock, so move the last check back to tell this alert from the first one.
 update public.offers set checked_at=checked_at-interval '3 hours' where id=lid;
 perform public.record_quote(lid,'{"price":10,"regular":20,"currency":"USD","discount":50,"status":"available"}',(select checked_at::text from public.offers where id=lid));
 if (select count(*) from public.notifications where offer_id=lid and body like '%OFF · Iguala el mínimo registrado desde el __/__/____')<>1 then raise exception 'Tie with the low missing';end if;
 perform public.record_quote(lid,'{"price":8,"regular":8,"currency":"USD","discount":0,"status":"available"}',(select checked_at::text from public.offers where id=lid));
 if (select count(*) from public.notifications where offer_id=lid)<>3 then raise exception 'A cut without a sale must not alert';end if;
 update public.offers set target_price=6,target_currency='USD' where id=lid;
 perform public.record_quote(lid,'{"price":5,"regular":8,"currency":"USD","discount":38,"status":"available"}',(select checked_at::text from public.offers where id=lid));
 if (select count(*) from public.notifications where offer_id=lid and kind='target' and body like '¡Por debajo%· Mínimo registrado desde el __/__/____')<>1 then raise exception 'Target alert must mention the low';end if;
 if (select count(*) from public.notifications where offer_id=lid)<>4 then raise exception 'One change must create one alert';end if;
 end;

 -- Bought games do not alert about sales unless the switch is off. Family access still alerts.
 declare bought uuid; page uuid; access text; expected integer; cost integer:=100; target integer;
 begin
 insert into public.games(owner_id,data) values('99999999-9999-4999-8999-999999999991','{"title":"Bought"}') returning id into bought;
 insert into public.playthroughs(owner_id,game_id,data) values('99999999-9999-4999-8999-999999999991',bought,'{"status":"wishlist"}');
 insert into public.offers(owner_id,game_id,url,store,product,region) values('99999999-9999-4999-8999-999999999991',bought,'https://store.steampowered.com/app/902/','steam','902','AR') returning id into page;
 perform public.record_quote(page,'{"price":100,"regular":100,"currency":"USD","discount":0,"status":"available"}',null);
 if not (select skip_owned_discounts from public.notification_preferences where owner_id='99999999-9999-4999-8999-999999999991') then raise exception 'Bought games must be skipped by default';end if;
 -- Without and with an Objetivo above every price, so both kinds of alert are covered.
 foreach target in array array[null,1000] loop
  update public.offers set target_price=target,target_currency='USD' where id=page;
  foreach access in array array['Si','sí',' Comprado ','No','En familia',''] loop
   update public.games set data=data||jsonb_build_object('ownership',access) where id=bought;
   select count(*) into expected from public.notifications where game_id=bought;
   if access in ('No','En familia','') then expected:=expected+1;end if;
   cost:=cost-1;
   perform public.record_quote(page,jsonb_build_object('price',cost,'regular',100,'currency','USD','discount',100-cost,'status','available'),(select checked_at::text from public.offers where id=page));
   if (select count(*) from public.notifications where game_id=bought)<>expected then raise exception 'Sale alert for access "%" and target %',access,target;end if;
  end loop;
 end loop;
 if (select count(*) from public.notifications where game_id=bought and kind='target')<>3 then raise exception 'Target alerts missing';end if;
 update public.notification_preferences set skip_owned_discounts=false where owner_id='99999999-9999-4999-8999-999999999991';
 update public.games set data=data||'{"ownership":"Si"}' where id=bought;
 perform public.record_quote(page,jsonb_build_object('price',50,'regular',100,'currency','USD','discount',50,'status','available'),(select checked_at::text from public.offers where id=page));
 if (select count(*) from public.notifications where game_id=bought)<>7 then raise exception 'Switch off must alert for bought games';end if;
 update public.notification_preferences set skip_owned_discounts=true where owner_id='99999999-9999-4999-8999-999999999991';
 end;

 -- Release dates: the first check is the reference; later changes on the page alert once.
 declare up uuid; steam uuid; ar uuid; k integer; body_text text;
 begin
 insert into public.games(owner_id,data) values('99999999-9999-4999-8999-999999999991','{"title":"Dated","release":"unknown","year":null}') returning id into up;
 insert into public.playthroughs(owner_id,game_id,data) values('99999999-9999-4999-8999-999999999991',up,'{"status":"upcoming"}');
 insert into public.offers(owner_id,game_id,url,store,product,region) values('99999999-9999-4999-8999-999999999991',up,'https://store.steampowered.com/app/901/','steam','901','AR') returning id into steam;
 perform public.record_quote(steam,'{"name":"Dated","status":"upcoming","price":null}',null);
 if exists(select 1 from public.notifications where game_id=up) then raise exception 'Page without a date alerted';end if;
 perform public.record_quote(steam,'{"name":"Dated","releaseDate":"2098-q1","status":"upcoming","price":null}',(select checked_at::text from public.offers where id=steam));
 select body into body_text from public.notifications where game_id=up and kind='release-date';
 if body_text is distinct from 'Ya tiene fecha de lanzamiento: Q1 2098' then raise exception 'Announcement: %',body_text;end if;
 perform public.record_quote(steam,'{"name":"Dated","releaseDate":"2098-q1","status":"upcoming","price":null}',(select checked_at::text from public.offers where id=steam));
 perform public.record_quote(steam,'{"name":"Dated","release":"Coming soon","status":"upcoming","price":null}',(select checked_at::text from public.offers where id=steam));
 perform public.record_quote(steam,'{"status":"unavailable","price":null}',(select checked_at::text from public.offers where id=steam));
 perform public.record_quote(steam,'{"name":"Dated","releaseDate":"2098-q1","status":"upcoming","price":null}',(select checked_at::text from public.offers where id=steam));
 if (select count(*) from public.notifications where game_id=up)<>1 then raise exception 'Unchanged or withdrawn date alerted';end if;
 perform public.record_quote(steam,'{"name":"Dated","releaseDate":"2098-03-05","status":"upcoming","price":null}',(select checked_at::text from public.offers where id=steam));
 if not exists(select 1 from public.notifications where game_id=up and body='Cambió la fecha de lanzamiento: 05/03/2098 (antes: Q1 2098)' and url='/?tab=upcoming') then raise exception 'Date change missing';end if;
 -- A second page that disagrees rewrites the date at every check, without alerts.
 insert into public.offers(owner_id,game_id,url,store,product,region) values('99999999-9999-4999-8999-999999999991',up,'https://www.nintendo.com/es-ar/store/products/dated-switch/','nintendo','dated','AR') returning id into ar;
 perform public.record_quote(ar,'{"name":"Dated","releaseDate":"2098","status":"available","price":null}',null);
 for k in 1..3 loop
  perform public.record_quote(steam,'{"name":"Dated","releaseDate":"2098-03-05","status":"upcoming","price":null}',(select checked_at::text from public.offers where id=steam));
  perform public.record_quote(ar,'{"name":"Dated","releaseDate":"2098","status":"available","price":null}',(select checked_at::text from public.offers where id=ar));
 end loop;
 if (select count(*) from public.notifications where game_id=up)<>2 then raise exception 'Two stores that disagree alerted repeatedly';end if;
 -- It catches up with a date already announced by the first page.
 perform public.record_quote(ar,'{"name":"Dated","releaseDate":"2098-03-05","status":"available","price":null}',(select checked_at::text from public.offers where id=ar));
 if (select count(*) from public.notifications where game_id=up)<>2 then raise exception 'The same date alerted twice';end if;
 -- Off means off, also for pushes already queued; the page's date is still remembered.
 if not exists(select 1 from jsonb_array_elements(public.claim_notification_deliveries('99999999-9999-4999-8999-999999999991')) d where d->>'title'='Dated') then raise exception 'Release date push missing';end if;
 update public.notification_deliveries set lease_until=null,next_attempt_at=now() where owner_id='99999999-9999-4999-8999-999999999991';
 update public.notification_preferences set release_dates=false where owner_id='99999999-9999-4999-8999-999999999991';
 if exists(select 1 from jsonb_array_elements(public.claim_notification_deliveries('99999999-9999-4999-8999-999999999991')) d where d->>'title'='Dated') then raise exception 'Release date push ignored the switch';end if;
 perform public.record_quote(steam,'{"name":"Dated","releaseDate":"2099","status":"upcoming","price":null}',(select checked_at::text from public.offers where id=steam));
 update public.notification_preferences set release_dates=true where owner_id='99999999-9999-4999-8999-999999999991';
 perform public.record_quote(steam,'{"name":"Dated","releaseDate":"2099","status":"upcoming","price":null}',(select checked_at::text from public.offers where id=steam));
 if (select count(*) from public.notifications where game_id=up)<>2 then raise exception 'Disabled release date alerts ignored';end if;
 -- A date that has arrived belongs to the release alert.
 perform public.record_quote(steam,'{"name":"Dated","releaseDate":"2020-01-01","status":"available","price":null}',(select checked_at::text from public.offers where id=steam));
 if exists(select 1 from public.notifications where game_id=up and body like '%2020%') then raise exception 'Past date alerted';end if;
 end;
end $tests$;
set local role authenticated;
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999992',true);
do $isolation$ begin
 if (select count(*) from public.notifications)<>0 or (select count(*) from public.notification_preferences)<>1 then raise exception 'Owner isolation failed';end if;
 begin perform public.request_test_notification('https://fcm.googleapis.com/notify-fixture-one');raise exception 'Other owner test sent';
 exception when others then if sqlerrm='Other owner test sent' then raise;end if;end;
 if has_function_privilege('authenticated','public.claim_notification_deliveries(uuid)','execute') or
 has_function_privilege('anon','public.enqueue_due_releases(uuid[])','execute') or
 has_table_privilege('authenticated','public.notification_deliveries','select') or
 has_column_privilege('authenticated','public.notifications','title','update') then raise exception 'Unsafe notification grants';end if;
end $isolation$;
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999991',true);
select public.request_test_notification('https://fcm.googleapis.com/notify-fixture-one');
reset role;
do $test_device$ begin
 if(select count(*) from public.notification_deliveries d join public.notifications n on n.id=d.event_id where n.kind='test' and n.owner_id='99999999-9999-4999-8999-999999999991')<>1 then raise exception 'Test should target only requesting device';end if;
end $test_device$;
select 'PASS: discount/target baseline and deduplication, preferences, releases, per-device retries, leases and owner isolation' as result;
rollback;
