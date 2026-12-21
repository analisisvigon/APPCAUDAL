-- Reversión conservadora. Revertir antes el frontend. Si hay referencias o
-- reservas, conservar el contrato y el bucket privado para los PDFs históricos.
begin;
do $$ begin
  if exists(select 1 from public.abp_video_assets) or exists(select 1 from public.abp_video_revisions)
    or exists(select 1 from storage.objects where bucket_id='abp-private-videos') then
    raise exception 'Reversión física detenida: existen referencias o archivos. Conservar el backend privado y revertir únicamente el frontend.';
  end if;
end $$;
drop function public.abp_save_action_v1(uuid,jsonb,timestamptz,boolean,jsonb);
drop trigger abp_revision_guard on public.abp_video_revisions;
drop function public.abp_validate_video_revision_v1();
drop function public.abp_list_video_refs_v1(uuid);
drop function public.abp_abandon_video_v1(uuid);
drop function public.abp_reserve_video_v1(uuid,uuid,text,bigint);
drop policy abp_video_select_guard on storage.objects;
drop policy abp_video_insert_guard on storage.objects;
drop policy abp_video_update_guard on storage.objects;
drop policy abp_video_delete_guard on storage.objects;
drop policy abp_video_select on storage.objects;
drop policy abp_video_insert on storage.objects;
drop policy abp_video_delete on storage.objects;
drop function public.abp_video_storage_allowed(text,text);
drop table public.abp_video_revisions,public.abp_video_assets;
delete from storage.buckets where id='abp-private-videos';
commit;
