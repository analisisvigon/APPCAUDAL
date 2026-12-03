-- NEXO CLUB · Sesiones 03C · diagnóstico de incorporación Biblioteca
-- SOLO LECTURA. Ejecutar en Supabase SQL Editor con un rol que pueda leer
-- pg_proc, training_tasks y training_task_media. No crea funciones, no modifica
-- tablas y no invoca planned_library_snapshot (esa RPC aborta al primer rechazo).
-- Sustituir el UUID del club si se desea limitar el inventario.

-- 1) Contratos realmente instalados. Permite comprobar si la migración de
-- fotografías sustituyó al snapshot base y si el guardado usa el validador
-- público ampliado de pizarras.
select p.oid::regprocedure as funcion,
       obj_description(p.oid, 'pg_proc') as marca,
       md5(pg_get_functiondef(p.oid)) as definicion_md5,
       pg_get_functiondef(p.oid) as definicion
from pg_catalog.pg_proc p
join pg_catalog.pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.oid in (
    to_regprocedure('public.planned_editor_payload_snapshot_safe(jsonb)'),
    to_regprocedure('public.planned_library_snapshot(uuid)'),
    to_regprocedure('public.planned_library_snapshot_before_photos_v1(uuid)'),
    to_regprocedure('public.save_planned_session_03c(uuid,integer,date,jsonb,jsonb,integer,uuid[],uuid[])')
  )
order by p.oid::regprocedure::text;

-- 2) Diagnóstico por tarea. La columna motivo_03c contiene todas las ramas
-- que harían fallar el contrato actual, no solo el primer motivo encontrado.
-- Los enlaces HTTPS (source=url, storage_path NULL y URL válida) se consideran
-- externos y no requieren una copia histórica ni una Edge Function.
with task_base as (
  select t.*,
         case
           when to_regprocedure('public.planned_editor_payload_snapshot_safe(jsonb)') is null
             then null::boolean
           else public.planned_editor_payload_snapshot_safe(t.editor_payload)
         end as pizarra_valida
  from public.training_tasks t
  where t.club_id = 'ca0da100-0000-4000-8000-000000000001'::uuid
    -- Para revisar una sola tarea, añadir: and t.id = '<UUID>'::uuid
), media_rollup as (
  select m.task_id,
         count(m.id)::integer as media_total,
         count(m.id) filter (where m.source = 'upload')::integer as uploads,
         count(m.id) filter (where m.source = 'url')::integer as enlaces_externos,
         count(m.id) filter (where m.source = 'url' and m.kind = 'video')::integer as videos,
         count(m.id) filter (where m.source = 'url' and m.original_url ~ '^https://[^[:space:]<>]+$'
           and m.storage_path is null)::integer as enlaces_https_validos,
         count(m.id) filter (where m.source = 'url' and
           (m.storage_path is not null or m.original_url is null or
            m.original_url !~ '^https://[^[:space:]<>]+$'))::integer as enlaces_externos_invalidos,
         count(m.id) filter (where m.source is distinct from 'url' or m.storage_path is not null
           or m.kind not in ('image','document','video','link'))::integer as media_no_url,
         count(m.id) filter (where m.club_id is distinct from t.club_id)::integer as media_club_incoherente,
         coalesce(jsonb_agg(jsonb_build_object(
           'id', m.id, 'kind', m.kind, 'source', m.source,
           'original_url', m.original_url, 'provider', m.provider,
           'provider_key', m.provider_key, 'storage_path', m.storage_path,
           'mime_type', m.mime_type, 'size_bytes', m.size_bytes,
           'sort_order', m.sort_order) order by m.sort_order, m.created_at, m.id)
           filter (where m.id is not null), '[]'::jsonb) as media_detalle,
         coalesce(sum(coalesce(length(m.original_url), 0) + coalesce(length(m.title), 0)
           + coalesce(length(m.caption), 0) + coalesce(length(m.provider_key), 0)), 0)::bigint
           as media_text_bytes
  from task_base t
  left join public.training_task_media m on m.task_id = t.id
  group by m.task_id, t.club_id
), shaped as (
  select t.*, coalesce(m.media_total, 0) as media_total,
    coalesce(m.uploads, 0) as uploads,
    coalesce(m.enlaces_externos, 0) as enlaces_externos,
    coalesce(m.videos, 0) as videos,
    coalesce(m.enlaces_https_validos, 0) as enlaces_https_validos,
    coalesce(m.enlaces_externos_invalidos, 0) as enlaces_externos_invalidos,
    coalesce(m.media_no_url, 0) as media_no_url,
    coalesce(m.media_club_incoherente, 0) as media_club_incoherente,
    coalesce(m.media_text_bytes, 0) as media_text_bytes,
    coalesce(m.media_detalle, '[]'::jsonb) as media_detalle,
    octet_length(jsonb_build_object(
      'snapshot_version', 1,
      'source_task_id', t.id,
      'source_club_id', t.club_id,
      'source', jsonb_build_object(
        'name', t.name, 'task_code', t.task_code,
        'description', t.description, 'objective', t.objective,
        'task_type', t.task_type, 'player_distribution', to_jsonb(t)->'player_distribution',
        'players_spec', t.players_spec, 'players_min', t.players_min,
        'players_max', t.players_max, 'duration_minutes', t.duration_minutes,
        'series_count', t.series_count, 'minutes_per_series', t.minutes_per_series,
        'space_width_m', t.space_width_m, 'space_length_m', t.space_length_m,
        'material', t.material, 'technical_content', t.technical_content,
        'tactical_content', t.tactical_content,
        'exercise_rules', to_jsonb(t)->'exercise_rules',
        'tactical_content_offensive', to_jsonb(t)->'tactical_content_offensive',
        'tactical_content_defensive', to_jsonb(t)->'tactical_content_defensive',
        'game_phase', t.game_phase, 'game_moment', t.game_moment,
        'observations', t.observations, 'stage_keys', to_jsonb(t)->'stage_keys',
        'variants', to_jsonb(t)->'variants', 'editor_payload', t.editor_payload),
      'working', '{}'::jsonb,
      'media', coalesce(m.media_detalle, '[]'::jsonb)
    )::text) as snapshot_bytes_estimated
  from task_base t
  left join media_rollup m on m.task_id = t.id
)
select id,
       name,
       task_type,
       created_at,
       club_id,
       author_user_id,
       pizarra_valida,
       case when pizarra_valida is true then 'válida'
            when pizarra_valida is false then 'rechazada_por_pizarra'
            else 'validador_no_disponible' end as resultado_pizarra,
       preview_path,
       attachment_path,
       media_total,
       uploads,
       enlaces_externos,
       videos,
       enlaces_https_validos,
       enlaces_externos_invalidos,
       media_no_url,
       media_club_incoherente,
       media_detalle,
       snapshot_bytes_estimated,
       array_remove(array[
         case when pizarra_valida is false
           then '03C: pizarra con formato o recurso no incorporable sin copia histórica' end,
         case when preview_path is not null
           then '03C: preview_path legacy requiere copia histórica verificada' end,
         case when attachment_path is not null
           then '03C: attachment_path legacy requiere copia histórica verificada' end,
         case when uploads > 0
           then '03C: training_task_media.source=upload requiere copia histórica verificada' end,
         case when media_no_url > 0
           then '03C: multimedia no es un enlace externo URL válido' end,
         case when media_club_incoherente > 0
           then '03C: multimedia de Biblioteca con club incoherente' end,
         case when enlaces_externos_invalidos > 0
           then '03C: enlace externo sin HTTPS o con storage_path' end,
         case when snapshot_bytes_estimated > 262144
           then '03C: snapshot completo supera el límite de 256 KiB (estimación)' end
       ], null) as motivo_03c,
       case
         when pizarra_valida is false then 'pizarra'
         when preview_path is not null or attachment_path is not null or uploads > 0 then 'archivo_subido'
         when media_club_incoherente > 0 then 'multimedia_club'
         when media_no_url > 0 or enlaces_externos_invalidos > 0 then 'enlace_externo_invalido'
         when snapshot_bytes_estimated > 262144 then 'tamano_snapshot'
         else 'incorporable_sin_copia_de_archivos'
       end as diagnostico_principal
from shaped
order by created_at, id;

-- 3) Referencias legacy y objetos de Storage. La existencia del objeto no
-- convierte un upload en copia histórica: solo explica qué dato lo activa.
select t.id as task_id, t.name, 'preview_path' as referencia, t.preview_path as path,
       o.id is not null as objeto_storage_existe, o.bucket_id, o.metadata
from public.training_tasks t
left join storage.objects o on o.bucket_id = 'training-task-files' and o.name = t.preview_path
where t.club_id = 'ca0da100-0000-4000-8000-000000000001'::uuid
  and t.preview_path is not null
union all
select t.id, t.name, 'attachment_path', t.attachment_path,
       o.id is not null, o.bucket_id, o.metadata
from public.training_tasks t
left join storage.objects o on o.bucket_id = 'training-task-files' and o.name = t.attachment_path
where t.club_id = 'ca0da100-0000-4000-8000-000000000001'::uuid
  and t.attachment_path is not null
order by name, referencia;

-- 4) Inventario de triggers/constraints que pueden transformar o bloquear
-- training_task_media; es lectura de catálogo, no desactiva nada.
select c.conname, pg_get_constraintdef(c.oid) as definicion
from pg_catalog.pg_constraint c
where c.conrelid = to_regclass('public.training_task_media')
order by c.conname;

select tg.tgname, pg_get_triggerdef(tg.oid) as definicion
from pg_catalog.pg_trigger tg
where tg.tgrelid = to_regclass('public.training_task_media')
  and not tg.tgisinternal
order by tg.tgname;
