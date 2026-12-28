-- Accept quarters (2027-q1), as Steam announces them, in saves and store refreshes.
-- Both functions are otherwise unchanged.
create or replace function public.save_record(input jsonb,record_id uuid default null,expected text default null,snapshot jsonb default null) returns jsonb language plpgsql security invoker set search_path='' as $$
declare gid uuid;pid uuid;current_stamp timestamptz;removed timestamptz;meta jsonb;journal jsonb;release_value text;existing_release jsonb;existing_cover jsonb;existing_scale jsonb;
begin
 if not private.is_member() then raise exception 'No autorizado';end if;
 if coalesce(length(trim(input->>'title')),0)=0 or length(input->>'title')>300 then raise exception 'Título inválido';end if;
 if input ? 'cover' and not private.cover_metadata_is_valid(input->'cover') then raise exception 'Portada inválida';end if;
 if input ? 'scale' and input->'scale' <> 'null'::jsonb and (jsonb_typeof(input->'scale') is distinct from 'string' or input->>'scale' not in ('indie','aa','aaa')) then raise exception 'Escala inválida';end if;
 meta=jsonb_build_object('title',input->'title','year',input->'year','platforms',input->'platforms','ownership',input->'ownership','priority',input->'priority','hype',input->'hype','estimated',input->'estimated');
 if input ? 'scale' and input->'scale' <> 'null'::jsonb then meta=meta||jsonb_build_object('scale',input->'scale');end if;
 if input ? 'release' then
   if jsonb_typeof(input->'release') is distinct from 'string' then raise exception 'Lanzamiento inválido'; end if;
   release_value=trim(input->>'release');
   if release_value not in ('','unknown') then
     if release_value !~ '^[0-9]{4}(-[0-9]{2}-[0-9]{2}|-(spring|summer|autumn|winter|q[1-4]))?$'
       or substring(release_value,1,4)::int not between 1950 and 2200 then raise exception 'Lanzamiento inválido'; end if;
     if release_value ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then perform release_value::date; end if;
     meta=meta||jsonb_build_object('year',substring(release_value,1,4)::int);
   else meta=meta||jsonb_build_object('year',null); end if;
   meta=meta||jsonb_build_object('release',release_value);
 end if;
 journal=input-array['id','gameId','cover','scale','title','year','release','platforms','ownership','priority','hype','estimated','sourceKey','sourceSnapshot','updated_at','offers','links','raw'];
 if record_id is not null then
   select p.game_id,p.updated_at,p.deleted_at,g.data->'release',g.data->'cover',g.data->'scale' into gid,current_stamp,removed,existing_release,existing_cover,existing_scale from public.playthroughs p join public.games g on g.id=p.game_id where p.id=record_id and p.owner_id=(select auth.uid()) for update of g;
   if gid is null then raise exception 'NOT_FOUND';end if;
   if removed is not null then raise exception 'GONE';end if;
   if expected is null or current_stamp<>expected::timestamptz then raise exception 'CONFLICT: la entrada cambió en otro dispositivo';end if;
   if input ? 'cover' then meta=meta||jsonb_build_object('cover',input->'cover'); elsif existing_cover is not null and jsonb_typeof(existing_cover)<>'null' then meta=meta||jsonb_build_object('cover',existing_cover);end if;
   if not (input ? 'scale') and existing_scale is not null then meta=meta||jsonb_build_object('scale',existing_scale);end if;
   if input ? 'scale' and input->'scale'='null'::jsonb then meta=meta||jsonb_build_object('scale',null);end if;
   if not (input ? 'release') and existing_release is not null then
     meta=meta||jsonb_build_object('release',existing_release);
     if meta->>'release'='unknown' then meta=meta||jsonb_build_object('year',null);end if;
   end if;
   update public.games set data=meta where id=gid and data is distinct from meta;
   update public.playthroughs set data=journal,source_snapshot=coalesce(snapshot,source_snapshot),updated_at=clock_timestamp() where id=record_id returning id into pid;
 else
   if input->>'gameId' is not null then select id into gid from public.games where id=(input->>'gameId')::uuid and owner_id=(select auth.uid()) for update; if gid is null then raise exception 'Juego no encontrado';end if;
   else if input ? 'cover' then meta=meta||jsonb_build_object('cover',input->'cover');end if; insert into public.games(owner_id,data)values((select auth.uid()),meta)returning id into gid;end if;
   insert into public.playthroughs(game_id,owner_id,data,source_key,source_snapshot)values(gid,(select auth.uid()),journal,nullif(input->>'sourceKey',''),coalesce(snapshot,'{}')) returning id into pid;
 end if;
 return jsonb_build_object('id',pid,'gameId',gid);
end $$;

create or replace function public.record_quote(offer_id uuid,quote jsonb,expected text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 old public.offers;np numeric;nc text;nd int;notification public.notifications;changed boolean;store_name text;
 release_value text;release_year int;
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
     update public.games g
       set data=g.data||jsonb_build_object('release',release_value,'year',release_year)
       where g.id=old.game_id and g.owner_id=old.owner_id
         and (g.data->>'release' is distinct from release_value
           or g.data->>'year' is distinct from release_year::text);
   end if;
 end if;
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
