-- MANUAL, NO EJECUTADO. Instalar una sola vez después de la sincronización
-- Plantilla -> Sesiones V3. Corrige únicamente la validación de distribuciones.
begin;

select pg_catalog.pg_advisory_xact_lock(
  pg_catalog.hashtextextended('nexo:sessions_roster_distribution_fix_v1',0)
);

do $preflight$
declare
  v_definition text;
begin
  if current_user<>'postgres' or auth.uid() is not null then
    raise exception 'Instalar como postgres sin JWT de aplicación';
  end if;
  if to_regclass('public.planned_session_player_roster') is null
     or to_regclass('public.planned_session_distributions') is null
     or to_regprocedure('public.planned_session_04b_lock(uuid,integer)') is null
     or to_regprocedure('public.save_planned_session_distributions_05(uuid,integer,text,jsonb,jsonb)') is null
     or to_regprocedure('public.save_planned_session_exercise_dimensions_v12(uuid,integer,text,jsonb,jsonb,jsonb)') is null
     or to_regprocedure('public.sync_planned_session_roster_v1(uuid,integer)') is null then
    raise exception 'Falta el contrato instalado de Sesiones, distribuciones V12 o sincronización V3';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='planned_session_player_roster'
      and column_name='is_active_for_session' and data_type='boolean'
      and is_nullable='NO' and column_default is not null
  ) then
    raise exception 'Falta planned_session_player_roster.is_active_for_session de la sincronización V3';
  end if;
  select pg_catalog.pg_get_functiondef(
    'public.save_planned_session_distributions_05(uuid,integer,text,jsonb,jsonb)'::regprocedure
  ) into v_definition;
  if v_definition !~ 'Distribución incompleta para la plantilla o los ejercicios actuales'
     or v_definition !~ 'planned_session_player_roster'
     or v_definition ~ 'is_active_for_session' then
    raise exception 'La RPC de distribuciones no coincide con la versión anterior revisada o ya está corregida';
  end if;
  if pg_catalog.pg_get_functiondef(
      'public.save_planned_session_exercise_dimensions_v12(uuid,integer,text,jsonb,jsonb,jsonb)'::regprocedure
    ) !~ 'save_planned_session_distributions_05' then
    raise exception 'El wrapper V12 no delega en la RPC de distribuciones revisada';
  end if;
  if public.planned_session_delete_contract_v1() is not true then
    raise exception 'El contrato de eliminación de sesiones no es válido antes de la corrección';
  end if;
end
$preflight$;

create or replace function public.save_planned_session_distributions_05(
  p_session_id uuid,p_expected_revision integer,p_formation_key text,
  p_player_layout jsonb,p_space_zones jsonb)
returns integer language plpgsql security definer set search_path=pg_catalog as $function$
declare
  v_ctx record;
  v_old record;
  v_exists boolean;
  v_snapshot jsonb:='[]'::jsonb;
  v_item jsonb;
  v_id uuid;
  v_seen uuid[]:='{}'::uuid[];
  v_roster_count integer;
  v_slot_count integer;
  v_revision integer;
  v_x numeric;
  v_y numeric;
  v_w numeric;
  v_h numeric;
  v_before jsonb;
  v_after jsonb;
  v_before_hash text;
  v_after_hash text;
begin
  if jsonb_typeof(p_player_layout) is distinct from 'array'
     or jsonb_typeof(p_space_zones) is distinct from 'array'
     or octet_length(p_player_layout::text)>65536
     or octet_length(p_space_zones::text)>65536
     or jsonb_array_length(p_player_layout)>100
     or jsonb_array_length(p_space_zones)>100
     or (p_formation_key is not null and p_formation_key not in
       ('4-4-2','4-2-3-1','4-3-3','4-1-4-1','3-5-2','5-3-2','3-4-3')) then
    raise exception 'Distribución inválida' using errcode='22023';
  end if;

  select * into v_ctx
  from public.planned_session_04b_lock(p_session_id,p_expected_revision);

  select formation_key,specific_positions_snapshot,player_layout,space_zones
    into v_old
  from public.planned_session_distributions
  where session_id=p_session_id
  for update;
  v_exists:=found;

  select count(*) into v_roster_count
  from public.planned_session_player_roster roster_row
  where roster_row.session_id=p_session_id
    and roster_row.is_active_for_session;

  select count(*) into v_slot_count
  from public.planned_session_slots session_slot
  where session_slot.session_id=p_session_id;

  if (p_formation_key is null and jsonb_array_length(p_player_layout)<>0)
     or (p_formation_key is not null and
       (v_roster_count=0 or jsonb_array_length(p_player_layout)<>v_roster_count))
     or jsonb_array_length(p_space_zones)<>v_slot_count then
    raise exception 'Distribución incompleta para la plantilla activa o los ejercicios actuales'
      using errcode='23514';
  end if;

  if v_exists then
    v_snapshot:=v_old.specific_positions_snapshot;
  end if;
  if p_formation_key is not null then
    select coalesce(jsonb_agg(jsonb_build_object(
      'player_id',roster_row.player_id,
      'position_key',roster_row.specific_position_key_snapshot
    ) order by roster_row.player_id),'[]'::jsonb)
    into v_snapshot
    from public.planned_session_player_roster roster_row
    where roster_row.session_id=p_session_id
      and roster_row.is_active_for_session;
  end if;

  for v_item in select entry.value from jsonb_array_elements(p_player_layout) entry(value) loop
    if jsonb_typeof(v_item) is distinct from 'object'
       or not (v_item ?& array['player_id','placement','x','y'])
       or exists (select 1 from jsonb_object_keys(v_item) object_key(key)
         where object_key.key not in ('player_id','placement','x','y'))
       or jsonb_typeof(v_item->'player_id') is distinct from 'string'
       or jsonb_typeof(v_item->'placement') is distinct from 'string'
       or coalesce(v_item->>'placement' not in ('auto','manual','unplaced'),true) then
      raise exception 'Ubicación de jugador inválida' using errcode='22023';
    end if;
    v_id:=(v_item->>'player_id')::uuid;
    if v_id=any(v_seen) or not exists (
      select 1
      from public.planned_session_player_roster roster_row
      where roster_row.session_id=p_session_id
        and roster_row.player_id=v_id
        and roster_row.is_active_for_session
    ) then
      raise exception 'Jugador inactivo, ajeno o duplicado en la distribución'
        using errcode='23514';
    end if;
    v_seen:=array_append(v_seen,v_id);
    if v_item->>'placement'='unplaced' then
      if jsonb_typeof(v_item->'x') is distinct from 'null'
         or jsonb_typeof(v_item->'y') is distinct from 'null' then
        raise exception 'Jugador sin ubicación con coordenadas' using errcode='22023';
      end if;
    else
      if jsonb_typeof(v_item->'x') is distinct from 'number'
         or jsonb_typeof(v_item->'y') is distinct from 'number' then
        raise exception 'Coordenadas de jugador inválidas' using errcode='22023';
      end if;
      v_x:=(v_item->>'x')::numeric;
      v_y:=(v_item->>'y')::numeric;
      if v_x<0 or v_x>100 or v_y<0 or v_y>100 then
        raise exception 'Coordenadas de jugador fuera del campo' using errcode='22023';
      end if;
      if v_item->>'placement'='auto' and not exists (
        select 1 from jsonb_array_elements(v_snapshot) snapshot_entry(value)
        where snapshot_entry.value->>'player_id'=v_id::text
          and snapshot_entry.value->>'position_key' is not null
      ) then
        raise exception 'Jugador sin posición específica inequívoca: usar sin ubicación'
          using errcode='23514';
      end if;
    end if;
  end loop;

  v_seen:='{}'::uuid[];
  for v_item in select entry.value from jsonb_array_elements(p_space_zones) entry(value) loop
    if jsonb_typeof(v_item) is distinct from 'object'
       or not (v_item ?& array['slot_id','x','y','w','h','color','provisional'])
       or exists (select 1 from jsonb_object_keys(v_item) object_key(key)
         where object_key.key not in ('slot_id','x','y','w','h','color','provisional'))
       or jsonb_typeof(v_item->'slot_id') is distinct from 'string'
       or jsonb_typeof(v_item->'provisional') is distinct from 'boolean'
       or jsonb_typeof(v_item->'color') is distinct from 'string'
       or coalesce(v_item->>'color' not in
         ('blue','red','green','yellow','purple','orange','teal'),true)
       or jsonb_typeof(v_item->'x') is distinct from 'number'
       or jsonb_typeof(v_item->'y') is distinct from 'number'
       or jsonb_typeof(v_item->'w') is distinct from 'number'
       or jsonb_typeof(v_item->'h') is distinct from 'number' then
      raise exception 'Zona de ejercicio inválida' using errcode='22023';
    end if;
    v_id:=(v_item->>'slot_id')::uuid;
    if v_id=any(v_seen) or not exists (
      select 1 from public.planned_session_slots session_slot
      where session_slot.id=v_id and session_slot.session_id=p_session_id
    ) then
      raise exception 'Ejercicio ajeno o duplicado en distribución de espacio'
        using errcode='23514';
    end if;
    v_seen:=array_append(v_seen,v_id);
    v_x:=(v_item->>'x')::numeric;
    v_y:=(v_item->>'y')::numeric;
    v_w:=(v_item->>'w')::numeric;
    v_h:=(v_item->>'h')::numeric;
    if v_x<0 or v_y<0 or v_w<=0 or v_h<=0
       or v_x+v_w>100 or v_y+v_h>100 then
      raise exception 'Zona fuera del campo' using errcode='22023';
    end if;
  end loop;

  v_before:=case when v_exists then jsonb_build_object(
    'formation',v_old.formation_key,
    'specific',v_old.specific_positions_snapshot,
    'players',v_old.player_layout,
    'zones',v_old.space_zones
  ) else '{}'::jsonb end;
  v_after:=jsonb_build_object(
    'formation',p_formation_key,
    'specific',v_snapshot,
    'players',p_player_layout,
    'zones',p_space_zones
  );
  if v_before=v_after then return p_expected_revision; end if;

  v_before_hash:=md5(jsonb_build_object(
    'session',public.planned_session_04b_state(p_session_id),
    'distribution',v_before
  )::text);

  insert into public.planned_session_distributions(
    session_id,formation_key,specific_positions_snapshot,player_layout,space_zones
  ) values (
    p_session_id,p_formation_key,v_snapshot,p_player_layout,p_space_zones
  )
  on conflict (session_id) do update set
    formation_key=excluded.formation_key,
    specific_positions_snapshot=excluded.specific_positions_snapshot,
    player_layout=excluded.player_layout,
    space_zones=excluded.space_zones,
    updated_at=now();

  update public.planned_training_sessions
  set revision=revision+1
  where id=p_session_id
  returning revision into v_revision;

  v_after_hash:=md5(jsonb_build_object(
    'session',public.planned_session_04b_state(p_session_id),
    'distribution',v_after
  )::text);

  insert into public.planned_session_audit_events(
    session_id,revision,actor_membership_id,event_type,changed_sections,
    before_hash,after_hash,metadata
  ) values (
    p_session_id,v_revision,v_ctx.actor_id,
    case when v_ctx.planning_state='confirmed' then 'confirmed_saved' else 'draft_saved' end,
    array['distributions'],v_before_hash,v_after_hash,
    jsonb_build_object(
      'operation','save_distributions_05_active_roster',
      'players',jsonb_array_length(p_player_layout),
      'zones',jsonb_array_length(p_space_zones)
    )
  );
  return v_revision;
end
$function$;

comment on function public.save_planned_session_distributions_05(uuid,integer,text,jsonb,jsonb) is
  'NEXO Sesiones: distribución validada contra roster activo sincronizado';
alter function public.save_planned_session_distributions_05(uuid,integer,text,jsonb,jsonb)
  owner to postgres;
revoke all on function public.save_planned_session_distributions_05(uuid,integer,text,jsonb,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.save_planned_session_distributions_05(uuid,integer,text,jsonb,jsonb)
  to authenticated;

do $postflight$
declare
  v_definition text;
begin
  select pg_catalog.pg_get_functiondef(
    'public.save_planned_session_distributions_05(uuid,integer,text,jsonb,jsonb)'::regprocedure
  ) into v_definition;
  if v_definition !~ 'is_active_for_session'
     or v_definition !~ 'specific_position_key_snapshot'
     or v_definition !~ 'Jugador inactivo, ajeno o duplicado'
     or v_definition !~ 'save_distributions_05_active_roster'
     or not pg_catalog.has_function_privilege('authenticated',
       'public.save_planned_session_distributions_05(uuid,integer,text,jsonb,jsonb)','EXECUTE')
     or pg_catalog.has_function_privilege('anon',
       'public.save_planned_session_distributions_05(uuid,integer,text,jsonb,jsonb)','EXECUTE') then
    raise exception 'La RPC corregida no supera el postflight de seguridad';
  end if;
  if public.planned_session_delete_contract_v1() is not true then
    raise exception 'La corrección alteró el contrato de eliminación de sesiones';
  end if;
end
$postflight$;

notify pgrst,'reload schema';
commit;
