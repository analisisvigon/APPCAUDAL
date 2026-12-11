-- Cierre 2A · catálogo previo. Solo lectura, sin filas privadas ni JWT.
begin read only;
set local search_path = pg_catalog;

-- Guardar esta salida literal para incorporar la definición exacta al repo.
select p.oid::regprocedure as firma, pg_get_functiondef(p.oid) as ddl_instalado,
  md5(pg_get_functiondef(p.oid)) as huella_ddl,
  pg_get_userbyid(p.proowner) as propietario, p.proconfig as configuracion, p.proacl as acl
from pg_proc p where p.oid = to_regprocedure('public.has_authorized_staff_scope()');

select count(*) as clubes, count(*) = 1 as catalogos_legacy_compatibles from public.clubs;

select name as firma,
  coalesce(has_function_privilege('authenticated', to_regprocedure('public.' || name), 'execute'), false) as ejecutable,
  p.prosecdef as ejecuta_como_propietario, p.proconfig as configuracion
from unnest(array['current_membership()', 'is_player()', 'current_jugador_id()',
  'can_read_club_team_season(uuid)', 'can_write_club_team_season(uuid)', 'can_read_match(uuid)', 'can_write_match(uuid)',
  'can_read_match_snapshot_v1(uuid)', 'can_write_match_snapshot_v1(uuid)', 'legacy_jugador_in_cts_v1(uuid,uuid)',
  'legacy_jugador_in_match_cts_v1(uuid,uuid)', 'legacy_jugador_in_snapshot_cts_v1(uuid,uuid)',
  'can_read_legacy_jugador_v1(uuid,uuid,uuid)', 'can_write_legacy_jugador_v1(uuid,uuid,uuid)',
  'create_own_player_atomic_v2(uuid,uuid,jsonb,jsonb,jsonb,jsonb)',
  'save_cts_daily_training_load_4b(uuid,date,text,integer,numeric,numeric,integer,integer,integer,numeric,numeric,text,uuid)'
]) deps(name)
left join pg_proc p on p.oid = to_regprocedure('public.' || name)
order by name;

select t.tgrelid::regclass as tabla, t.tgname, t.tgenabled,
  pg_get_triggerdef(t.oid) as trigger_4d, md5(p.prosrc) as huella_implementacion
from pg_trigger t join pg_proc p on p.oid = t.tgfoid
where t.tgfoid = to_regprocedure('public.attribute_collective_recovery_cts_4d()')
order by tabla, t.tgname;

-- Una restauración con webhooks o tareas activas no es apta para ensayar.
select e.evtname, e.evtevent, e.evtenabled, e.evtfoid::regprocedure as funcion
from pg_event_trigger e order by e.evtname;
select t.tgrelid::regclass as tabla, t.tgname, t.tgenabled, t.tgfoid::regprocedure as funcion
from pg_trigger t
where not t.tgisinternal and t.tgrelid in (
  'public.wellness_entries'::regclass, 'public.rpe_entries'::regclass,
  'public.club_team_season_permissions'::regclass, 'public.partidos'::regclass,
  'public.training_library'::regclass, 'public.players_database'::regclass,
  'public.player_team_memberships'::regclass, 'public.club_team_season_players'::regclass,
  'public.microcycle_physical_session_links'::regclass)
order by tabla,t.tgname;

select c.oid::regclass as relacion, c.relrowsecurity as rls, c.reloptions as opciones,
  has_table_privilege('anon', c.oid, 'select,insert,update,delete') as anon_tabla,
  has_any_column_privilege('anon', c.oid, 'select,insert,update') as anon_columnas,
  has_table_privilege('service_role', c.oid, 'select') as servicio_lee,
  has_table_privilege('service_role', c.oid, 'insert,update') as servicio_escribe,
  (select array_agg(a.attname order by a.attname) from pg_attribute a
    where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
      and a.attname in ('club_id','club_team_season_id','partido_id','snapshot_id','session_id','jugador_id','player_id')) as columnas_ambito
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and (c.relkind in ('v','m') or c.relname in (
  'jugadores','players_database','wellness_entries','rpe_entries','rpe_sync_pending',
  'training_sessions','training_session_load_metrics','microcycle_physical_session_links',
  'training_library','equipos_rivales','competitions','physio_treatments','partidos',
  'partido_eventos_sustitucion','suspension_cycle_context_2a4','jugador_suspension_consumptions'))
order by c.relname;

select k.conrelid::regclass as hija, k.confrelid::regclass as padre, pg_get_constraintdef(k.oid) as fk,
  has_table_privilege('authenticated', k.conrelid, 'select,insert,update,delete')
    or has_any_column_privilege('authenticated', k.conrelid, 'select,insert,update') as accesible_cliente
from pg_constraint k
where k.contype = 'f' and k.confrelid in (
  'public.partidos'::regclass, 'public.partido_snapshots_tacticos'::regclass,
  'public.jugadores'::regclass, 'public.training_sessions'::regclass)
order by padre, hija, k.conname;

select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where (schemaname = 'public' and (tablename in (
  'jugadores','players_database','wellness_entries','rpe_entries','rpe_sync_pending',
  'training_sessions','training_session_load_metrics','microcycle_physical_session_links',
  'training_library','equipos_rivales','competitions','physio_treatments','partidos','training_tasks')
  or tablename like 'partido%' or tablename like 'match_%'))
  or (schemaname = 'storage' and tablename = 'objects')
order by schemaname, tablename, policyname;

-- Inventario de RPC efectivamente ejecutables. Las marcas son pistas para
-- inspección, no una prueba de seguridad ni un análisis de dependencias transitivas.
select p.oid::regprocedure as firma, pg_get_userbyid(p.proowner) as propietario,
  p.proconfig as configuracion, md5(p.prosrc) as huella_cuerpo,
  has_function_privilege('anon',p.oid,'execute') as anon_execute,
  has_function_privilege('authenticated',p.oid,'execute') as authenticated_execute,
  p.prosrc ~ '\m(is_app_staff|current_membership)\M' as comprueba_rol,
  p.prosrc ~ '\m(can_read_match|can_write_match|can_read_club_team_season|can_write_club_team_season|has_authorized_staff_scope)\M' as invoca_ambito
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prokind = 'f' and p.prosecdef
  and (has_function_privilege('authenticated',p.oid,'execute') or has_function_privilege('anon',p.oid,'execute'))
order by anon_execute desc, firma;

select t.tgrelid::regclass as relacion, t.tgname, t.tgenabled,
  pg_get_triggerdef(t.oid) as definicion, md5(p.prosrc) as huella_cuerpo
from pg_trigger t join pg_proc p on p.oid = t.tgfoid
where not t.tgisinternal and t.tgrelid in (
  'public.jugadores'::regclass, 'public.partidos'::regclass, 'public.physio_treatments'::regclass,
  'public.training_sessions'::regclass, 'public.training_session_load_metrics'::regclass,
  'public.legacy_jugador_cts_links_v1'::regclass)
order by relacion, t.tgname;

select id as bucket, public as lectura_publica from storage.buckets order by id;
select
  (select count(*) from public.wellness_entries w where to_jsonb(w)->>'club_team_season_id' is null) as wellness_sin_cts,
  (select count(*) from public.rpe_entries r where to_jsonb(r)->>'club_team_season_id' is null) as rpe_sin_cts,
  (select count(*) from public.rpe_entries r where to_jsonb(r)->>'club_team_season_id' is not null
    and r.session_id is null) as rpe_con_cts_sin_sesion,
  (select count(*) from public.rpe_entries r where to_jsonb(r)->>'club_team_season_id' is not null
    and r.session_id is not null and not exists (
      select 1 from public.microcycle_physical_session_links l
      join public.training_sessions s on s.id = l.training_session_id
      where s.id = r.session_id and l.club_team_season_id::text = to_jsonb(r)->>'club_team_season_id'
        and s.session_date = r.entry_date)) as rpe_con_sesion_incoherente,
  (select count(*) from public.training_sessions s where not exists (
    select 1 from public.microcycle_physical_session_links l where l.training_session_id = s.id
  )) as sesiones_fisicas_sin_vinculo,
  (select count(*) from public.training_session_load_metrics where scope = 'player') as metricas_individuales,
  (select count(*) from public.partidos where club_team_season_id is null) as partidos_sin_cts;

rollback;
