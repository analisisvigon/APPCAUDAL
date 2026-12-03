-- Read-only verifier. Run after the migration.
select
  to_regprocedure('public.planned_session_library_video_links_ready_v1()') is not null as readiness_instalada,
  to_regprocedure('public.save_planned_session_library_video_links_v1(uuid,uuid,integer,jsonb)') is not null as rpc_instalada,
  has_function_privilege('authenticated','public.save_planned_session_library_video_links_v1(uuid,uuid,integer,jsonb)','EXECUTE') as authenticated_autorizado,
  not has_function_privilege('anon','public.save_planned_session_library_video_links_v1(uuid,uuid,integer,jsonb)','EXECUTE') as anon_bloqueado;

select
  count(*) filter (where task_snapshot->'working' ? 'video_url') as copias_con_decision_local,
  count(*) filter (where task_snapshot->'working'->'video_url' = 'null'::jsonb) as enlaces_heredados_eliminados,
  count(*) filter (where task_snapshot->'working'->>'video_url' ~ '^https://[^[:space:]<>"'']+$') as enlaces_locales_https,
  count(*) filter (where task_snapshot->'working' ? 'video_url' and
    task_snapshot->'working'->'video_url' <> 'null'::jsonb and
    coalesce(task_snapshot->'working'->>'video_url','') !~ '^https://[^[:space:]<>"'']+$') as valores_invalidos
from public.planned_session_items where kind='library_task';

select count(*) as sesiones_realizadas_con_sobrescritura_local
from public.planned_session_items i
join public.planned_session_realizations r on r.session_id=i.session_id
where i.kind='library_task' and i.task_snapshot->'working' ? 'video_url';
