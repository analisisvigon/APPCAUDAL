-- Read-only after migration. Compare source_md5 of captured base to preflight.
select table_name,column_name,data_type,is_nullable from information_schema.columns where table_schema='public' and column_name in ('incident_minutes','incident_minutes_before_dismissal','incident_projection_duration');
select p.oid::regprocedure as signature,pg_get_userbyid(p.proowner) as owner,p.proargnames,p.pronargdefaults,p.proacl,
  md5(replace(p.prosrc,E'\r\n',E'\n')) as source_md5,
  has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,
  has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute
from pg_proc p where p.oid in (to_regprocedure('public.mutate_match_incident_atomic(uuid,uuid,jsonb,jsonb,integer)'),
  to_regprocedure('public.mutate_match_substitution_incidents_base_v1(text,uuid,uuid,jsonb,integer)'),
  to_regprocedure('public.mutate_match_substitution_atomic(text,uuid,uuid,jsonb,integer)'),to_regprocedure('public.get_match_substitution_events(uuid)'),
  to_regprocedure('public.sync_match_dismissal_v1(uuid,uuid,integer,boolean)'),to_regprocedure('public.match_incident_duration_v1(uuid)'));
select count(*) filter(where incident_minutes is not null) as hydrated_rows,
       count(*) filter(where incident_minutes is null and (yellow or coalesce(yellow_count,0)>0 or red or injured)) as legacy_rows_preserved,
       count(*) filter(where incident_minutes_before_dismissal is not null) as active_minute_baselines,
       count(*) filter(where incident_minutes_before_dismissal is not null and incident_minutes->>'yellow2' is null and incident_minutes->>'red' is null) as orphan_baselines
from public.partido_estadisticas_jugador;
select count(*) as dated_incidents_without_duration from public.partido_estadisticas_jugador s join public.partidos p on p.id=s.partido_id
where p.incident_projection_duration is null and exists(select 1 from jsonb_each(coalesce(s.incident_minutes,'{}'::jsonb)) e where jsonb_typeof(e.value)='string');
select tgrelid::regclass,tgname,tgenabled from pg_trigger where tgname in ('guard_match_incident_projection_v1','guard_match_incident_duration_v1','guard_goal_after_match_dismissal_v1');
