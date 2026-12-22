-- Saves an entry together with the target prices typed in the same form. It is
-- one transaction, so when the entry is refused the prices stay as they were.
-- Row level security limits both updates to the caller's own rows.
create function public.save_record_with_targets(
  input jsonb,
  record_id uuid,
  expected text,
  targets jsonb
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare target jsonb;
begin
  if jsonb_typeof(targets) is distinct from 'array' then
    raise exception 'Objetivo inválido';
  end if;
  -- Store pages go before the game, in the order in which the price worker locks them.
  for target in select value from jsonb_array_elements(targets) loop
    update public.offers set
      target_price = (target->>'target_price')::numeric,
      target_currency = case when target->>'target_price' is null then null else currency end
    where id = (target->>'id')::uuid;
    if not found then raise exception 'NOT_FOUND'; end if;
  end loop;
  return public.save_record_result(input, record_id, expected);
end;
$$;

revoke all on function public.save_record_with_targets(jsonb, uuid, text, jsonb) from public, anon;
grant execute on function public.save_record_with_targets(jsonb, uuid, text, jsonb) to authenticated;
