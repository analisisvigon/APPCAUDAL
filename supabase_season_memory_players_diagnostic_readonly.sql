-- NEXO CLUB · Memoria de temporada · diagnóstico de jugadores
-- SOLO LECTURA. No modifica datos, permisos ni asociaciones.
-- Ejecutar en Supabase SQL Editor y compartir todos los resultados.
-- Sustituir únicamente los tres UUID del bloque target si se diagnostica otro CTS.

with target as (
  select
    '961970c8-0fcf-4c45-94d6-787647619c61'::uuid as cts_id,
    'ca0da100-0000-4000-8000-000000000001'::uuid as expected_club_id,
    '85a16f33-9fe5-44d4-b85d-37d73651ebf6'::uuid as expected_team_id
)
select cts.id as cts_id, cts.club_id, cts.team_id, cts.season_id,
  team.code as team_code, legacy_team.name as team_name,
  season.label as season_label, season.starts_on, season.ends_on, season.status,
  cts.club_id = target.expected_club_id as club_matches,
  cts.team_id = target.expected_team_id as team_matches
from target
join public.club_team_seasons cts on cts.id = target.cts_id
join public.club_teams team on team.id = cts.team_id and team.club_id = cts.club_id
join public.equipos_rivales legacy_team on legacy_team.id = team.id
join public.club_seasons season on season.id = cts.season_id and season.club_id = cts.club_id;

-- Resumen: la plantilla activa usa non-voided + has_departed=false + left_on NULL.
-- La implementación anterior de Jugadores incluía todos los non-voided, de ahí
-- que esta comparación permita localizar la diferencia sin ocultarla.
with target as (select '961970c8-0fcf-4c45-94d6-787647619c61'::uuid as cts_id)
select
  count(*) filter (where roster.voided_at is null) as non_voided_rows,
  count(distinct roster.player_id) filter (where roster.voided_at is null) as non_voided_players,
  count(*) filter (where roster.voided_at is null and not roster.has_departed and roster.left_on is null) as active_rows,
  count(distinct roster.player_id) filter (where roster.voided_at is null and not roster.has_departed and roster.left_on is null) as active_players,
  count(*) filter (where roster.voided_at is null and (roster.has_departed or roster.left_on is not null)) as departure_rows,
  count(distinct roster.player_id) filter (where roster.voided_at is null and (roster.has_departed or roster.left_on is not null)) as departure_players,
  count(*) filter (where roster.voided_at is not null) as voided_rows
from target
left join public.club_team_season_players roster on roster.club_team_season_id = target.cts_id;

-- Inventario fila a fila. 'memory_previous_inclusion' reproduce exactamente
-- el criterio que generaba los 51 dossiers; 'eligible_departure' identifica
-- las únicas bajas que podrían añadirse tras revisión.
with target as (select '961970c8-0fcf-4c45-94d6-787647619c61'::uuid as cts_id)
select roster.id as cts_player_id, roster.club_team_season_id, roster.player_id,
  profile.name, profile.shirt_name, roster.has_departed, roster.joined_on, roster.left_on,
  roster.voided_at,
  case when roster.voided_at is null and not roster.has_departed and roster.left_on is null then true else false end as appears_in_active_roster,
  case when roster.voided_at is null then true else false end as memory_previous_inclusion,
  case when roster.voided_at is null and (roster.has_departed or roster.left_on is not null) then true else false end as eligible_departure,
  case when roster.voided_at is not null then 'voided'
       when not roster.has_departed and roster.left_on is null then 'active'
       when roster.has_departed or roster.left_on is not null then 'departure'
       else 'review' end as inclusion_reason
from target
join public.club_team_season_players roster on roster.club_team_season_id = target.cts_id
left join public.players_database profile on profile.id = roster.player_id
order by appears_in_active_roster desc, roster.joined_on nulls first, profile.name nulls last, roster.player_id;

-- Pertenencias históricas del equipo para los jugadores acreditados por el CTS.
-- Se muestra la intersección temporal con la temporada, pero una etapa no crea
-- pertenencia CTS por sí sola.
with target as (
  select cts.id as cts_id, cts.team_id, season.starts_on, season.ends_on
  from public.club_team_seasons cts
  join public.club_seasons season on season.id = cts.season_id
  where cts.id = '961970c8-0fcf-4c45-94d6-787647619c61'::uuid
), accredited as (
  select distinct roster.player_id
  from public.club_team_season_players roster
  join target on target.cts_id = roster.club_team_season_id
  where roster.voided_at is null
)
select stage.id as stage_id, stage.player_id, profile.name,
  stage.team_id, stage.start_date, stage.end_date,
  (stage.start_date is null or stage.start_date <= target.ends_on)
    and (stage.end_date is null or stage.end_date >= target.starts_on) as overlaps_season,
  target.team_id = stage.team_id as same_team
from accredited
join target on true
join public.player_team_memberships stage on stage.player_id = accredited.player_id
left join public.players_database profile on profile.id = stage.player_id
order by profile.name nulls last, stage.start_date nulls first, stage.id;

-- Detecta fichas legacy y sus etapas para explicar cualquier asociación
-- histórica ambigua; no se usan para ampliar el conjunto de Jugadores.
with target as (select '961970c8-0fcf-4c45-94d6-787647619c61'::uuid as cts_id)
select roster.player_id, profile.name, ficha.id as legacy_player_id,
  ficha.number, ficha.active_in_squad, ficha.global_player_id,
  ficha.membership_id, stage.team_id as stage_team_id,
  stage.start_date, stage.end_date,
  binding.club_team_season_player_id
from target
join public.club_team_season_players roster on roster.club_team_season_id = target.cts_id
left join public.players_database profile on profile.id = roster.player_id
left join public.jugadores ficha on ficha.global_player_id = roster.player_id
left join public.player_team_memberships stage on stage.id = ficha.membership_id
left join public.legacy_jugador_cts_links_v1 binding
  on binding.jugador_id = ficha.id and binding.club_team_season_player_id = roster.id
order by profile.name nulls last, ficha.id;

-- Comprobación de posibles duplicados: varias filas CTS para una misma
-- identidad, distinguiendo anuladas y filas activas/departed.
with target as (select '961970c8-0fcf-4c45-94d6-787647619c61'::uuid as cts_id)
select roster.player_id, profile.name,
  count(*) filter (where roster.voided_at is null) as non_voided_memberships,
  count(*) filter (where roster.voided_at is not null) as voided_memberships,
  min(roster.joined_on) as first_joined_on, max(roster.left_on) as last_left_on
from target
join public.club_team_season_players roster on roster.club_team_season_id = target.cts_id
left join public.players_database profile on profile.id = roster.player_id
group by roster.player_id, profile.name
having count(*) > 1
order by profile.name nulls last, roster.player_id;
