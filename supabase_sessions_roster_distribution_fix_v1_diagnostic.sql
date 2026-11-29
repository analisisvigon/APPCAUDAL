-- SOLO LECTURA. No modifica sesiones, roster ni distribuciones.
-- Ejecutar antes de instalar la corrección y compartir todos los resultados.

with target as (
  select session.id,session.club_team_season_id,session.session_date,
    session.session_number,session.revision,session.planning_state,
    exists(select 1 from public.planned_session_realizations realization
      where realization.session_id=session.id) as realizada
  from public.planned_training_sessions session
  where session.club_team_season_id='961970c8-0fcf-4c45-94d6-787647619c61'::uuid
    and session.session_date='2026-11-29'::date
    and session.session_number=2
)
select * from target;

with target as (
  select id from public.planned_training_sessions
  where club_team_season_id='961970c8-0fcf-4c45-94d6-787647619c61'::uuid
    and session_date='2026-11-29'::date and session_number=2
), roster as (
  select row.player_id,row.source_membership_id,row.player_name_snapshot,
    row.player_shirt_name_snapshot,row.position_key_snapshot,
    row.specific_position_key_snapshot,row.is_active_for_session
  from public.planned_session_player_roster row
  where row.session_id=(select id from target)
), layout as (
  select (entry.value->>'player_id')::uuid as player_id,
    entry.value->>'placement' as placement,entry.ordinality
  from public.planned_session_distributions distribution
  cross join lateral jsonb_array_elements(distribution.player_layout)
    with ordinality as entry(value,ordinality)
  where distribution.session_id=(select id from target)
)
select roster.*,layout.placement,layout.ordinality,
  case
    when roster.is_active_for_session and layout.player_id is null then 'ACTIVO_FALTA_LAYOUT'
    when not roster.is_active_for_session and layout.player_id is not null then 'INACTIVO_EN_LAYOUT'
    else 'COHERENTE'
  end as diagnostico
from roster left join layout using(player_id)
union all
select layout.player_id,null,null,null,null,null,null,layout.placement,layout.ordinality,
  'LAYOUT_SIN_ROSTER'
from layout left join roster using(player_id)
where roster.player_id is null
order by diagnostico,player_name_snapshot nulls last,player_id;

with target as (
  select id from public.planned_training_sessions
  where club_team_season_id='961970c8-0fcf-4c45-94d6-787647619c61'::uuid
    and session_date='2026-11-29'::date and session_number=2
), counts as (
  select
    count(*) as roster_total,
    count(*) filter(where is_active_for_session) as roster_activo,
    count(*) filter(where not is_active_for_session) as roster_inactivo
  from public.planned_session_player_roster
  where session_id=(select id from target)
), distribution as (
  select formation_key,jsonb_array_length(player_layout) as jugadores_layout,
    jsonb_array_length(space_zones) as zonas_layout
  from public.planned_session_distributions
  where session_id=(select id from target)
), slots as (
  select count(*) as ejercicios from public.planned_session_slots
  where session_id=(select id from target)
)
select counts.*,distribution.*,slots.*,
  distribution.jugadores_layout=counts.roster_activo as layout_coincide_con_activos,
  distribution.jugadores_layout=counts.roster_total as layout_coincide_con_total_historico,
  distribution.zonas_layout=slots.ejercicios as zonas_coinciden_con_ejercicios
from counts cross join distribution cross join slots;

select
  pg_get_functiondef('public.save_planned_session_distributions_05(uuid,integer,text,jsonb,jsonb)'::regprocedure)
    as definicion_save_distributions_05,
  md5((select prosrc from pg_proc
    where oid='public.save_planned_session_distributions_05(uuid,integer,text,jsonb,jsonb)'::regprocedure))
    as hash_cuerpo_save_distributions_05;

select
  pg_get_functiondef('public.save_planned_session_exercise_dimensions_v12(uuid,integer,text,jsonb,jsonb,jsonb)'::regprocedure)
    as definicion_wrapper_v12,
  pg_get_functiondef('public.sync_planned_session_roster_v1(uuid,integer)'::regprocedure)
    as definicion_sync_roster_v3;
