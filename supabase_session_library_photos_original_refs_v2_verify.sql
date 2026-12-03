-- SOLO LECTURA · verificador posterior de referencias originales de fotos V2.
-- No crea objetos, no llama a la RPC de snapshot y no modifica datos.

with fn as (
  select pg_get_functiondef(to_regprocedure('public.planned_library_snapshot(uuid)')::oid) as snapshot_def,
         pg_get_functiondef(to_regprocedure(
           'public.save_planned_session_03c(uuid,integer,date,jsonb,jsonb,integer,uuid[],uuid[])')::oid) as save_def,
         obj_description(to_regprocedure('public.planned_library_snapshot(uuid)')::oid,'pg_proc') as snapshot_mark
), contracts as (
  select to_regclass('public.planned_photo_import_v1') is not null as photo_import_table,
         to_regclass('public.training_task_media') is not null as media_table,
         to_regprocedure('public.planned_library_snapshot_before_photos_v1(uuid)') is not null as v1_snapshot,
         to_regprocedure('public.training_task_media_path_matches(text,uuid,uuid,uuid,uuid)') is not null as path_guard,
         to_regprocedure('public.training_task_path_matches(text,uuid,uuid,uuid)') is not null as legacy_path_guard,
         (select relrowsecurity from pg_catalog.pg_class where oid='public.training_task_media'::regclass) as media_rls,
         (select relrowsecurity from pg_catalog.pg_class where oid='public.training_tasks'::regclass) as task_rls
)
select
  snapshot_mark = 'APPCAUDAL Sesiones 03C: snapshot con referencias originales privadas o copia histórica V1'
    as snapshot_comment_ok,
  position('storage_path' in snapshot_def) > 0 as snapshot_contains_original_path,
  position('training_task_media_path_matches' in snapshot_def) > 0 as snapshot_checks_media_path,
  position('planned_photo_import_v1' in snapshot_def) > 0 as snapshot_keeps_historic_branch,
  position('planned_editor_payload_snapshot_safe' in snapshot_def) > 0 as snapshot_keeps_board_validator,
  position('planned_library_snapshot' in save_def) > 0 as save_calls_current_snapshot,
  photo_import_table, media_table, v1_snapshot, path_guard, legacy_path_guard, media_rls, task_rls,
  coalesce(has_function_privilege('authenticated',
    to_regprocedure('public.planned_library_snapshot(uuid)'),'EXECUTE'),false) = false
    as snapshot_not_client_callable
from fn cross join contracts;

-- Inventario de tareas que quedarían admitidas por la nueva rama. El resultado
-- no sustituye a la RPC: verifica que los objetos privados siguen existiendo,
-- pertenecen a la tarea y son imágenes permitidas.
select t.id, t.name, m.id as media_id, m.storage_path, m.mime_type, m.size_bytes,
       o.id is not null as object_exists,
       public.training_task_media_path_matches(
         m.storage_path,m.club_id,m.task_id,m.author_user_id,m.id) as path_is_valid,
       coalesce(o.metadata->>'mimetype','') = m.mime_type as mime_matches,
       case when coalesce(o.metadata->>'size','') ~ '^[0-9]+$'
            then (o.metadata->>'size')::bigint = m.size_bytes
            else false end as size_matches,
       case when m.source='upload' and m.kind='image'
              and m.mime_type in ('image/jpeg','image/png','image/webp')
              and m.size_bytes between 1 and 10485760
              and o.id is not null
              and public.training_task_media_path_matches(
                m.storage_path,m.club_id,m.task_id,m.author_user_id,m.id)
              and coalesce(o.metadata->>'mimetype','') = m.mime_type
              and coalesce(o.metadata->>'size','') ~ '^[0-9]+$'
              and (o.metadata->>'size')::bigint = m.size_bytes
            then 'admitible_referencia_original'
            when m.source='upload' then 'bloqueada_archivo_incompatible_o_inexistente'
            else 'no_upload' end as resultado
from public.training_tasks t
join public.training_task_media m on m.task_id=t.id and m.source='upload'
left join storage.objects o on o.bucket_id='training-task-files' and o.name=m.storage_path
where t.club_id='ca0da100-0000-4000-8000-000000000001'::uuid
order by t.name, m.sort_order, m.id;

-- Confirmación específica: las URLs externas no se clasifican como uploads ni
-- exigen una referencia Storage.
select count(*) filter (where source='url') as external_links,
       count(*) filter (where source='url' and storage_path is not null) as url_with_storage_path,
       count(*) filter (where source='upload') as upload_images,
       count(*) filter (where source='upload' and original_url is not null) as upload_with_url,
       count(*) filter (where coalesce(original_url,'') ilike '%token=%'
         or coalesce(original_url,'') ilike '%signature=%') as signed_url_like_references
from public.training_task_media m
join public.training_tasks t on t.id=m.task_id
where t.club_id='ca0da100-0000-4000-8000-000000000001'::uuid;
