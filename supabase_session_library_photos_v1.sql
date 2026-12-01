-- Install once, before the Edge Function and frontend.
begin;
create table public.planned_photo_import_v1 (
  id uuid primary key default gen_random_uuid(), actor uuid not null, club uuid not null,
  cts uuid not null, session_id uuid not null, revision integer not null, item uuid not null,
  task uuid not null, manifest jsonb not null, files jsonb not null, active_tx bigint,
  verified boolean not null default false,
  expires_at timestamptz not null default now()+interval '30 minutes'
);
alter table public.planned_photo_import_v1 enable row level security;
revoke all on public.planned_photo_import_v1 from public,anon,authenticated,service_role;
alter table public.planned_session_activity_images add column library_historic boolean not null default false;

-- Private canonical manifest. Storage versions detect replacement during copy.
create function public.planned_photo_manifest_v1(p_task uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare t public.training_tasks; f record; o storage.objects; result jsonb='[]'; prefix text;
begin
  if public.training_task_authorized(p_task,'read') is not true then raise insufficient_privilege; end if;
  select * into strict t from public.training_tasks where id=p_task for update;
  perform 1 from public.training_task_media where task_id=p_task order by id for share;
  if exists(select from public.training_task_media where task_id=p_task and
    (club_id<>t.club_id or (source='upload' and (kind<>'image' or storage_path is null)))) then
    raise exception 'Solo se pueden incorporar archivos JPG, PNG o WebP.' using errcode='0A000';
  end if;
  prefix:=t.club_id||'/'||t.id||'/'||t.author_user_id||'/';
  for f in select * from (
    select storage_path path, original_name name,mime_type mime,size_bytes bytes,sort_order ord,id::text tie
      from public.training_task_media where task_id=p_task and source='upload'
    union all select t.preview_path,null,null,null,2147483646,'preview'
    union all select t.attachment_path,t.attachment_name,t.attachment_mime,t.attachment_size,2147483647,'attachment'
  ) q where path is not null order by ord,tie loop
    if not starts_with(f.path,prefix) or substr(f.path,length(prefix)+1) !~ '^[A-Za-z0-9._-]+$' then
      raise exception 'Ruta de imagen ajena o inválida'; end if;
    select * into strict o from storage.objects where bucket_id='training-task-files' and name=f.path for share;
    if o.version is null or coalesce(o.metadata->>'mimetype','') not in ('image/jpeg','image/webp','image/png')
       or (f.mime is not null and f.mime<>o.metadata->>'mimetype')
       or coalesce((o.metadata->>'size')::bigint,0) not between 1 and 10485760
       or (f.bytes is not null and f.bytes<>(o.metadata->>'size')::bigint) then
      raise exception 'Archivo no compatible o metadatos de imagen incoherentes' using errcode='0A000';
    end if;
    if not exists(select from jsonb_array_elements(result) e where e->>'path'=f.path) then
      result:=result||jsonb_build_array(jsonb_build_object('path',f.path,'version',o.version,'name',
        coalesce(nullif(f.name,''),split_part(f.path,'/',4)), 'mime',o.metadata->>'mimetype','bytes',(o.metadata->>'size')::bigint));
    end if;
  end loop;
  if jsonb_array_length(result)>7 then raise exception 'La actividad admite hasta siete imágenes'; end if;
  return result;
end $$;
revoke all on function public.planned_photo_manifest_v1(uuid) from public,anon,authenticated,service_role;

create function public.prepare_session_photos_v1(p_session uuid,p_revision integer,p_item uuid,p_task uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare s public.planned_training_sessions; c uuid; m jsonb; f jsonb; files jsonb='[]'; img uuid; token uuid;
begin
  select * into strict s from public.planned_training_sessions where id=p_session;
  if public.can_classify_free_activities_v2(s.club_team_season_id) is not true then raise insufficient_privilege; end if;
  if s.revision is distinct from p_revision or exists(select from public.planned_session_items where id=p_item) then
    raise exception 'Sesión o actividad modificada' using errcode='40001'; end if;
  select club_id into strict c from public.club_team_seasons where id=s.club_team_season_id;
  m:=public.planned_photo_manifest_v1(p_task);
  if not exists(select from public.training_tasks where id=p_task and club_id=c) then raise insufficient_privilege; end if;
  if m='[]' then return null; end if;
  for f in select value from jsonb_array_elements(m) loop
    img:=gen_random_uuid();
    files:=files||jsonb_build_array(f||jsonb_build_object('id',img,'dest',
      'historic/'||c||'/'||p_session||'/'||p_item||'/'||auth.uid()||'/image-'||img||'-historic'));
  end loop;
  insert into public.planned_photo_import_v1(actor,club,cts,session_id,revision,item,task,manifest,files)
    values(auth.uid(),c,s.club_team_season_id,p_session,p_revision,p_item,p_task,m,files) returning id into token;
  return jsonb_build_object('token',token,'files',files);
end $$;
revoke all on function public.prepare_session_photos_v1(uuid,integer,uuid,uuid) from public,anon;
grant execute on function public.prepare_session_photos_v1(uuid,integer,uuid,uuid) to authenticated;

-- Expired reservations use the same authorized cleanup as deleted activities.
create or replace function public.list_planned_session_activity_cleanup_v1(p_club_team_season_id uuid,p_session_id uuid default null)
returns table(storage_path text,session_id uuid) language plpgsql security definer set search_path=pg_catalog as $$
begin
  if not public.can_manage_planned_session_activity_cleanup(p_club_team_season_id) then return; end if;
  with expired as (delete from public.planned_photo_import_v1 p where p.cts=p_club_team_season_id
    and (p_session_id is null or p.session_id=p_session_id) and p.expires_at<now() returning p.*)
  insert into public.planned_session_activity_image_cleanup(storage_path,session_id,club_team_season_id)
    select f->>'dest',p.session_id,p.cts from expired p cross join lateral jsonb_array_elements(p.files) f
    on conflict on constraint planned_session_activity_image_cleanup_pkey do nothing;
  return query select q.storage_path,q.session_id from public.planned_session_activity_image_cleanup q
    where q.club_team_season_id=p_club_team_season_id and (p_session_id is null or q.session_id=p_session_id) order by q.queued_at,q.storage_path;
end $$;

create function public.attest_session_photos_v1(p_token uuid) returns void language plpgsql security definer set search_path=pg_catalog as $$
begin
  update public.planned_photo_import_v1 set verified=true where id=p_token and expires_at>clock_timestamp();
  if not found then raise exception 'La preparación ha caducado'; end if;
end $$;
revoke all on function public.attest_session_photos_v1(uuid) from public,anon,authenticated;
grant execute on function public.attest_session_photos_v1(uuid) to service_role;

-- Refuse to replace an unreviewed image guard.
do $check$ begin
  if (select replace(prosrc,chr(13),'') from pg_proc where oid='public.guard_planned_session_activity_image()'::regprocedure)
    is distinct from replace($old$
declare v_session public.planned_training_sessions%rowtype; v_item public.planned_session_items%rowtype;
begin
  if tg_op='DELETE' then
    if auth.uid() is null or public.can_write_club_team_season(old.club_team_season_id) is not true then
      raise exception 'Imagen de actividad no autorizada' using errcode='42501';
    end if;
    insert into public.planned_session_activity_image_cleanup(storage_path,session_id,club_team_season_id)
      values(old.storage_path,old.session_id,old.club_team_season_id)
      on conflict(storage_path) do update set queued_at=now();
    return old;
  end if;
  select * into v_session from public.planned_training_sessions where id=new.session_id;
  select * into v_item from public.planned_session_items where id=new.item_id and session_id=new.session_id for update;
  if v_session.id is null or v_item.id is null or v_item.kind is distinct from 'free'
     or v_session.club_team_season_id is distinct from new.club_team_season_id then
    raise exception 'La imagen debe pertenecer a una actividad libre de la sesión indicada' using errcode='23514';
  end if;
  if auth.uid() is null or public.can_write_club_team_season(new.club_team_season_id) is not true then
    raise exception 'Imagen de actividad no autorizada' using errcode='42501';
  end if;
  if new.club_id is distinct from (select club_id from public.club_team_seasons where id=new.club_team_season_id)
     or (tg_op='INSERT' and new.uploader_user_id is distinct from auth.uid())
     or public.planned_session_activity_image_path_matches(new.storage_path,new.club_id,new.session_id,new.item_id,new.uploader_user_id,new.id) is not true then
    raise exception 'Identidad o ruta de imagen incoherente' using errcode='23514';
  end if;
  if tg_op='UPDATE' and (new.id,new.session_id,new.item_id,new.club_team_season_id,new.club_id,
      new.uploader_user_id,new.storage_path,new.created_at)
      is distinct from (old.id,old.session_id,old.item_id,old.club_team_season_id,old.club_id,
      old.uploader_user_id,old.storage_path,old.created_at) then
    raise exception 'La identidad y la ruta de una imagen son inmutables' using errcode='23514';
  end if;
  if tg_op='INSERT' and (select count(*) from public.planned_session_activity_images where item_id=new.item_id)>=7 then
    raise exception 'Cada actividad admite como máximo siete imágenes' using errcode='23514';
  end if;
  new.updated_at:=now(); return new;
end $old$,chr(13),'') then raise exception 'Definición de guard de imágenes desconocida'; end if;
end $check$;
create or replace function public.guard_planned_session_activity_image()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
declare v_session public.planned_training_sessions%rowtype; v_item public.planned_session_items%rowtype;
begin
  if tg_op='UPDATE' and (old.library_historic or new.library_historic) then
    raise exception 'Imagen histórica inmutable' using errcode='42501';
  end if;
  if tg_op='DELETE' and old.library_historic and exists(
    select from public.planned_session_items where id=old.item_id) then
    raise exception 'Retira el ejercicio para eliminar su imagen histórica' using errcode='42501';
  end if;
  if tg_op='DELETE' then
    if auth.uid() is null or public.can_write_club_team_season(old.club_team_season_id) is not true then
      raise exception 'Imagen de actividad no autorizada' using errcode='42501';
    end if;
    insert into public.planned_session_activity_image_cleanup(storage_path,session_id,club_team_season_id)
      values(old.storage_path,old.session_id,old.club_team_season_id)
      on conflict(storage_path) do update set queued_at=now();
    return old;
  end if;
  select * into v_session from public.planned_training_sessions where id=new.session_id;
  select * into v_item from public.planned_session_items where id=new.item_id and session_id=new.session_id for update;
  if v_session.id is null or v_item.id is null or v_item.kind is distinct from (case when new.library_historic then 'library_task' else 'free' end)
     or v_session.club_team_season_id is distinct from new.club_team_season_id then
    raise exception 'La imagen debe pertenecer a una actividad libre de la sesión indicada' using errcode='23514';
  end if;
  if auth.uid() is null or public.can_write_club_team_season(new.club_team_season_id) is not true then
    raise exception 'Imagen de actividad no autorizada' using errcode='42501';
  end if;
  if new.club_id is distinct from (select club_id from public.club_team_seasons where id=new.club_team_season_id)
     or (tg_op='INSERT' and new.uploader_user_id is distinct from auth.uid())
     or public.planned_session_activity_image_path_matches(case when new.library_historic then substr(new.storage_path,10) else new.storage_path end,new.club_id,new.session_id,new.item_id,new.uploader_user_id,new.id) is not true then
    raise exception 'Identidad o ruta de imagen incoherente' using errcode='23514';
  end if;
  if tg_op='UPDATE' and (new.id,new.session_id,new.item_id,new.club_team_season_id,new.club_id,
      new.uploader_user_id,new.storage_path,new.created_at)
      is distinct from (old.id,old.session_id,old.item_id,old.club_team_season_id,old.club_id,
      old.uploader_user_id,old.storage_path,old.created_at) then
    raise exception 'La identidad y la ruta de una imagen son inmutables' using errcode='23514';
  end if;
  if tg_op='INSERT' and (select count(*) from public.planned_session_activity_images where item_id=new.item_id)>=7 then
    raise exception 'Cada actividad admite como máximo siete imágenes' using errcode='23514';
  end if;
  if new.library_historic and not exists(select from public.planned_photo_import_v1 p,
    lateral jsonb_array_elements(p.files) f where p.active_tx=txid_current() and p.actor=auth.uid()
    and p.item=new.item_id and p.session_id=new.session_id and f->>'dest'=new.storage_path
    and (f->>'id')::uuid=new.id) then raise insufficient_privilege; end if;
  new.updated_at:=now(); return new;
end $$;
create policy planned_historic_image_insert on public.planned_session_activity_images as restrictive
  for insert to authenticated with check(not library_historic);
create policy planned_historic_image_delete on public.planned_session_activity_images as restrictive
  for delete to authenticated using(not library_historic);
-- Reserve destination suffix for server writes. Historical deletes are allowed only after queuing.
create policy planned_historic_object_insert on storage.objects as restrictive for insert to authenticated
  with check(bucket_id<>'planned-session-activity-images' or name not like 'historic/%');
create policy planned_historic_object_update on storage.objects as restrictive for update to authenticated
  using(bucket_id<>'planned-session-activity-images' or name not like 'historic/%')
  with check(bucket_id<>'planned-session-activity-images' or name not like 'historic/%');
create policy planned_historic_object_delete on storage.objects as restrictive for delete to authenticated
  using(bucket_id<>'planned-session-activity-images' or name not like 'historic/%'
    or public.can_delete_planned_session_activity_storage(name));

alter function public.planned_library_snapshot(uuid) rename to planned_library_snapshot_before_photos_v1;
create or replace function public.planned_library_snapshot(p_task_id uuid)
returns jsonb language plpgsql volatile security definer set search_path=pg_catalog as $fn$
declare v_task public.training_tasks%rowtype; v_media jsonb; v_result jsonb;
begin
  if not exists(select from public.planned_photo_import_v1 where task=p_task_id and active_tx=txid_current() and actor=auth.uid()) then
    return public.planned_library_snapshot_before_photos_v1(p_task_id);
  end if;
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
  -- La FK media.task_id -> task.id obliga a inserciones concurrentes a esperar
  -- el lock FOR UPDATE de la tarea; las filas existentes se bloquean antes
  -- de comprobar el tipo, para no aceptar una conversión URL -> upload.
  perform 1 from public.training_task_media m
    where m.task_id=p_task_id for share of m;
  if exists(select 1 from public.training_task_media m
      where m.task_id=p_task_id and m.club_id is distinct from v_task.club_id) then
    raise exception 'Multimedia de Biblioteca con club incoherente' using errcode='23514';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',m.id,'kind',m.kind,'source',m.source,'original_url',m.original_url,
    'provider',m.provider,'provider_key',m.provider_key,'title',m.title,
    'caption',m.caption,'sort_order',m.sort_order,'is_primary',m.is_primary)
    order by m.sort_order,m.created_at,m.id),'[]'::jsonb)
    into v_media from public.training_task_media m where m.task_id=p_task_id;
  v_result:=jsonb_build_object(
    'snapshot_version',1,'source_task_id',v_task.id,
    'source_club_id',v_task.club_id,
    'source',jsonb_build_object(
      'name',v_task.name,'task_code',v_task.task_code,
      'description',v_task.description,
      'objective',v_task.objective,'task_type',v_task.task_type,
      'player_distribution',to_jsonb(v_task)->'player_distribution','players_spec',v_task.players_spec,'players_min',v_task.players_min,
      'players_max',v_task.players_max,'duration_minutes',v_task.duration_minutes,
      'series_count',v_task.series_count,'minutes_per_series',v_task.minutes_per_series,
      'space_width_m',v_task.space_width_m,'space_length_m',v_task.space_length_m,
      'material',v_task.material,'technical_content',v_task.technical_content,
      'tactical_content',v_task.tactical_content,
      'exercise_rules',v_task.exercise_rules,
      'tactical_content_offensive',v_task.tactical_content_offensive,
      'tactical_content_defensive',v_task.tactical_content_defensive,
      'game_phase',v_task.game_phase,
      'game_moment',v_task.game_moment,'observations',v_task.observations,
      'stage_keys',v_task.stage_keys,'variants',v_task.variants,
      'editor_payload',v_task.editor_payload),
    'historic_images',true,'historic_image_count',(select jsonb_array_length(p.files)
      from public.planned_photo_import_v1 p where p.task=p_task_id and p.active_tx=txid_current() limit 1),
    'working','{}'::jsonb,'media',v_media);
  if octet_length(v_result::text)>262144 then
    raise exception '03C: snapshot completo supera el límite de 256 KiB'
      using errcode='22001';
  end if;
  if public.training_task_authorized(p_task_id,'read') is not true then
    raise exception 'Tarea no autorizada' using errcode='42501';
  end if;
  return v_result;
end $fn$;
revoke all on function public.planned_library_snapshot(uuid) from public,anon,authenticated,service_role;

create function public.save_session_with_photos_v1(p_payload jsonb,p_tokens uuid[])
returns integer language plpgsql security definer set search_path=pg_catalog as $$
declare p public.planned_photo_import_v1; f jsonb; rev integer; n integer;
  sid uuid:=(p_payload->>'p_session_id')::uuid; expected integer:=(p_payload->>'p_expected_revision')::integer;
  context_id uuid;
begin
  select club_team_season_id into strict context_id from public.planned_training_sessions where id=sid;
  if public.can_classify_free_activities_v2(context_id) is not true then raise insufficient_privilege; end if;
  perform 1 from public.club_team_seasons c join public.club_seasons season on season.id=c.season_id and season.club_id=c.club_id
    where c.id=context_id and season.status='open' for update of season;
  if not found then raise insufficient_privilege; end if;
  perform 1 from public.planned_training_sessions where id=sid and revision=expected for update;
  if not found then raise exception 'Revisión obsoleta' using errcode='40001'; end if;
  n:=0;
  for p in select * from public.planned_photo_import_v1 where id=any(p_tokens) order by task,item for update loop
    n:=n+1;
    if p.actor is distinct from auth.uid() or p.session_id<>sid or p.cts<>context_id or p.revision<>expected or p.expires_at<=clock_timestamp()
      or exists(select from public.planned_session_items where id=p.item)
      or not exists(select from jsonb_array_elements(p_payload->'p_slots') sl,lateral jsonb_array_elements(sl->'items') i
        where i->>'kind'='library_task' and i->>'id'=p.item::text and i->>'source_task_id'=p.task::text)
      or p.manifest is distinct from public.planned_photo_manifest_v1(p.task) then
      raise exception 'Preparación caducada o imagen de origen modificada' using errcode='23514';
    end if;
    for f in select value from jsonb_array_elements(p.files) loop
      perform 1 from storage.objects where bucket_id='planned-session-activity-images' and name=f->>'dest'
        and metadata->>'mimetype'=f->>'mime' and (metadata->>'size')::bigint=(f->>'bytes')::bigint
        and p.verified for share;
      if not found then raise exception 'Falta una copia histórica verificada' using errcode='23514'; end if;
    end loop;
    update public.planned_photo_import_v1 set active_tx=txid_current() where id=p.id;
  end loop;
  if n<>cardinality(p_tokens) or n=0 then raise exception 'Preparaciones incompletas'; end if;
  if exists(select from jsonb_array_elements(p_payload->'p_slots') sl,lateral jsonb_array_elements(sl->'items') i
    where exists(select from public.planned_photo_import_v1 where active_tx=txid_current() and task::text=i->>'source_task_id')
    and (select count(*) from public.planned_photo_import_v1 where active_tx=txid_current() and task::text=i->>'source_task_id' and item::text=i->>'id')<>1)
    then raise exception 'Falta la preparación individual'; end if;
  rev:=public.save_planned_session_classification_v2(p_payload,true);
  if exists(select from public.planned_photo_import_v1 q where q.active_tx=txid_current() and not exists(
    select from public.planned_session_items i where i.id=q.item and i.session_id=q.session_id and i.kind='library_task'
    and i.source_task_uuid_snapshot=q.task and i.task_snapshot->'historic_images'='true'::jsonb)) then
    raise exception 'El guardado instalado no generó el snapshot histórico esperado';
  end if;
  insert into public.planned_session_activity_images(id,session_id,item_id,club_team_season_id,club_id,uploader_user_id,
    storage_path,original_name,mime_type,size_bytes,sort_order,library_historic)
    select (x.file->>'id')::uuid,q.session_id,q.item,q.cts,q.club,q.actor,x.file->>'dest',x.file->>'name',
      x.file->>'mime',(x.file->>'bytes')::bigint,x.ord-1,true from public.planned_photo_import_v1 q
      cross join lateral jsonb_array_elements(q.files) with ordinality x(file,ord) where q.active_tx=txid_current();
  delete from public.planned_photo_import_v1 where active_tx=txid_current();
  return rev;
end $$;
revoke all on function public.save_session_with_photos_v1(jsonb,uuid[]) from public,anon;
grant execute on function public.save_session_with_photos_v1(jsonb,uuid[]) to authenticated;
do $$ begin if public.planned_session_delete_contract_v1() is not true then raise exception 'Contrato de eliminación incompatible'; end if; end $$;
commit;
