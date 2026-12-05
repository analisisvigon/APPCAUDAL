-- SOLO LECTURA. Verificacion posterior de la reparacion puntual.
-- Resultado esperado de la intervencion ya aplicada:
-- objetivo 128d28f7-abf7-4782-8a24-7e3275746dc7, fuente
-- 46a2c376-dbb1-4a3c-ad23-4a2a8a136645. La fuente conserva 25 filas,
-- pero la comparacion y la reparacion solo consideran las 24 filas activas.

with target as (
  select id from public.planned_training_sessions
  where club_team_season_id='961970c8-0fcf-4c45-94d6-787647619c61'::uuid
    and session_date='2026-11-26'::date and session_number=1
), source as (
  select id from public.planned_training_sessions
  where club_team_season_id='961970c8-0fcf-4c45-94d6-787647619c61'::uuid
    and session_date='2026-11-29'::date and session_number=2
), joined as (
  select t.player_id, t.specific_position_key_snapshot target_specific,
         s.specific_position_key_snapshot source_specific,
         t.position_key_snapshot target_natural,
         s.position_key_snapshot source_natural
  from public.planned_session_player_roster t
  join public.planned_session_player_roster s using (player_id)
  where t.session_id=(select id from target) and s.session_id=(select id from source)
    and coalesce(t.is_active_for_session,false)
)
select count(*) as matches,
       count(*) filter (where target_specific is not null) as target_specific_present,
       count(*) filter (where target_specific = source_specific) as specific_equal,
       count(*) filter (where target_natural is not distinct from source_natural) as natural_equal,
       count(distinct player_id) as unique_players,
       (count(*)=24 and count(distinct player_id)=24
        and count(*) filter (where target_specific is not null)=24
        and count(*) filter (where target_specific = source_specific)=24
        and count(*) filter (where target_natural is not distinct from source_natural)=24) as repair_ok
from joined;

with source as (
  select id from public.planned_training_sessions
  where club_team_season_id='961970c8-0fcf-4c45-94d6-787647619c61'::uuid
    and session_date='2026-11-29'::date and session_number=2
)
select count(*) as source_rows,
       count(*) filter (where coalesce(r.is_active_for_session,false)) as source_active_rows,
       count(*) filter (where not coalesce(r.is_active_for_session,false)) as source_inactive_rows,
       bool_and(r.player_id <> '44b34c0f-fd6c-4281-ba07-759ce64e2280'::uuid
                or not coalesce(r.is_active_for_session,false)) as hashem_excluded
from public.planned_session_player_roster r
where r.session_id=(select id from source);

with target as (
  select id from public.planned_training_sessions
  where club_team_season_id='961970c8-0fcf-4c45-94d6-787647619c61'::uuid
    and session_date='2026-11-26'::date and session_number=1
), groups as (
  select case
    when r.specific_position_key_snapshot in ('goalkeeper','sweeper_keeper') then 'Porteros'
    when r.specific_position_key_snapshot in ('centre_back','right_centre_back','left_centre_back','libero') then 'Centrales'
    when r.specific_position_key_snapshot in ('right_back','left_back','right_wing_back','left_wing_back') then 'Laterales'
    when r.specific_position_key_snapshot in ('holding_midfield','defensive_midfield','central_midfield','right_central_midfield','left_central_midfield','attacking_midfield','right_midfield','left_midfield') then 'Mediocentros'
    when r.specific_position_key_snapshot in ('right_winger','left_winger') then 'Extremos'
    when r.specific_position_key_snapshot in ('second_striker','centre_forward','mobile_forward','target_forward') then 'Delanteros'
    else 'Sin posicion'
  end as grupo
  from public.planned_session_player_roster r
  where r.session_id=(select id from target)
)
select grupo, count(*) from groups group by grupo order by grupo;

with target as (
  select id from public.planned_training_sessions
  where club_team_season_id='961970c8-0fcf-4c45-94d6-787647619c61'::uuid
    and session_date='2026-11-26'::date and session_number=1
), groups as (
  select case
    when r.specific_position_key_snapshot in ('goalkeeper','sweeper_keeper') then 'Porteros'
    when r.specific_position_key_snapshot in ('centre_back','right_centre_back','left_centre_back','libero') then 'Centrales'
    when r.specific_position_key_snapshot in ('right_back','left_back','right_wing_back','left_wing_back') then 'Laterales'
    when r.specific_position_key_snapshot in ('holding_midfield','defensive_midfield','central_midfield','right_central_midfield','left_central_midfield','attacking_midfield','right_midfield','left_midfield') then 'Mediocentros'
    when r.specific_position_key_snapshot in ('right_winger','left_winger') then 'Extremos'
    when r.specific_position_key_snapshot in ('second_striker','centre_forward','mobile_forward','target_forward') then 'Delanteros'
    else 'Sin posicion'
  end as grupo
  from public.planned_session_player_roster r
  where r.session_id=(select id from target)
), counts as (
  select grupo, count(*) as n from groups group by grupo
)
select (coalesce((select n from counts where grupo='Porteros'),0)=2
    and coalesce((select n from counts where grupo='Centrales'),0)=4
    and coalesce((select n from counts where grupo='Laterales'),0)=4
    and coalesce((select n from counts where grupo='Mediocentros'),0)=6
    and coalesce((select n from counts where grupo='Extremos'),0)=4
    and coalesce((select n from counts where grupo='Delanteros'),0)=4
    and coalesce((select n from counts where grupo='Sin posicion'),0)=0) as expected_grouping_ok;

select tgname, tgenabled, md5(pg_get_functiondef(tgfoid)) as guard_definition_hash
from pg_trigger
where tgrelid='public.planned_session_player_roster'::regclass
  and tgname='planned_session_player_roster_guard' and not tgisinternal;
