begin;

-- La biblioteca legacy conserva sus propias políticas. Las referencias nuevas
-- tienen alcance de club y requieren también el perímetro restrictivo 2A.
do $$ begin
  if to_regclass('public.training_library') is null or to_regprocedure('public.can_edit_club_data(uuid)') is null then
    raise exception 'Falta el contrato training_library / Club Core';
  end if;
  if to_regprocedure('public.security_2a_shared_catalog()') is null
    or not exists (
      select 1 from pg_proc p where p.oid=to_regprocedure('public.security_2a_shared_catalog()')
        and p.prosecdef and p.provolatile='s' and p.prorettype='boolean'::regtype and not p.proretset
        and has_function_privilege('authenticated',p.oid,'EXECUTE')
        and not has_function_privilege('anon',p.oid,'EXECUTE')
    ) or not exists (
      select 1 from pg_policy p join pg_class c on c.oid=p.polrelid
      where p.polrelid='public.training_library'::regclass and c.relrowsecurity
        and p.polname='security_2a_catalog' and not p.polpermissive and p.polcmd='*'
        and 'authenticated'::regrole::oid=any(p.polroles)
        and pg_get_expr(p.polqual,p.polrelid) ~ '(^|[^a-z_])security_2a_shared_catalog\(\)'
        and pg_get_expr(p.polwithcheck,p.polrelid) ~ '(^|[^a-z_])security_2a_shared_catalog\(\)'
    ) then raise exception 'Falta el perímetro restrictivo security_2a_catalog de training_library; ejecutar diagnóstico previo'; end if;
  if exists (select 1 from storage.buckets where id = 'abp-private-videos') then
    raise exception 'Ya existe el bucket ABP; revisar antes de instalar';
  end if;
end $$;

create table public.abp_video_assets (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete restrict,
  author_user_id uuid not null references auth.users(id) on delete restrict,
  mime_type text not null check (mime_type in ('video/mp4','video/webm')),
  size_bytes bigint not null check (size_bytes between 1 and 52428800),
  state text not null default 'pending' check (state in ('pending','published','abandoned')),
  storage_path text generated always as (club_id::text || '/' || id::text || case mime_type when 'video/mp4' then '.mp4' else '.webm' end) stored unique,
  created_at timestamptz not null default now()
);

-- Historial inmutable: ni la eliminación de la ficha ni la retirada de una
-- referencia invalida los enlaces de PDFs históricos ni archivos compartidos.
create table public.abp_video_revisions (
  action_id uuid not null,
  club_id uuid not null references public.clubs(id) on delete restrict,
  action_revision timestamptz not null,
  references_json jsonb not null check (jsonb_typeof(references_json) = 'array' and octet_length(references_json::text) <= 262144),
  created_at timestamptz not null default now(),
  primary key (club_id, action_id, action_revision)
);
alter table public.abp_video_assets enable row level security;
alter table public.abp_video_revisions enable row level security;
revoke all on public.abp_video_assets, public.abp_video_revisions from public, anon, authenticated;
grant select on public.abp_video_assets, public.abp_video_revisions to authenticated;
grant insert (club_id,action_id,action_revision,references_json) on public.abp_video_revisions to authenticated;
-- El catálogo compartido limita también los históricos sin ficha vigente.
create policy abp_assets_catalog_guard on public.abp_video_assets as restrictive for all to authenticated
  using ((select public.security_2a_shared_catalog()) is true) with check ((select public.security_2a_shared_catalog()) is true);
create policy abp_revisions_catalog_guard on public.abp_video_revisions as restrictive for all to authenticated
  using ((select public.security_2a_shared_catalog()) is true) with check ((select public.security_2a_shared_catalog()) is true);
create policy abp_assets_read on public.abp_video_assets for select to authenticated using (
  public.can_edit_club_data(club_id) and (state = 'published' or author_user_id = auth.uid())
);
create policy abp_revisions_read on public.abp_video_revisions for select to authenticated using (public.can_edit_club_data(club_id));
create policy abp_revisions_insert on public.abp_video_revisions for insert to authenticated with check (
  public.can_edit_club_data(club_id) and exists(select 1 from public.training_library l where l.id=action_id and l.updated_at=action_revision)
);

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('abp-private-videos','abp-private-videos',false,52428800,array['video/mp4','video/webm']);

create function public.abp_video_storage_allowed(p_path text, p_operation text)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select auth.uid() is not null and public.security_2a_shared_catalog() is true
    and exists (select 1 from public.abp_video_assets a where a.storage_path = p_path
    and public.can_edit_club_data(a.club_id) and (
      (p_operation = 'read' and (a.state = 'published' or a.author_user_id = auth.uid()))
      or (p_operation = 'upload' and a.state = 'pending' and a.author_user_id = auth.uid())
      or (p_operation = 'delete' and a.state = 'abandoned' and a.author_user_id = auth.uid())
    ));
$$;
-- Restrictive guards also constrain any pre-existing permissive Storage policy.
create policy abp_video_select_guard on storage.objects as restrictive for select to public using (bucket_id <> 'abp-private-videos' or public.abp_video_storage_allowed(name,'read'));
create policy abp_video_insert_guard on storage.objects as restrictive for insert to public with check (bucket_id <> 'abp-private-videos' or public.abp_video_storage_allowed(name,'upload'));
create policy abp_video_update_guard on storage.objects as restrictive for update to public using (bucket_id <> 'abp-private-videos') with check (bucket_id <> 'abp-private-videos');
create policy abp_video_delete_guard on storage.objects as restrictive for delete to public using (bucket_id <> 'abp-private-videos' or public.abp_video_storage_allowed(name,'delete'));
create policy abp_video_select on storage.objects for select to authenticated using (bucket_id = 'abp-private-videos' and public.abp_video_storage_allowed(name,'read'));
create policy abp_video_insert on storage.objects for insert to authenticated with check (bucket_id = 'abp-private-videos' and public.abp_video_storage_allowed(name,'upload'));
create policy abp_video_delete on storage.objects for delete to authenticated using (bucket_id = 'abp-private-videos' and public.abp_video_storage_allowed(name,'delete'));

create function public.abp_reserve_video_v1(p_club uuid,p_id uuid,p_mime text,p_size bigint)
returns public.abp_video_assets language plpgsql security definer set search_path = pg_catalog as $$
declare result public.abp_video_assets;
begin
  if auth.uid() is null or public.security_2a_shared_catalog() is not true or public.can_edit_club_data(p_club) is not true then raise exception 'Acceso denegado' using errcode='42501'; end if;
  insert into public.abp_video_assets(id,club_id,author_user_id,mime_type,size_bytes)
    values(p_id,p_club,auth.uid(),p_mime,p_size) returning * into result;
  return result;
end $$;

create function public.abp_abandon_video_v1(p_id uuid)
returns text language plpgsql security definer set search_path = pg_catalog as $$
declare result text;
begin
  if auth.uid() is null or public.security_2a_shared_catalog() is not true then raise exception 'Acceso denegado' using errcode='42501'; end if;
  update public.abp_video_assets set state='abandoned' where id=p_id and author_user_id=auth.uid()
    and public.can_edit_club_data(club_id) and state in ('pending','abandoned') returning storage_path into result;
  return result;
end $$;

create function public.abp_validate_video_revision_v1()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
declare ref jsonb; asset public.abp_video_assets; actual_revision timestamptz; ref_id uuid; seen uuid[] := '{}';
  p_club uuid := new.club_id; p_action uuid := new.action_id; p_revision timestamptz := new.action_revision; p_refs jsonb := new.references_json;
begin
  if auth.uid() is null or public.security_2a_shared_catalog() is not true or public.can_edit_club_data(p_club) is not true then raise exception 'Acceso denegado' using errcode='42501'; end if;
  select updated_at into actual_revision from public.training_library where id=p_action
    and (trim(regexp_replace(translate(lower(coalesce(categoria,'')),'áéíóú','aeiou'),'[^a-z0-9]+',' ','g')) in ('abp laboratorio','laboratorio abp','abp ofensiva','abp defensiva','abp ofensivo','abp defensivo','balon parado','accion a balon parado','acciones a balon parado') or trim(regexp_replace(translate(lower(coalesce(tipo,'')),'áéíóú','aeiou'),'[^a-z0-9]+',' ','g')) in ('corner ofensivo','corner defensivo','falta lateral ofensiva','falta lateral defensiva','saque banda ofensivo','saque banda defensivo','saque inicio ofensivo','abp','abp ofensiva','abp defensiva','abp ofensivo','abp defensivo','accion a balon parado','acciones a balon parado','balon parado')) for update;
  if not found or actual_revision is distinct from p_revision then raise exception 'La jugada cambió o no está disponible' using errcode='PT409'; end if;
  if p_refs is null or jsonb_typeof(p_refs) <> 'array' or jsonb_array_length(p_refs)>100 or octet_length(p_refs::text)>262144 then raise exception 'Referencias inválidas'; end if;
  for ref in select value from jsonb_array_elements(p_refs) loop
    ref_id := (ref->>'id')::uuid;
    if ref_id is null or ref_id=any(seen) or coalesce(length(trim(ref->>'title')),0) not between 1 and 200 or coalesce(length(ref->>'description'),0)>2000
      or (ref->>'startSeconds' is not null and (ref->>'startSeconds') !~ '^[0-9]{1,7}$') then raise exception 'Metadatos de vídeo inválidos'; end if;
    seen := array_append(seen,ref_id);
    if ref->>'source'='upload' then
      select * into asset from public.abp_video_assets where id=(ref->>'assetId')::uuid and club_id=p_club for update;
      if not found or asset.state='abandoned' or (asset.state='pending' and asset.author_user_id<>auth.uid()) then raise exception 'Archivo no autorizado' using errcode='42501'; end if;
      if not exists (select 1 from storage.objects o where o.bucket_id='abp-private-videos' and o.name=asset.storage_path
        and o.metadata->>'mimetype'=asset.mime_type and (o.metadata->>'size')::bigint=asset.size_bytes) then raise exception 'Subida no confirmada'; end if;
      update public.abp_video_assets set state='published' where id=asset.id and state='pending';
    elsif ref->>'source'='url' then
      if coalesce(ref->>'url','') !~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?([/?#][^[:space:]<>"''@]*)?$' or length(ref->>'url')>2048
        or ref->>'url' ~* '(/storage/v1/object/|[?&](token|access_token|signature|x-amz-signature|x-goog-signature|key)=)' then raise exception 'Enlace HTTPS inválido o temporal'; end if;
    else raise exception 'Origen de vídeo inválido'; end if;
    if ref - array['id','source','title','description','startSeconds','assetId','url'] <> '{}'::jsonb then raise exception 'Campos de referencia inválidos'; end if;
  end loop;
  return new;
end $$;
create trigger abp_revision_guard before insert on public.abp_video_revisions for each row execute function public.abp_validate_video_revision_v1();

-- SECURITY INVOKER conserva las políticas y permisos de escritura vigentes de
-- training_library. Una excepción en referencias revierte también la ficha.
create function public.abp_save_action_v1(p_club uuid,p_action jsonb,p_expected timestamptz,p_new boolean,p_refs jsonb)
returns public.training_library language plpgsql security invoker set search_path = pg_catalog as $$
declare incoming public.training_library; saved public.training_library;
begin
  if auth.uid() is null or public.security_2a_shared_catalog() is not true or public.can_edit_club_data(p_club) is not true then raise exception 'Acceso denegado' using errcode='42501'; end if;
  incoming := jsonb_populate_record(null::public.training_library,p_action);
  if p_new then
    insert into public.training_library(id,nombre,tipo,categoria,descripcion,objetivo,variantes,dimensiones,jugadores,duracion,material,elements)
      values(incoming.id,incoming.nombre,incoming.tipo,incoming.categoria,incoming.descripcion,incoming.objetivo,incoming.variantes,incoming.dimensiones,incoming.jugadores,incoming.duracion,incoming.material,incoming.elements) returning * into saved;
  else
    update public.training_library set nombre=incoming.nombre,tipo=incoming.tipo,categoria=incoming.categoria,descripcion=incoming.descripcion,objetivo=incoming.objetivo,variantes=incoming.variantes,dimensiones=incoming.dimensiones,jugadores=incoming.jugadores,duracion=incoming.duracion,material=incoming.material,elements=incoming.elements
      where id=incoming.id and updated_at is not distinct from p_expected returning * into saved;
    if not found then raise exception 'La jugada cambió o no está disponible' using errcode='PT409'; end if;
  end if;
  if p_refs is null or jsonb_typeof(p_refs)<>'array' then raise exception 'Referencias inválidas'; end if;
  if jsonb_array_length(p_refs)>0 or exists(select 1 from public.abp_video_revisions r where r.club_id=p_club and r.action_id=saved.id) then
    insert into public.abp_video_revisions(club_id,action_id,action_revision,references_json) values(p_club,saved.id,saved.updated_at,p_refs);
  end if;
  return saved;
end $$;

create function public.abp_list_video_refs_v1(p_club uuid)
returns table(action_id uuid, references_json jsonb) language sql stable security invoker set search_path=pg_catalog as $$
  select distinct on (r.action_id) r.action_id,r.references_json from public.abp_video_revisions r
    join public.training_library l on l.id=r.action_id where r.club_id=p_club
    and public.security_2a_shared_catalog() is true and public.can_edit_club_data(p_club)
    order by r.action_id,r.action_revision desc;
$$;

revoke all on function public.abp_video_storage_allowed(text,text),public.abp_reserve_video_v1(uuid,uuid,text,bigint),public.abp_abandon_video_v1(uuid),public.abp_validate_video_revision_v1(),public.abp_save_action_v1(uuid,jsonb,timestamptz,boolean,jsonb),public.abp_list_video_refs_v1(uuid) from public,anon,authenticated;
-- Guard may be evaluated on unrelated anonymous Storage operations; boolean
-- helper never returns true without the shared catalog and an authenticated club permission.
grant execute on function public.abp_video_storage_allowed(text,text) to anon,authenticated;
grant execute on function public.abp_reserve_video_v1(uuid,uuid,text,bigint),public.abp_abandon_video_v1(uuid),public.abp_save_action_v1(uuid,jsonb,timestamptz,boolean,jsonb),public.abp_list_video_refs_v1(uuid) to authenticated;
commit;
