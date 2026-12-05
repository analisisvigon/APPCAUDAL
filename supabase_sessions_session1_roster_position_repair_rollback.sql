-- REVERSA SEGURA. SOLO EJECUTAR TRAS REVISAR LA SALIDA DE LA REPARACION.
-- Completar repair_map con las 24 parejas player_id/posicion guardadas.
-- Solo revierte filas cuyo valor actual coincide exactamente con esa salida.
-- La fuente original tenia 25 filas; HASHEM
-- (44b34c0f-fd6c-4281-ba07-759ce64e2280) queda fuera del mapa.

begin;
set local lock_timeout='5s';
set local statement_timeout='30s';

create temporary table repair_map(
  player_id uuid primary key,
  expected_position text not null
) on commit drop;

-- INSERT INTO repair_map VALUES
-- ('PLAYER_UUID_1'::uuid,'right_back'), ... completar exactamente 24 filas
;

do $check$
declare
  v_target uuid;
  v_count integer;
  v_trigger_enabled boolean;
begin
  select s.id into v_target
  from public.planned_training_sessions s
  where s.club_team_season_id='961970c8-0fcf-4c45-94d6-787647619c61'::uuid
    and s.session_date='2026-11-26'::date and s.session_number=1
  for update;
  select count(*) into v_count from repair_map;
  select exists (
    select 1 from pg_trigger t
    where t.tgrelid='public.planned_session_player_roster'::regclass
      and t.tgname='planned_session_player_roster_guard'
      and not t.tgisinternal and t.tgenabled='O')
    into v_trigger_enabled;
  if v_target is null or v_target <> '128d28f7-abf7-4782-8a24-7e3275746dc7'::uuid
     or v_count<>24 or not v_trigger_enabled then
    raise exception 'Reversion abortada: se requieren 24 filas y la guardia debe estar activa.';
  end if;
  if exists (select 1 from repair_map
             where player_id='44b34c0f-fd6c-4281-ba07-759ce64e2280'::uuid) then
    raise exception 'Reversion abortada: HASHEM no pertenece al conjunto reparado.';
  end if;
  if exists (
    select 1 from repair_map m
    left join public.planned_session_player_roster r
      on r.session_id=v_target and r.player_id=m.player_id
    where r.player_id is null
      or r.specific_position_key_snapshot is distinct from m.expected_position) then
    raise exception 'Reversion abortada: el roster ya no coincide con la salida de reparacion.';
  end if;
  perform 1 from public.planned_session_player_roster r
    where r.session_id=v_target for update;
end
$check$;

alter table public.planned_session_player_roster
  disable trigger planned_session_player_roster_guard;

with target_session as (
  select s.id
  from public.planned_training_sessions s
  where s.club_team_season_id='961970c8-0fcf-4c45-94d6-787647619c61'::uuid
    and s.session_date='2026-11-26'::date and s.session_number=1
)
update public.planned_session_player_roster r
set specific_position_key_snapshot = null
from repair_map m, target_session t
where r.session_id=t.id and r.player_id=m.player_id
  and r.specific_position_key_snapshot=m.expected_position;

alter table public.planned_session_player_roster
  enable trigger planned_session_player_roster_guard;

do $verify$
declare
  v_target uuid;
  v_remaining integer;
  v_enabled boolean;
begin
  select s.id into v_target
  from public.planned_training_sessions s
  where s.club_team_season_id='961970c8-0fcf-4c45-94d6-787647619c61'::uuid
    and s.session_date='2026-11-26'::date and s.session_number=1;
  select count(*) into v_remaining
  from public.planned_session_player_roster r
  join repair_map m on m.player_id=r.player_id
  where r.session_id=v_target
    and r.specific_position_key_snapshot is distinct from null;
  select exists (
    select 1 from pg_trigger t
    where t.tgrelid='public.planned_session_player_roster'::regclass
      and t.tgname='planned_session_player_roster_guard'
      and not t.tgisinternal and t.tgenabled='O') into v_enabled;
  if v_remaining<>0 or not v_enabled then
    raise exception 'Reversion abortada: no se revirtieron exactamente las 24 posiciones o la guardia no esta activa.';
  end if;
end
$verify$;

commit;
