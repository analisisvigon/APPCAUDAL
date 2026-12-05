-- REPARACION ADMINISTRATIVA EXCEPCIONAL. NO EJECUTAR SIN REVISION.
-- Intervencion ya aplicada en produccion sobre la sesion 1 indicada abajo.
-- La fuente contenia 25 filas: 24 activas y HASHEM inactivo. Solo se usan
-- las 24 coincidencias activas por player_id.
-- No usa la Plantilla actual, no modifica la sesion 2 ni otras columnas.
-- Si una precondicion falla, la transaccion completa se revierte.

begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

create temporary table repair_guard_contract(
  guard_oid oid not null,
  guard_definition text not null
) on commit drop;

do $repair$
declare
  v_cts constant uuid := '961970c8-0fcf-4c45-94d6-787647619c61'::uuid;
  v_target uuid;
  v_source uuid;
  v_target_count integer;
  v_source_count integer;
  v_target_unique integer;
  v_source_unique integer;
  v_matches integer;
  v_natural_equal integer;
  v_target_null integer;
  v_source_specific integer;
  v_source_inactive integer;
  v_target_realized boolean;
  v_source_realized boolean;
  v_guard_oid oid;
begin
  select s.id into v_target
  from public.planned_training_sessions s
  where s.club_team_season_id = v_cts
    and s.session_date = '2026-11-26'::date and s.session_number = 1
  for update;
  if v_target is null or v_target <> '128d28f7-abf7-4782-8a24-7e3275746dc7'::uuid
     or (select count(*) from public.planned_training_sessions s
      where s.club_team_season_id=v_cts and s.session_date='2026-11-26'::date
        and s.session_number=1) <> 1 then
    raise exception 'Reparacion abortada: no existe exactamente una sesion 1 objetivo.';
  end if;

  select s.id into v_source
  from public.planned_training_sessions s
  where s.club_team_season_id = v_cts
    and s.session_date = '2026-11-29'::date and s.session_number = 2
  for update;
  if v_source is null or v_source <> '46a2c376-dbb1-4a3c-ad23-4a2a8a136645'::uuid
     or (select count(*) from public.planned_training_sessions s
      where s.club_team_season_id=v_cts and s.session_date='2026-11-29'::date
        and s.session_number=2) <> 1 or v_source=v_target then
    raise exception 'Reparacion abortada: no existe exactamente una sesion 2 fuente distinta.';
  end if;

  select exists (select 1 from public.planned_session_realizations r where r.session_id=v_target),
         exists (select 1 from public.planned_session_realizations r where r.session_id=v_source)
    into v_target_realized, v_source_realized;
  if not v_target_realized or not v_source_realized then
    raise exception 'Reparacion abortada: ambas sesiones deben estar realizadas.';
  end if;

  select count(*), count(distinct player_id),
         count(*) filter (where specific_position_key_snapshot is null)
    into v_target_count, v_target_unique, v_target_null
  from public.planned_session_player_roster where session_id=v_target;
  select count(*), count(distinct player_id),
         count(*) filter (where specific_position_key_snapshot is not null
                               and coalesce(is_active_for_session, false))
    into v_source_count, v_source_unique, v_source_specific
  from public.planned_session_player_roster where session_id=v_source;
  select count(*) filter (where not coalesce(is_active_for_session, false))
    into v_source_inactive
  from public.planned_session_player_roster where session_id=v_source;
  if v_target_count<>24 or v_target_unique<>24 or v_source_count<>25 or v_source_unique<>25
     or v_source_inactive<>1
     or v_target_null<>24 or v_source_specific<>24 then
    raise exception 'Reparacion abortada: el roster debe tener 24 filas objetivo y 25 filas fuente (24 activas y una inactiva).';
  end if;

  select count(*), count(*) filter (
      where target_roster.position_key_snapshot is not distinct from source_roster.position_key_snapshot)
    into v_matches, v_natural_equal
  from public.planned_session_player_roster target_roster
  join public.planned_session_player_roster source_roster using (player_id)
  where target_roster.session_id=v_target and source_roster.session_id=v_source
    and coalesce(target_roster.is_active_for_session, false);
  if v_matches<>24 or v_natural_equal<>24 then
    raise exception 'Reparacion abortada: las coincidencias por player_id o posiciones generales no son exactas.';
  end if;

  if not exists (select 1 from public.planned_session_player_roster r
                 where r.session_id=v_source
                   and r.player_id='44b34c0f-fd6c-4281-ba07-759ce64e2280'::uuid
                   and not coalesce(r.is_active_for_session, false)) then
    raise exception 'Reparacion abortada: la unica fila fuente inactiva no es HASHEM.';
  end if;

  if exists (
    select 1 from public.planned_session_player_roster source_roster
    where source_roster.session_id=v_source
      and coalesce(source_roster.is_active_for_session, false)
      and source_roster.specific_position_key_snapshot not in (
        'goalkeeper','sweeper_keeper','right_back','left_back','right_wing_back','left_wing_back',
        'centre_back','right_centre_back','left_centre_back','libero','holding_midfield',
        'defensive_midfield','central_midfield','right_central_midfield','left_central_midfield',
        'attacking_midfield','right_midfield','left_midfield','right_winger','left_winger',
        'second_striker','centre_forward','mobile_forward','target_forward')) then
    raise exception 'Reparacion abortada: la sesion fuente contiene una posicion especifica no admitida.';
  end if;

  select t.oid into v_guard_oid
  from pg_trigger t
  where t.tgrelid='public.planned_session_player_roster'::regclass
    and t.tgname='planned_session_player_roster_guard'
    and not t.tgisinternal and t.tgenabled='O';
  if v_guard_oid is null then
    raise exception 'Reparacion abortada: el trigger historico no esta activo antes de la operacion.';
  end if;

  insert into repair_guard_contract(guard_oid, guard_definition)
  select t.oid, pg_get_functiondef(t.tgfoid)
  from pg_trigger t
  where t.oid=v_guard_oid;

  perform 1 from public.planned_session_player_roster r
    where r.session_id in (v_target, v_source) for update;
  raise notice 'ORIGEN=sesion 2 (%) MOTIVO=restaurar posiciones especificas historicas ausentes en sesion 1 (%)', v_source, v_target;
end
$repair$;

-- Suspension temporal y especifica de la guardia historica; se reactiva antes del commit.
alter table public.planned_session_player_roster
  disable trigger planned_session_player_roster_guard;

with target_session as (
  select id from public.planned_training_sessions
  where club_team_season_id='961970c8-0fcf-4c45-94d6-787647619c61'::uuid
    and session_date='2026-11-26'::date and session_number=1
), source_session as (
  select id from public.planned_training_sessions
  where club_team_season_id='961970c8-0fcf-4c45-94d6-787647619c61'::uuid
    and session_date='2026-11-29'::date and session_number=2
)
update public.planned_session_player_roster target_roster
set specific_position_key_snapshot = source_roster.specific_position_key_snapshot
from public.planned_session_player_roster source_roster
where target_roster.session_id=(select id from target_session)
  and source_roster.session_id=(select id from source_session)
  and source_roster.player_id=target_roster.player_id
  and coalesce(target_roster.is_active_for_session, false)
  and target_roster.specific_position_key_snapshot is null;

alter table public.planned_session_player_roster
  enable trigger planned_session_player_roster_guard;

do $verify$
declare
  v_target uuid;
  v_updated integer;
  v_guard_enabled boolean;
  v_guard_oid oid;
begin
  select id into v_target from public.planned_training_sessions
  where club_team_season_id='961970c8-0fcf-4c45-94d6-787647619c61'::uuid
    and session_date='2026-11-26'::date and session_number=1;
  select count(*) into v_updated
  from public.planned_session_player_roster
  where session_id=v_target and specific_position_key_snapshot is not null;
  select (t.tgenabled='O'),t.tgfoid into v_guard_enabled,v_guard_oid
  from pg_trigger t
  where t.tgrelid='public.planned_session_player_roster'::regclass
    and t.tgname='planned_session_player_roster_guard' and not t.tgisinternal;
  if v_updated<>24 or not v_guard_enabled or v_guard_oid is null
     or not exists (select 1 from repair_guard_contract c
                    where c.guard_oid = (select t.oid from pg_trigger t
                      where t.tgrelid='public.planned_session_player_roster'::regclass
                        and t.tgname='planned_session_player_roster_guard'
                        and not t.tgisinternal)
                      and c.guard_definition = pg_get_functiondef(v_guard_oid)) then
    raise exception 'Reparacion abortada: verificacion final o reactivacion del trigger fallo.';
  end if;
  raise notice 'REPARACION OK: 24 posiciones especificas restauradas; trigger reactivado; origen sesion 2.';
end
$verify$;

commit;

-- Guardar esta salida como comprobante/auditoria de la operacion.
select target_roster.player_id,
       target_roster.specific_position_key_snapshot as repaired_position,
       'session-2 historical source'::text as repair_source,
       'restore missing session-1 specific position snapshot'::text as repair_reason
from public.planned_session_player_roster target_roster
join public.planned_training_sessions session on session.id=target_roster.session_id
where session.club_team_season_id='961970c8-0fcf-4c45-94d6-787647619c61'::uuid
  and session.session_date='2026-11-26'::date and session.session_number=1
order by target_roster.player_id;
