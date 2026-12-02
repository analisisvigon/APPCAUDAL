-- Read-only verifier. Run after installing the review V1 migration.
select
  to_regprocedure('public.free_activity_classification_valid_v2(jsonb)') is not null as validator_instalado,
  to_regprocedure('public.classify_free_activity_v2(uuid,uuid,jsonb,jsonb)') is not null as rpc_v2_conservada,
  public.free_activity_classification_valid_v2('{}'::jsonb) as legacy_vacio_compatible,
  public.free_activity_classification_valid_v2('{"task_type":"rondos","game_phase":"offensive","game_moment":"creation"}'::jsonb) as legacy_completo_compatible,
  public.free_activity_classification_valid_v2('{"reviewed":true}'::jsonb) as cierre_vacio_valido,
  public.free_activity_classification_valid_v2('{"task_type":"rondos","reviewed":false}'::jsonb) as reapertura_parcial_valida,
  not public.free_activity_classification_valid_v2('{"reviewed":"true"}'::jsonb) as tipo_reviewed_rechazado,
  not public.free_activity_classification_valid_v2('{"reviewed":true,"unknown":1}'::jsonb) as clave_desconocida_rechazada;

select
  count(*) filter (where statistical_classification->'reviewed' = 'true'::jsonb) as revisadas_explicitas,
  count(*) filter (where statistical_classification->'reviewed' = 'false'::jsonb) as reabiertas_explicitas,
  count(*) filter (where statistical_classification is not null and not (statistical_classification ? 'reviewed')) as registros_v2_legacy,
  count(*) filter (where not public.free_activity_classification_valid_v2(statistical_classification)) as valores_invalidos
from public.planned_session_items
where kind='free';

select
  has_function_privilege('authenticated','public.classify_free_activity_v2(uuid,uuid,jsonb,jsonb)','EXECUTE') as authenticated_puede_clasificar,
  not has_function_privilege('anon','public.classify_free_activity_v2(uuid,uuid,jsonb,jsonb)','EXECUTE') as anon_bloqueado,
  has_function_privilege('authenticated','public.free_activity_classification_valid_v2(jsonb)','EXECUTE') as validator_accesible;
