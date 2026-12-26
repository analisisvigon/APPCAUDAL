-- Read-only. Capture RPC bodies/ACL and actual columns before installation.
select p.oid::regprocedure as signature,pg_get_userbyid(p.proowner) as owner,p.prosecdef,p.proconfig,p.proargnames,p.pronargdefaults,
  md5(replace(p.prosrc,E'\r\n',E'\n')) as source_md5,p.proacl,pg_get_functiondef(p.oid) as installed_ddl
from pg_proc p where p.oid in (
  to_regprocedure('public.mutate_match_substitution_atomic(text,uuid,uuid,jsonb,integer)'),
  to_regprocedure('public.mutate_match_substitution_atomic_internal_2a(text,uuid,uuid,jsonb,integer)'),
  to_regprocedure('public.get_match_substitution_events(uuid)'),to_regprocedure('public.can_write_match(uuid)'),
  to_regprocedure('public.lock_availability_cts_2a4(uuid)'),to_regprocedure('public.has_authorized_staff_scope()'));
select table_name,column_name,data_type,is_nullable from information_schema.columns where table_schema='public' and (
  (table_name='partido_estadisticas_jugador' and column_name in ('id','partido_id','jugador_id','player_name','role','yellow','yellow_count','red','injured','minutes','replacement_name','incident_minutes','incident_minutes_before_dismissal'))
  or (table_name='partido_eventos_gol' and column_name in ('partido_id','minute','scorer_id','assistant_id'))
  or (table_name='partido_eventos_sustitucion' and column_name in ('partido_id','minute','event_order','outgoing_jugador_id','incoming_jugador_id'))
  or (table_name='partido_alineacion_slots' and column_name in ('partido_id','scope','slot','jugador_id','player_name'))
  or (table_name='partido_convocados' and column_name in ('partido_id','jugador_id'))
  or (table_name='partidos' and column_name in ('id','date','time','status','club_team_season_id','duration','match_duration','official_duration','minutes','incident_projection_duration'))
) order by table_name,column_name;
select count(*) as duplicate_player_identity_groups from (select partido_id,jugador_id from public.partido_estadisticas_jugador where jugador_id is not null group by partido_id,jugador_id having count(*)>1) duplicates;
select count(*) filter(where coalesce(yellow_count,0)>2) as nonstandard_card_counts,
       count(*) filter(where coalesce(yellow_count,0)>=2 and red) as ambiguous_legacy_dismissals,
       count(*) filter(where jugador_id is null and (yellow or coalesce(yellow_count,0)>0 or red or injured)) as incidents_without_identity
from public.partido_estadisticas_jugador;
select c.relname,c.relrowsecurity,p.polname,p.polcmd,pg_get_expr(p.polqual,p.polrelid) as using_expression,pg_get_expr(p.polwithcheck,p.polrelid) as check_expression
from pg_class c join pg_namespace n on n.oid=c.relnamespace left join pg_policy p on p.polrelid=c.oid
where n.nspname='public' and c.relname in ('partidos','partido_estadisticas_jugador','partido_eventos_sustitucion') order by c.relname,p.polname;
