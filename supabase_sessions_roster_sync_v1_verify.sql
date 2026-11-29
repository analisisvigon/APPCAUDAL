-- Solo lectura. Ejecutar después de instalar supabase_sessions_roster_sync_v1.sql.
select
  to_regprocedure('public.sync_planned_session_roster_v1(uuid,integer)') is not null as rpc_instalada,
  to_regprocedure('public.planned_session_roster_sync_ready_v1()') is not null as verificador_instalado,
  public.planned_session_delete_contract_v1() as eliminacion_sesiones_compatible,
  pg_get_functiondef('public.confirm_planned_training_session_realized_v1(uuid,integer,boolean)'::regprocedure)
    ~ 'planned_session_realized_guest_snapshots_v1' as invitados_compatibles,
  not has_function_privilege('anon','public.sync_planned_session_roster_v1(uuid,integer)','EXECUTE') as anon_bloqueado,
  has_function_privilege('authenticated','public.sync_planned_session_roster_v1(uuid,integer)','EXECUTE') as autenticado_habilitado,
  not has_table_privilege('authenticated','public.planned_session_roster_sync_authorizations_v1','SELECT,INSERT,UPDATE,DELETE') as tabla_interna_bloqueada;

select column_name,data_type,is_nullable,column_default
from information_schema.columns
where table_schema='public' and table_name='planned_session_player_roster'
  and column_name in ('player_shirt_name_snapshot','specific_position_key_snapshot','is_active_for_session')
order by column_name;

select conname,convalidated,pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid='public.planned_session_player_roster'::regclass
  and conname in ('planned_session_roster_shirt_name_check','planned_session_roster_specific_position_check')
order by conname;

select
  pg_get_functiondef('public.guard_planned_session_player_roster()'::regprocedure)
    ~ 'planned_session_delete_authorized_v1' as conserva_excepcion_eliminacion,
  pg_get_functiondef('public.guard_planned_session_player_roster()'::regprocedure)
    ~ 'planned_session_roster_sync_authorized_v1' as permite_solo_sync_autorizado,
  pg_get_functiondef('public.confirm_planned_training_session_realized_v1(uuid,integer,boolean)'::regprocedure)
    ~ 'is_active_for_session' as realizacion_solo_activos,
  pg_get_functiondef('public.confirm_planned_training_session_realized_v1(uuid,integer,boolean)'::regprocedure)
    ~ 'planned_session_realized_guest_snapshots_v1' as conserva_snapshots_invitados;

select
  count(*) as filas_roster,
  count(*) filter (where is_active_for_session) as filas_activas,
  count(*) filter (where not is_active_for_session) as filas_historicas_inactivas,
  count(*) filter (where player_shirt_name_snapshot is not null) as con_nombre_camiseta,
  count(*) filter (where specific_position_key_snapshot is not null) as con_posicion_especifica
from public.planned_session_player_roster;

select session.id,session.session_date,session.planning_state,season.status as season_status,
  exists(select 1 from public.planned_session_realizations realization
    where realization.session_id=session.id) as realizada,
  count(roster.player_id) filter (where roster.is_active_for_session) as activos_sesion,
  count(roster.player_id) filter (where not roster.is_active_for_session) as historicos_inactivos
from public.planned_training_sessions session
join public.club_team_seasons cts on cts.id=session.club_team_season_id
join public.club_seasons season on season.id=cts.season_id and season.club_id=cts.club_id
left join public.planned_session_player_roster roster on roster.session_id=session.id
group by session.id,session.session_date,session.planning_state,season.status
order by session.session_date desc,session.id
limit 100;

select count(*) as autorizaciones_transitorias_pendientes
from public.planned_session_roster_sync_authorizations_v1;
