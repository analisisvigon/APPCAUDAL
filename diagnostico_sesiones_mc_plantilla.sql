-- Solo SELECT. Incluye los borradores y las sesiones retiradas que también
-- intervienen en la validación semanal del MC. No muestra nombres ni notas.
select s.id, s.session_date, s.session_number, s.mc_number, s.revision,
       s.planning_state, date_trunc('week', s.session_date::timestamp)::date as lunes,
       exists(select 1 from public.planned_session_realizations r where r.session_id=s.id) as realizada,
       (select count(*) from public.planned_session_player_roster p
         where p.session_id=s.id and p.is_active_for_session) as activos,
       (select count(*) from public.planned_session_player_roster p
         where p.session_id=s.id and not p.is_active_for_session) as inactivos,
       (select count(*) from public.planned_session_player_roster p
         where p.session_id=s.id and p.is_active_for_session and p.specific_position_key_snapshot is null)
         as activos_sin_demarcacion_especifica_en_roster,
       (select count(*) from public.planned_session_slots e where e.session_id=s.id) as ejercicios
from public.planned_training_sessions s
where s.club_team_season_id='961970c8-0fcf-4c45-94d6-787647619c61'
  and (s.mc_number=1 or s.session_date between date '2026-11-23' and date '2026-12-06')
order by s.session_date, s.id;
