-- SOLO LECTURA. Ejecutar después de instalar la corrección.
select
  to_regprocedure('public.save_planned_session_distributions_05(uuid,integer,text,jsonb,jsonb)') is not null
    as rpc_distribucion_instalada,
  pg_get_functiondef('public.save_planned_session_distributions_05(uuid,integer,text,jsonb,jsonb)'::regprocedure)
    ~ 'is_active_for_session' as valida_solo_roster_activo,
  pg_get_functiondef('public.save_planned_session_distributions_05(uuid,integer,text,jsonb,jsonb)'::regprocedure)
    ~ 'specific_position_key_snapshot' as usa_posicion_sincronizada,
  pg_get_functiondef('public.save_planned_session_distributions_05(uuid,integer,text,jsonb,jsonb)'::regprocedure)
    ~ 'Jugador inactivo, ajeno o duplicado' as rechaza_ids_no_activos,
  pg_get_functiondef('public.save_planned_session_exercise_dimensions_v12(uuid,integer,text,jsonb,jsonb,jsonb)'::regprocedure)
    ~ 'save_planned_session_distributions_05' as wrapper_v12_compatible,
  has_function_privilege('authenticated',
    'public.save_planned_session_distributions_05(uuid,integer,text,jsonb,jsonb)','EXECUTE')
    as autenticado_habilitado,
  not has_function_privilege('anon',
    'public.save_planned_session_distributions_05(uuid,integer,text,jsonb,jsonb)','EXECUTE')
    as anon_bloqueado,
  public.planned_session_delete_contract_v1() as eliminacion_sesiones_compatible;

with target as (
  select id,revision
  from public.planned_training_sessions
  where club_team_season_id='961970c8-0fcf-4c45-94d6-787647619c61'::uuid
    and session_date='2026-11-29'::date and session_number=2
), counts as (
  select count(*) as roster_total,
    count(*) filter(where roster_row.is_active_for_session) as roster_activo,
    count(*) filter(where not roster_row.is_active_for_session) as roster_inactivo
  from public.planned_session_player_roster roster_row
  where roster_row.session_id=(select id from target)
), distribution as (
  select jsonb_array_length(player_layout) as jugadores_layout,
    jsonb_array_length(space_zones) as zonas_layout
  from public.planned_session_distributions
  where session_id=(select id from target)
), slots as (
  select count(*) as ejercicios
  from public.planned_session_slots
  where session_id=(select id from target)
)
select target.id as session_id,target.revision,counts.*,distribution.*,slots.*,
  distribution.jugadores_layout=counts.roster_activo as layout_coincide_con_activos,
  distribution.zonas_layout=slots.ejercicios as zonas_coinciden_con_ejercicios
from target cross join counts cross join distribution cross join slots;

select count(*) as autorizaciones_sync_transitorias_pendientes
from public.planned_session_roster_sync_authorizations_v1;
