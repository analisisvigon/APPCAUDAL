-- Read-only. Run before applying supabase_match_incidents_v1.sql.
select to_regprocedure('public.can_write_match(uuid)') as match_permission,
       to_regprocedure('public.lock_availability_cts_2a4(uuid)') as season_lock,
       to_regprocedure('public.mutate_match_substitution_atomic_internal_2a(text,uuid,uuid,jsonb,integer)') as substitution_implementation,
       to_regprocedure('public.mutate_match_substitution_atomic(text,uuid,uuid,jsonb,integer)') as substitution_wrapper;
select table_name,column_name,data_type from information_schema.columns
where table_schema='public' and (
  (table_name='partido_estadisticas_jugador' and column_name in ('partido_id','jugador_id','yellow','yellow_count','red','injured','minutes','replacement_name','incident_minutes'))
  or (table_name='partido_eventos_gol' and column_name in ('partido_id','minute','scorer_id','assistant_id'))
  or (table_name='partidos' and column_name in ('id','date','time','status','club_team_season_id'))
) order by table_name,column_name;
select count(*) as duplicate_player_identity_groups from (
  select partido_id,jugador_id from public.partido_estadisticas_jugador
  where jugador_id is not null group by partido_id,jugador_id having count(*)>1
) duplicates;
select count(*) filter(where coalesce(yellow_count,0)>2) as nonstandard_card_counts,
       count(*) filter(where coalesce(yellow_count,0)>=2 and red) as ambiguous_legacy_dismissals,
       count(*) filter(where jugador_id is null and (yellow or red or injured)) as incidents_without_identity
from public.partido_estadisticas_jugador;
