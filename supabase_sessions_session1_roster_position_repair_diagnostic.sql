-- SOLO LECTURA. Diagnostico previo de la reparacion puntual de posiciones.
-- No modifica sesiones, roster, posiciones ni triggers.
-- Intervencion aplicada: objetivo 128d28f7-abf7-4782-8a24-7e3275746dc7;
-- fuente 46a2c376-dbb1-4a3c-ad23-4a2a8a136645. La fuente tiene 25 filas:
-- 24 activas y HASHEM (44b34c0f-fd6c-4281-ba07-759ce64e2280) inactivo.

with sessions as (
  select s.id, s.club_team_season_id, s.session_date, s.session_number,
         s.revision, s.planning_state,
         exists (select 1 from public.planned_session_realizations r
                 where r.session_id = s.id) as realizada
  from public.planned_training_sessions s
  where s.club_team_season_id = '961970c8-0fcf-4c45-94d6-787647619c61'::uuid
    and (s.session_date, s.session_number) in
      (('2026-11-26'::date, 1), ('2026-11-29'::date, 2))
)
select * from sessions order by session_date;

with target as (
  select id from public.planned_training_sessions
  where club_team_season_id = '961970c8-0fcf-4c45-94d6-787647619c61'::uuid
    and session_date = '2026-11-26'::date and session_number = 1
), source as (
  select id from public.planned_training_sessions
  where club_team_season_id = '961970c8-0fcf-4c45-94d6-787647619c61'::uuid
    and session_date = '2026-11-29'::date and session_number = 2
), target_roster as (
  select r.* from public.planned_session_player_roster r
  where r.session_id = (select id from target)
), source_roster as (
  select r.* from public.planned_session_player_roster r
  where r.session_id = (select id from source)
), comparison as (
  select t.player_id,
         t.position_key_snapshot as target_natural,
         s.position_key_snapshot as source_natural,
         t.specific_position_key_snapshot as target_specific,
         s.specific_position_key_snapshot as source_specific,
         t.player_name_snapshot,
         t.player_shirt_name_snapshot,
         t.is_active_for_session
  from target_roster t join source_roster s using (player_id)
  where t.is_active_for_session
)
select *,
  case
    when target_specific is null and source_specific is not null then 'REPARABLE_DESDE_SESION_2'
    when target_specific is not null then 'YA_INFORMADA'
    else 'SIN_FUENTE_ESPECIFICA'
  end as diagnostico
from comparison
order by player_name_snapshot, player_id;

with target as (
  select id from public.planned_training_sessions
  where club_team_season_id = '961970c8-0fcf-4c45-94d6-787647619c61'::uuid
    and session_date = '2026-11-26'::date and session_number = 1
), source as (
  select id from public.planned_training_sessions
  where club_team_season_id = '961970c8-0fcf-4c45-94d6-787647619c61'::uuid
    and session_date = '2026-11-29'::date and session_number = 2
)
select
  (select count(*) from public.planned_session_player_roster where session_id=(select id from target)) as target_rows,
  (select count(distinct player_id) from public.planned_session_player_roster where session_id=(select id from target)) as target_unique_players,
  (select count(*) from public.planned_session_player_roster where session_id=(select id from source)) as source_rows,
  (select count(distinct player_id) from public.planned_session_player_roster where session_id=(select id from source)) as source_unique_players,
  (select count(*) from public.planned_session_player_roster where session_id=(select id from source) and coalesce(is_active_for_session,false)) as source_active_players,
  (select count(*) from public.planned_session_player_roster where session_id=(select id from source) and not coalesce(is_active_for_session,false)) as source_inactive_players,
  (select count(*) from public.planned_session_player_roster t join public.planned_session_player_roster s using (player_id)
    where t.session_id=(select id from target) and s.session_id=(select id from source)) as exact_player_matches,
  (select count(*) from public.planned_session_player_roster t join public.planned_session_player_roster s using (player_id)
    where t.session_id=(select id from target) and s.session_id=(select id from source)
      and t.position_key_snapshot is not distinct from s.position_key_snapshot) as natural_positions_equal,
  (select count(*) from public.planned_session_player_roster where session_id=(select id from target) and specific_position_key_snapshot is null) as target_specific_null,
  (select count(*) from public.planned_session_player_roster where session_id=(select id from source) and specific_position_key_snapshot is not null) as source_specific_present,
  (select count(*) from public.planned_session_player_roster where session_id=(select id from source) and coalesce(is_active_for_session,false) and specific_position_key_snapshot is not null) as source_active_specific_present;

select tgname, tgenabled, pg_get_triggerdef(oid) as trigger_definition,
       pg_get_functiondef(tgfoid) as guard_definition
from pg_trigger
where tgrelid='public.planned_session_player_roster'::regclass
  and tgname='planned_session_player_roster_guard' and not tgisinternal;
