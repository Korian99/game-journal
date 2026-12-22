-- Synthetic accounts in an isolated disposable database only.
begin;
insert into auth.users(id,email) values
 ('97979797-1111-4111-8111-111111111111','targets-one@example.invalid'),
 ('97979797-2222-4222-8222-222222222222','targets-two@example.invalid');
insert into public.members(id,display_name) values
 ('97979797-1111-4111-8111-111111111111','Targets one'),
 ('97979797-2222-4222-8222-222222222222','Targets two');
set local role authenticated;
select set_config('request.jwt.claim.sub','97979797-1111-4111-8111-111111111111',true);
do $$
declare
  saved jsonb; changed jsonb; page uuid; other uuid;
  function_name constant text := 'public.save_record_with_targets(jsonb,uuid,text,jsonb)';
  procedure_input jsonb;
begin
  saved := public.save_record_result('{"title":"Targets fixture","status":"wishlist","pages":["https://store.steampowered.com/app/620/","https://store.steampowered.com/app/400/"]}');
  update public.offers set currency = 'USD', target_price = 10, target_currency = 'USD';
  select id into page from public.offers where product = '620';
  select id into other from public.offers where product = '400';

  -- Both the entry and its prices are saved, and an empty price clears the target.
  procedure_input := jsonb_build_object('title', 'Targets fixture', 'status', 'wishlist', 'notes', 'First');
  changed := public.save_record_with_targets(
    procedure_input, (saved->>'id')::uuid, saved->>'revision',
    jsonb_build_array(
      jsonb_build_object('id', page, 'target_price', 8.5),
      jsonb_build_object('id', other, 'target_price', null)));
  if changed->'record'->>'notes' is distinct from 'First' then raise exception 'Entry not saved'; end if;
  if (select (target_price, target_currency) from public.offers where id = page) is distinct from (8.5::numeric, 'USD'::text)
    then raise exception 'Target not saved'; end if;
  if (select (target_price, target_currency) from public.offers where id = other) is distinct from (null::numeric, null::text)
    then raise exception 'Target not cleared'; end if;

  -- An entry that changed elsewhere keeps the old prices.
  begin
    perform public.save_record_with_targets(
      procedure_input, (saved->>'id')::uuid, '2020-01-01T00:00:00Z',
      jsonb_build_array(jsonb_build_object('id', page, 'target_price', 1)));
    raise exception 'Outdated entry accepted';
  exception when raise_exception then if sqlerrm not like 'CONFLICT%' then raise; end if; end;
  if (select target_price from public.offers where id = page) <> 8.5 then raise exception 'Half saved: price changed'; end if;

  -- A price that cannot be saved keeps the old entry.
  begin
    perform public.save_record_with_targets(
      procedure_input || '{"notes":"Second"}', (saved->>'id')::uuid, changed->>'revision',
      jsonb_build_array(jsonb_build_object('id', page, 'target_price', -1)));
    raise exception 'Negative target accepted';
  exception when check_violation then null; end;
  begin
    perform public.save_record_with_targets(
      procedure_input || '{"notes":"Second"}', (saved->>'id')::uuid, changed->>'revision',
      jsonb_build_array(
        jsonb_build_object('id', page, 'target_price', 2),
        jsonb_build_object('id', gen_random_uuid(), 'target_price', 2)));
    raise exception 'Unknown store page accepted';
  exception when raise_exception then if sqlerrm <> 'NOT_FOUND' then raise; end if; end;
  if (select target_price from public.offers where id = page) <> 8.5 then raise exception 'Half saved: price changed'; end if;
  if (select data->>'notes' from public.playthroughs where id = (saved->>'id')::uuid) is distinct from 'First'
    then raise exception 'Half saved: entry changed'; end if;

  if has_function_privilege('anon', function_name, 'execute') then raise exception 'Anonymous save allowed'; end if;
  perform set_config('test.page', page::text, true);
end $$;

-- Another member can neither change the price nor save beside it.
select set_config('request.jwt.claim.sub','97979797-2222-4222-8222-222222222222',true);
do $$begin
  begin
    perform public.save_record_with_targets(
      '{"title":"Not mine","status":"wishlist"}', null, null,
      jsonb_build_array(jsonb_build_object('id', current_setting('test.page'), 'target_price', 1)));
    raise exception 'Cross-owner target accepted';
  exception when raise_exception then if sqlerrm <> 'NOT_FOUND' then raise; end if; end;
  if exists(select 1 from public.games) then raise exception 'Entry saved without its target'; end if;
end $$;
rollback;
