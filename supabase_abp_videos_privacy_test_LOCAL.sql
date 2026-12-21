-- Ejecutar solo en un proyecto local/de pruebas de un club: STAFF con CTS,
-- STAFF del mismo club sin CTS autorizado y un usuario sin permiso de club.
-- Toda la prueba se deshace, incluidos los cambios de JWT simulados.
begin;
do $$
declare actor uuid; club uuid; outsider uuid; unscoped uuid; candidate record; asset uuid := gen_random_uuid(); path text; abandoned_path text;
begin
  for candidate in select m.user_id,m.club_id from public.club_memberships m where m.is_active and m.role in ('owner','admin','staff') loop
    perform set_config('request.jwt.claim.sub',candidate.user_id::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',candidate.user_id,'role','authenticated')::text,true);
    if public.security_2a_shared_catalog() is true and public.can_edit_club_data(candidate.club_id) is true then
      actor := candidate.user_id; club := candidate.club_id; exit;
    end if;
  end loop;
  if actor is null then raise exception 'Preparar un usuario autorizado por security_2a_shared_catalog()'; end if;
  for candidate in select m.user_id from public.club_memberships m where m.is_active and m.club_id=club and m.role='staff' loop
    perform set_config('request.jwt.claim.sub',candidate.user_id::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',candidate.user_id,'role','authenticated')::text,true);
    if public.can_edit_club_data(club) is true and public.security_2a_shared_catalog() is not true then unscoped := candidate.user_id; exit; end if;
  end loop;
  if unscoped is null then raise exception 'Preparar STAFF del mismo club sin CTS autorizado'; end if;
  select u.id into outsider from auth.users u where not exists(select 1 from public.club_memberships m where m.user_id=u.id and m.club_id=club and m.is_active and m.role in ('owner','admin','staff')) limit 1;
  if actor is null or outsider is null then raise exception 'Preparar un staff con club y otro usuario sin permiso de edición en ese club'; end if;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
  set local role authenticated;
  select storage_path into path from public.abp_reserve_video_v1(club,asset,'video/mp4',123);
  if not public.abp_video_storage_allowed(path,'upload') or not public.abp_video_storage_allowed(path,'read') or public.abp_video_storage_allowed(path,'delete') then raise exception 'Permisos de reserva inesperados'; end if;
  if (select count(*) from public.abp_video_assets where id=asset)<>1 then raise exception 'Autor no ve reserva'; end if;
  perform set_config('request.jwt.claim.sub',unscoped::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',unscoped,'role','authenticated')::text,true);
  if public.can_edit_club_data(club) is not true or public.security_2a_shared_catalog() is true
    or public.abp_video_storage_allowed(path,'read') or public.abp_video_storage_allowed(path,'upload')
    or public.abp_video_storage_allowed(path,'delete') or exists(select 1 from public.abp_video_assets where id=asset)
    or exists(select 1 from public.abp_video_revisions) or exists(select 1 from public.abp_list_video_refs_v1(club)) then
    raise exception 'STAFF sin CTS puede eludir catálogo ABP';
  end if;
  begin
    perform public.abp_reserve_video_v1(club,gen_random_uuid(),'video/mp4',123);
    raise exception 'Reserva sin CTS aceptada';
  exception when insufficient_privilege then null; end;
  begin
    perform public.abp_abandon_video_v1(asset);
    raise exception 'Cancelación sin CTS aceptada';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',outsider,'role','authenticated')::text,true);
  if public.abp_video_storage_allowed(path,'read') or public.abp_video_storage_allowed(path,'upload') or public.abp_video_storage_allowed(path,'delete') or exists(select 1 from public.abp_video_assets where id=asset) then raise exception 'Fuga entre usuarios'; end if;
  begin
    perform public.abp_reserve_video_v1(club,gen_random_uuid(),'video/mp4',123);
    raise exception 'Reserva no autorizada aceptada';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
  abandoned_path := public.abp_abandon_video_v1(asset);
  if abandoned_path is distinct from path or not public.abp_video_storage_allowed(path,'delete') or public.abp_video_storage_allowed(path,'upload') then raise exception 'Limpieza no segura'; end if;
  reset role;
end $$;
rollback;
