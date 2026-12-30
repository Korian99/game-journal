-- "Sin horas estimadas" in Revisar datos: lets that notice be hidden and restored.
-- No existing game, playthrough, preference or hidden notice is changed.
alter table public.data_check_dismissals drop constraint data_check_dismissals_kind_check;
alter table public.data_check_dismissals add constraint data_check_dismissals_kind_check
 check (kind in ('invalid-start','invalid-finish','date-order','rating-range','hours-range','status-dates','missing-review','missing-console','missing-hours','missing-estimate'));

-- Same as before plus missing-estimate. Keep aligned with findingFields in src/features/settings/data-checks.ts.
create or replace function private.data_check_values(data jsonb,kind text) returns jsonb
language sql immutable set search_path='' as $$
 select case kind
 when 'invalid-start' then jsonb_build_array(coalesce(nullif(data->>'status','backlog'),'wishlist'),coalesce(data->>'started',''))
 when 'invalid-finish' then jsonb_build_array(coalesce(nullif(data->>'status','backlog'),'wishlist'),coalesce(data->>'finished',''))
 when 'date-order' then jsonb_build_array(coalesce(data->>'started',''),coalesce(data->>'finished',''))
 when 'rating-range' then jsonb_build_array(data->'rating')
 when 'hours-range' then jsonb_build_array(data->'hours')
 when 'status-dates' then jsonb_build_array(coalesce(nullif(data->>'status','backlog'),'wishlist'),coalesce(data->>'started',''),coalesce(data->>'finished',''))
 when 'missing-review' then jsonb_build_array(coalesce(nullif(data->>'status','backlog'),'wishlist'),data->'rating')
 when 'missing-console' then jsonb_build_array(coalesce(nullif(data->>'status','backlog'),'wishlist'),coalesce(data->>'device',''))
 when 'missing-hours' then jsonb_build_array(coalesce(nullif(data->>'status','backlog'),'wishlist'),data->'hours')
 when 'missing-estimate' then jsonb_build_array(coalesce(data->>'estimated',''))
 else null end
$$;

-- Same as before plus missing-estimate. Estimated hours are stored on the game, so facts now include it.
create or replace function public.apply_data_check_command(command jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare caller uuid:=auth.uid();action text:=command->>'action';key text;enabled boolean;entry uuid;finding_kind text;facts jsonb;
begin
 if caller is null or not private.is_member() then raise exception 'FORBIDDEN' using errcode='42501';end if;
 if jsonb_typeof(command) is distinct from 'object' then raise exception 'Invalid check command' using errcode='22023';end if;
 if action='preference' then
  key:=command->>'key';
  if key not in ('review','console','hours') or key is null or jsonb_typeof(command->'enabled') is distinct from 'boolean' or command-'action'-'key'-'enabled'<>'{}'::jsonb then raise exception 'Invalid preference' using errcode='22023';end if;
  enabled:=(command->>'enabled')::boolean;
  insert into public.data_check_preferences as p(owner_id,review,console,hours)
   values(caller,key='review' and enabled,key='console' and enabled,key='hours' and enabled)
   on conflict(owner_id) do update set
    review=case when key='review' then enabled else p.review end,
    console=case when key='console' then enabled else p.console end,
    hours=case when key='hours' then enabled else p.hours end;
 elsif action in ('dismiss','restore') then
  if command-'action'-'entryId'-'kind'-'values'<>'{}'::jsonb or jsonb_typeof(command->'kind') is distinct from 'string' or jsonb_typeof(command->'values') is distinct from 'array' then raise exception 'Invalid finding' using errcode='22023';end if;
  entry:=(command->>'entryId')::uuid;finding_kind:=command->>'kind';
  if finding_kind not in ('invalid-start','invalid-finish','date-order','rating-range','hours-range','status-dates','missing-review','missing-console','missing-hours','missing-estimate') or jsonb_array_length(command->'values')>3 then raise exception 'Invalid finding' using errcode='22023';end if;
  select g.data||p.data into facts from public.playthroughs p join public.games g on g.id=p.game_id and g.owner_id=p.owner_id
   where p.id=entry and p.owner_id=caller and p.deleted_at is null for share;
  if not found then raise exception 'NOT_FOUND' using errcode='P0002';end if;
  if action='dismiss' then
   if private.data_check_values(facts,finding_kind) is distinct from command->'values' then raise exception 'CONFLICT: finding changed' using errcode='40001';end if;
   insert into public.data_check_dismissals(owner_id,entry_id,kind,field_values) values(caller,entry,finding_kind,command->'values')
    on conflict(owner_id,entry_id,kind) do update set field_values=excluded.field_values;
  else
   if exists(select 1 from public.data_check_dismissals d where d.owner_id=caller and d.entry_id=entry and d.kind=finding_kind and d.field_values is distinct from command->'values') then raise exception 'CONFLICT: dismissal changed' using errcode='40001';end if;
   delete from public.data_check_dismissals d where d.owner_id=caller and d.entry_id=entry and d.kind=finding_kind and d.field_values=command->'values';
  end if;
 else raise exception 'Invalid check action' using errcode='22023';end if;
 return public.get_data_check_state();
end $$;

-- The existing trigger watches playthroughs only; estimated hours change on the game.
create function private.invalidate_estimate_dismissals() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 delete from public.data_check_dismissals d using public.playthroughs p
  where p.game_id=new.id and p.owner_id=new.owner_id and d.owner_id=p.owner_id and d.entry_id=p.id and d.kind='missing-estimate';
 return new;
end $$;
revoke all on function private.invalidate_estimate_dismissals() from public,anon,authenticated;
create trigger invalidate_estimate_dismissals after update of data on public.games
 for each row when (coalesce(old.data->>'estimated','') is distinct from coalesce(new.data->>'estimated',''))
 execute function private.invalidate_estimate_dismissals();
