-- Solo lectura. La existencia en Storage se comprueba como administrador.
-- Para comprobar RLS y descarga, repetir la ficha en la app con el usuario afectado.
begin read only;
with target as (
  select i.id, i.session_id, i.source_task_uuid_snapshot, i.task_snapshot as snapshot
  from public.planned_session_items i
  join public.planned_training_sessions s on s.id = i.session_id
  where s.club_team_season_id = '961970c8-0fcf-4c45-94d6-787647619c61'
    and s.session_date = date '2026-12-05' and s.session_number = 7 and i.kind = 'library_task'
    and coalesce(nullif(i.task_snapshot#>>'{working,name}',''), i.task_snapshot#>>'{source,name}')
      ilike '%Cambios de orientación%10vs10%2C%2P%'
), refs as (
  select t.id, 'snapshot.media' as origin, m->>'source' as media_source,
    case when m->>'source' = 'upload' then 'training-task-files' end as bucket,
    case when m->>'source' = 'upload' then coalesce(m->>'storage_path',m->>'storagePath') end as path,
    coalesce(m->>'original_url',m->>'originalUrl') ~* '^https://' as external_https,
    coalesce(m->>'original_url',m->>'originalUrl','') ~* '(/object/sign/|[?&]token=)' as external_signed
  from target t cross join lateral jsonb_array_elements(case when jsonb_typeof(t.snapshot->'media') = 'array'
    then t.snapshot->'media' else '[]'::jsonb end) m where m->>'kind' = 'image'
  union all
  select t.id, 'source.' || field, 'upload', 'training-task-files', path, null, null
  from target t cross join lateral (values
    ('preview_path', t.snapshot#>>'{source,preview_path}'),
    ('attachment_path', case when t.snapshot#>>'{source,attachment_mime}' ilike 'image/%'
      then t.snapshot#>>'{source,attachment_path}' end)
  ) legacy(field,path) where nullif(path,'') is not null
  union all
  select t.id, 'planned_session_activity_images', 'upload', 'planned-session-activity-images', a.storage_path, null, null
  from target t join public.planned_session_activity_images a on a.item_id = t.id and a.session_id = t.session_id
)
select t.session_id, t.id as item_id, t.source_task_uuid_snapshot,
  t.snapshot->'historic_images' as copias_historicas, t.snapshot->'historic_image_count' as copias_esperadas,
  t.snapshot ? 'media' as contiene_media, t.snapshot#>'{working,editor_payload}' is not null as pizarra_editada,
  jsonb_typeof(coalesce(t.snapshot#>'{working,editor_payload}',t.snapshot#>'{source,editor_payload}')) as formato_pizarra,
  r.origin, r.media_source, r.bucket, r.path, r.external_https, r.external_signed,
  case
    when r.origin is null then 'Sin referencia registrada'
    when r.external_signed then 'URL externa con indicios de firma caducable'
    when r.external_https then 'URL externa HTTPS, comprobar red y CORS desde la aplicación'
    when nullif(r.path,'') is null then 'Referencia incompleta o formato incompatible'
    when o.id is null then 'La ruta registrada no existe en el bucket'
    else 'Objeto existente, comprobar firma, descarga y decodificación con el usuario afectado'
  end as diagnostico,
  o.metadata->>'mimetype' as storage_mime
from target t left join refs r on r.id = t.id
left join storage.objects o on o.bucket_id = r.bucket and o.name = r.path
order by t.id, r.origin, r.path;
rollback;
