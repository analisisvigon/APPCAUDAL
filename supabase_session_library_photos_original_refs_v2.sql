-- NEXO CLUB · Sesiones · Biblioteca · referencias originales de imágenes V2
-- Preparada para revisión. NO ejecutar automáticamente.
--
-- Permite que el snapshot de una tarea conserve referencias privadas a las
-- imágenes originales, sin copiar bytes ni guardar URLs firmadas. La firma se
-- solicita posteriormente con la autorización vigente de la tarea/CTS. La
-- rama histórica de V1 (planned_photo_import_v1) se conserva intacta.

begin;

do $preflight$
begin
  if to_regclass('public.training_tasks') is null
     or to_regclass('public.training_task_media') is null
     or to_regclass('public.planned_photo_import_v1') is null
     or to_regclass('storage.objects') is null
     or to_regprocedure('public.planned_library_snapshot(uuid)') is null
     or to_regprocedure('public.planned_library_snapshot_before_photos_v1(uuid)') is null
     or to_regprocedure('public.planned_editor_payload_snapshot_safe(jsonb)') is null
     or to_regprocedure('public.training_task_authorized(uuid,text)') is null
     or to_regprocedure('public.training_task_media_path_matches(text,uuid,uuid,uuid,uuid)') is null
     or to_regprocedure('public.training_task_path_matches(text,uuid,uuid,uuid)') is null
  then
    raise exception 'Biblioteca fotos V2: falta un contrato instalado; no se modifica Supabase';
  end if;

  if coalesce(obj_description(to_regprocedure('public.planned_library_snapshot(uuid)')::oid,'pg_proc'),'')
       not in ('APPCAUDAL Sesiones 03C: snapshot sin uploads, emitido solo desde RPC',
               'APPCAUDAL Sesiones 03C: snapshot con referencias originales privadas o copia histórica V1')
     or position('planned_photo_import_v1' in pg_get_functiondef(
          to_regprocedure('public.planned_library_snapshot(uuid)')::oid)) = 0
  then
    raise exception 'Biblioteca fotos V2: la definición instalada no coincide con Sesiones 03C + fotos V1';
  end if;
end $preflight$;

create or replace function public.planned_library_snapshot(p_task_id uuid)
returns jsonb
language plpgsql volatile security definer set search_path=pg_catalog as $fn$
declare
  v_task public.training_tasks%rowtype;
  v_media jsonb := '[]'::jsonb;
  v_result jsonb;
  v_import boolean;
  v_file record;
  v_object storage.objects%rowtype;
  v_path text;
  v_mime text;
  v_size bigint;
begin
  v_import := exists(
    select 1 from public.planned_photo_import_v1
    where task=p_task_id and active_tx=txid_current() and actor=auth.uid()
  );

  if auth.uid() is null or p_task_id is null or
     public.training_task_authorized(p_task_id,'read') is not true then
    raise exception 'Tarea no autorizada' using errcode='42501';
  end if;
  select * into v_task from public.training_tasks t where t.id=p_task_id for update;
  if not found or public.training_task_authorized(p_task_id,'read') is not true then
    raise exception 'Tarea no autorizada' using errcode='42501';
  end if;
  if public.planned_editor_payload_snapshot_safe(v_task.editor_payload) is not true then
    raise exception '03C: pizarra con formato o recurso no incorporable sin copia histórica'
      using errcode='0A000';
  end if;

  -- La FK task_id y el bloqueo de la tarea protegen frente a cambios
  -- concurrentes de training_task_media durante la construcción del snapshot.
  perform 1 from public.training_task_media m
    where m.task_id=p_task_id for share of m;
  if exists(select 1 from public.training_task_media m
      where m.task_id=p_task_id and m.club_id is distinct from v_task.club_id) then
    raise exception 'Multimedia de Biblioteca con club incoherente' using errcode='23514';
  end if;

  if v_import then
    -- Rama V1: cuando un proceso autorizado ha preparado y verificado una
    -- copia histórica, el snapshot conserva únicamente el manifiesto lógico.
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',m.id,'kind',m.kind,'source',m.source,'original_url',m.original_url,
      'provider',m.provider,'provider_key',m.provider_key,'title',m.title,
      'caption',m.caption,'sort_order',m.sort_order,'is_primary',m.is_primary)
      order by m.sort_order,m.created_at,m.id),'[]'::jsonb)
      into v_media from public.training_task_media m where m.task_id=p_task_id;
  else
    -- Nueva rama: se admiten exclusivamente imágenes originales privadas.
    -- No se guardan signed URLs. Se comprueba ruta, objeto, MIME y tamaño
    -- antes de emitir la referencia que leerá Storage con autorización actual.
    if exists(select 1 from public.training_task_media m
      where m.task_id=p_task_id and m.source='upload'
        and (m.kind<>'image' or m.storage_path is null
          or m.mime_type not in ('image/jpeg','image/png','image/webp')
          or m.size_bytes is null or m.size_bytes not between 1 and 10485760
          or public.training_task_media_path_matches(
              m.storage_path,m.club_id,m.task_id,m.author_user_id,m.id) is not true)) then
      raise exception '03C: archivo de Biblioteca no es una imagen privada válida'
        using errcode='0A000';
    end if;

    for v_file in
      select m.id::text as id,m.kind,m.source,m.original_url,m.provider,m.provider_key,
             m.title,m.caption,m.sort_order,m.is_primary,m.storage_path,
             m.original_name,m.mime_type,m.size_bytes
      from public.training_task_media m
      where m.task_id=p_task_id and m.source='upload'
      order by m.sort_order,m.created_at,m.id
    loop
      if not exists(select 1 from storage.objects o
          where o.bucket_id='training-task-files' and o.name=v_file.storage_path) then
        raise exception '03C: no existe el objeto privado de la imagen de Biblioteca'
          using errcode='0A000';
      end if;
      select * into strict v_object from storage.objects o
       where o.bucket_id='training-task-files' and o.name=v_file.storage_path for share;
      if coalesce(v_object.metadata->>'mimetype','') is distinct from v_file.mime_type
         or not coalesce(v_object.metadata->>'size','') ~ '^[0-9]+$'
         or (v_object.metadata->>'size')::bigint is distinct from v_file.size_bytes then
        raise exception '03C: objeto de imagen y metadatos de Biblioteca incoherentes'
          using errcode='0A000';
      end if;
      v_media:=v_media||jsonb_build_array(jsonb_build_object(
        'id',v_file.id,'kind',v_file.kind,'source',v_file.source,
        'storage_path',v_file.storage_path,'original_name',v_file.original_name,
        'mime_type',v_file.mime_type,'size_bytes',v_file.size_bytes,
        'title',v_file.title,'caption',v_file.caption,
        'sort_order',v_file.sort_order,'is_primary',v_file.is_primary));
    end loop;

    -- Compatibilidad con tareas antiguas que todavía tengan una ruta legacy.
    -- Solo se admiten si el objeto sigue siendo JPG, PNG o WebP; no se copia.
    for v_file in
      select 'legacy-preview'::text as id,v_task.preview_path as storage_path,
             null::text as original_name
      where v_task.preview_path is not null
      union all
      select 'legacy-attachment',v_task.attachment_path,v_task.attachment_name
      where v_task.attachment_path is not null
    loop
      if v_file.storage_path is null then continue; end if;
      if public.training_task_path_matches(
          v_file.storage_path,v_task.club_id,v_task.id,v_task.author_user_id) is not true then
        raise exception '03C: ruta legacy de Biblioteca ajena o inválida'
          using errcode='0A000';
      end if;
      if not exists(select 1 from storage.objects o
          where o.bucket_id='training-task-files' and o.name=v_file.storage_path) then
        raise exception '03C: no existe el objeto privado de la ruta legacy de Biblioteca'
          using errcode='0A000';
      end if;
      select * into strict v_object from storage.objects o
       where o.bucket_id='training-task-files' and o.name=v_file.storage_path for share;
      v_mime:=coalesce(v_object.metadata->>'mimetype','');
      v_size:=case when coalesce(v_object.metadata->>'size','') ~ '^[0-9]+$'
                   then (v_object.metadata->>'size')::bigint else null end;
      if v_mime not in ('image/jpeg','image/png','image/webp') or
         v_size is null or v_size not between 1 and 10485760 then
        raise exception '03C: ruta legacy de Biblioteca no es una imagen compatible'
          using errcode='0A000';
      end if;
      if not exists(select 1 from jsonb_array_elements(v_media) e
                    where e->>'storage_path'=v_file.storage_path) then
        v_media:=v_media||jsonb_build_array(jsonb_build_object(
          'id',v_file.id,'kind','image','source','upload',
          'storage_path',v_file.storage_path,'original_name',v_file.original_name,
          'mime_type',v_mime,'size_bytes',v_size,'sort_order',2147483646,
          'is_primary',v_file.id='legacy-preview'));
      end if;
    end loop;

    -- Las filas URL se conservan como antes y nunca activan copia de Storage.
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',m.id,'kind',m.kind,'source',m.source,'original_url',m.original_url,
      'provider',m.provider,'provider_key',m.provider_key,'title',m.title,
      'caption',m.caption,'sort_order',m.sort_order,'is_primary',m.is_primary)
      order by m.sort_order,m.created_at,m.id),'[]'::jsonb)||v_media
      into v_media from public.training_task_media m
      where m.task_id=p_task_id and m.source='url';
  end if;

  v_result:=jsonb_build_object(
    'snapshot_version',1,'source_task_id',v_task.id,
    'source_club_id',v_task.club_id,
    'source',jsonb_build_object(
      'name',v_task.name,'task_code',v_task.task_code,
      'description',v_task.description,'objective',v_task.objective,
      'task_type',v_task.task_type,
      'player_distribution',to_jsonb(v_task)->'player_distribution',
      'players_spec',v_task.players_spec,'players_min',v_task.players_min,
      'players_max',v_task.players_max,'duration_minutes',v_task.duration_minutes,
      'series_count',v_task.series_count,'minutes_per_series',v_task.minutes_per_series,
      'space_width_m',v_task.space_width_m,'space_length_m',v_task.space_length_m,
      'material',v_task.material,'technical_content',v_task.technical_content,
      'tactical_content',v_task.tactical_content,
      'exercise_rules',v_task.exercise_rules,
      'tactical_content_offensive',v_task.tactical_content_offensive,
      'tactical_content_defensive',v_task.tactical_content_defensive,
      'game_phase',v_task.game_phase,'game_moment',v_task.game_moment,
      'observations',v_task.observations,'stage_keys',v_task.stage_keys,
      'variants',v_task.variants,'editor_payload',v_task.editor_payload),
    'working','{}'::jsonb,'media',v_media,
    'historic_images',v_import,
    'historic_image_count',case when v_import then
      (select jsonb_array_length(p.files) from public.planned_photo_import_v1 p
       where p.task=p_task_id and p.active_tx=txid_current() and p.actor=auth.uid() limit 1)
      else 0 end);
  if octet_length(v_result::text)>262144 then
    raise exception '03C: snapshot completo supera el límite de 256 KiB'
      using errcode='22001';
  end if;
  if public.training_task_authorized(p_task_id,'read') is not true then
    raise exception 'Tarea no autorizada' using errcode='42501';
  end if;
  return v_result;
end $fn$;

alter function public.planned_library_snapshot(uuid) owner to postgres;
revoke all on function public.planned_library_snapshot(uuid) from public,anon,authenticated,service_role;
comment on function public.planned_library_snapshot(uuid) is
  'APPCAUDAL Sesiones 03C: snapshot con referencias originales privadas o copia histórica V1';

do $postflight$
declare v_snapshot text; v_save text;
begin
  select pg_get_functiondef(to_regprocedure('public.planned_library_snapshot(uuid)')::oid) into v_snapshot;
  select pg_get_functiondef(to_regprocedure(
    'public.save_planned_session_03c(uuid,integer,date,jsonb,jsonb,integer,uuid[],uuid[])')::oid)
    into v_save;
  if position('storage_path' in v_snapshot)=0 or
     position('training_task_media_path_matches' in v_snapshot)=0 or
     position('planned_photo_import_v1' in v_snapshot)=0 or
     position('planned_library_snapshot' in v_save)=0 or
     position('public.planned_editor_payload_snapshot_safe' in v_snapshot)=0 then
    raise exception 'Biblioteca fotos V2: contrato de snapshot/guardado incompleto';
  end if;
end $postflight$;

commit;
