-- Read-only inspection of installed definitions and catalog before the migration.
begin transaction read only;
select p.oid::regprocedure as rpc,pg_get_functiondef(p.oid) as installed_definition,
  pg_get_userbyid(p.proowner) as owner,p.prosecdef,p.proconfig,p.proacl,p.provolatile,
  has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_allowed,
  has_function_privilege('anon',p.oid,'EXECUTE') as anon_allowed
from pg_proc p where p.oid in (to_regprocedure('public.save_match_squad_lineup_atomic(uuid,text,jsonb,jsonb)'),to_regprocedure('public.get_my_player_analysis_overview(text,text)'),to_regprocedure('public.get_my_player_analysis_summary()'));
select table_name,column_name,data_type,is_nullable from information_schema.columns where table_schema='public' and table_name in ('partidos','partido_estadisticas_jugador','partido_alineacion_slots','partido_convocados','partido_eventos_sustitucion','partido_eventos_gol','partido_snapshots_tacticos','partido_snapshot_tactico_slots','jugadores','legacy_jugador_cts_links_v1','club_team_season_players','club_team_seasons','club_seasons','player_team_memberships') order by table_name,ordinal_position;
-- Identity candidates only; never use names as the update key.
select s.id as stats_id,s.jugador_id,s.player_name,j.name,j.shirt_name,s.role,s.minutes,p.club_team_season_id
from public.partido_estadisticas_jugador s join public.partidos p on p.id=s.partido_id left join public.jugadores j on j.id=s.jugador_id
where s.partido_id='c8a3e8f2-6fa1-4066-b636-afffce1f523b' and exists(select 1 from (values ('KHALIFA'),('SUFYAN'),('ABDE'),('LUKAKU'),('MOEZ')) v(label) where v.label in (upper(btrim(s.player_name)),upper(btrim(j.name)),upper(btrim(j.shirt_name)))) order by s.player_name;
rollback;
