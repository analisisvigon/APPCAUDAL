begin read only;
-- Fallar explícitamente si falta alguna barrera del perímetro compartido.
do $$
declare target regclass; guard text; signature text;
begin
  if to_regprocedure('public.security_2a_shared_catalog()') is null then raise exception 'Falta security_2a_shared_catalog()'; end if;
  for target,guard in values
    ('public.training_library'::regclass,'security_2a_catalog'),
    ('public.abp_video_assets'::regclass,'abp_assets_catalog_guard'),
    ('public.abp_video_revisions'::regclass,'abp_revisions_catalog_guard')
  loop
    if not exists (select 1 from pg_policy p join pg_class c on c.oid=p.polrelid
      where p.polrelid=target and c.relrowsecurity and p.polname=guard and not p.polpermissive and p.polcmd='*'
        and 'authenticated'::regrole::oid=any(p.polroles)
        and pg_get_expr(p.polqual,p.polrelid) ~ '(^|[^a-z_])security_2a_shared_catalog\(\)'
        and pg_get_expr(p.polwithcheck,p.polrelid) ~ '(^|[^a-z_])security_2a_shared_catalog\(\)')
    then raise exception 'Falta barrera restrictiva del catálogo en % (%)',target,guard; end if;
  end loop;
  foreach signature in array array['abp_video_storage_allowed(text,text)','abp_reserve_video_v1(uuid,uuid,text,bigint)',
    'abp_abandon_video_v1(uuid)','abp_validate_video_revision_v1()','abp_save_action_v1(uuid,jsonb,timestamptz,boolean,jsonb)',
    'abp_list_video_refs_v1(uuid)']
  loop
    if not exists (select 1 from pg_proc p where p.oid=to_regprocedure('public.'||signature)
      and position('public.security_2a_shared_catalog()' in p.prosrc)>0)
    then raise exception 'Falta comprobación del catálogo en %',signature; end if;
  end loop;
  foreach guard in array array['abp_video_select_guard','abp_video_insert_guard','abp_video_delete_guard']
  loop
    if not exists (select 1 from pg_policy p where p.polrelid='storage.objects'::regclass and p.polname=guard
      and not p.polpermissive and 0::oid=any(p.polroles)
      and position('abp_video_storage_allowed' in coalesce(pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid),''))>0)
    then raise exception 'Falta barrera restrictiva de Storage: %',guard; end if;
  end loop;
  if not exists (select 1 from pg_policy p where p.polrelid='storage.objects'::regclass
    and p.polname='abp_video_update_guard' and not p.polpermissive and p.polcmd='w' and 0::oid=any(p.polroles)
    and pg_get_expr(p.polqual,p.polrelid) ~ 'bucket_id\s*<>\s*''abp-private-videos'''
    and pg_get_expr(p.polwithcheck,p.polrelid) ~ 'bucket_id\s*<>\s*''abp-private-videos''')
  then raise exception 'Falta barrera restrictiva de UPDATE de Storage'; end if;
end $$;
select id,not public and file_size_limit=52428800 and allowed_mime_types @> array['video/mp4','video/webm'] as private_video_bucket_ok from storage.buckets where id='abp-private-videos';
select relname,relrowsecurity,not has_table_privilege('anon',oid,'SELECT') as anon_denied,not has_table_privilege('authenticated',oid,'UPDATE,DELETE') as destructive_mutations_denied from pg_class where oid in ('public.abp_video_assets'::regclass,'public.abp_video_revisions'::regclass);
select schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check from pg_policies where policyname like 'abp_video_%' or policyname in ('abp_assets_read','abp_revisions_read','abp_revisions_insert','abp_assets_catalog_guard','abp_revisions_catalog_guard') or (tablename='training_library' and policyname='security_2a_catalog') order by policyname;
select p.proname,p.prosecdef,p.proconfig,has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'abp_%' order by p.proname;
select a.id,a.state,exists(select 1 from storage.objects o where o.bucket_id='abp-private-videos' and o.name=a.storage_path) as object_exists from public.abp_video_assets a where a.state<>'published';
rollback;
