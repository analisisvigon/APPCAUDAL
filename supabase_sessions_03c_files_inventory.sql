-- SOLO LECTURA. SQL Editor con rol autorizado. No crea URLs firmadas ni modifica objetos.
select p.oid::regprocedure as funcion, pg_get_functiondef(p.oid) as definicion
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and (p.proname in
 ('planned_library_snapshot','planned_editor_payload_snapshot_safe','training_task_authorized',
  'save_planned_session_03c','guard_planned_session_child','planned_session_delete_contract_v1')
 or p.proname ilike '%snapshot%file%' or p.proname ilike '%snapshot%media%');

-- Cada rama que provoca exactamente el error, sin filtrar por autor.
select t.id,t.name,t.club_id,t.author_user_id,t.created_at,
 t.preview_path is not null as rechaza_preview,
 t.attachment_path is not null as rechaza_adjunto,
 exists(select 1 from public.training_task_media m where m.task_id=t.id
   and (m.source is distinct from 'url' or m.storage_path is not null)) as rechaza_media,
 octet_length(t.editor_payload::text) as bytes_pizarra,
 to_jsonb(t)->'player_distribution' as distribucion_v1
from public.training_tasks t
where t.club_id='ca0da100-0000-4000-8000-000000000001'
order by t.created_at,t.id;

-- Existencia de los objetos. Metadatos de Storage no acreditan la copia de bytes ni el acceso STAFF.
with paths as (
 select t.id as task_id,'preview' as origen,t.preview_path as path from public.training_tasks t
 union all select t.id,'adjunto',t.attachment_path from public.training_tasks t
 union all select m.task_id,'media',m.storage_path from public.training_task_media m
)
select p.task_id,p.origen,p.path,o.id is not null as objeto_existe,o.metadata
from paths p join public.training_tasks t on t.id=p.task_id
left join storage.objects o on o.bucket_id='training-task-files' and o.name=p.path
where p.path is not null and t.club_id='ca0da100-0000-4000-8000-000000000001';

select id,name,public,file_size_limit,allowed_mime_types from storage.buckets;
select schemaname,tablename,policyname,roles,cmd,qual,with_check from pg_policies
where (schemaname='storage' and tablename='objects')
 or (schemaname='public' and tablename in
 ('training_tasks','training_task_media','training_task_library_links','planned_session_items'));
select table_name,column_name,data_type from information_schema.columns
where table_schema='public' and (table_name ilike '%snapshot%' or table_name ilike '%cleanup%')
order by table_name,ordinal_position;
select s.id,s.revision,s.session_date,s.planning_state,
 (select count(*) from public.planned_session_items i where i.session_id=s.id) as items
from public.planned_training_sessions s where s.id='acd4da33-10cb-4339-a9a1-8e8bbe15ac5e';
