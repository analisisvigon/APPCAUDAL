-- Read-only verification after migration, before deploying the frontend.
select column_name,data_type,is_nullable from information_schema.columns
where table_schema='public' and table_name='partido_estadisticas_jugador' and column_name='incident_minutes';
select has_function_privilege('authenticated','public.mutate_match_incident_atomic(uuid,uuid,jsonb,jsonb,integer)','EXECUTE') as staff_rpc_available,
       has_function_privilege('anon','public.mutate_match_incident_atomic(uuid,uuid,jsonb,jsonb,integer)','EXECUTE') as anon_rpc_available,
       has_function_privilege('authenticated','public.sync_match_dismissals_v1(uuid,integer,uuid)','EXECUTE') as internal_helper_exposed;
select count(*) filter(where incident_minutes is not null) as hydrated_rows,
       count(*) filter(where incident_minutes is null and (yellow or red or injured)) as legacy_rows_preserved
from public.partido_estadisticas_jugador;
select pg_get_functiondef('public.mutate_match_substitution_atomic(text,uuid,uuid,jsonb,integer)'::regprocedure);
