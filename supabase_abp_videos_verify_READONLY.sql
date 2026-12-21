begin read only;
select id,not public and file_size_limit=52428800 and allowed_mime_types @> array['video/mp4','video/webm'] as private_video_bucket_ok from storage.buckets where id='abp-private-videos';
select relname,relrowsecurity,not has_table_privilege('anon',oid,'SELECT') as anon_denied,not has_table_privilege('authenticated',oid,'UPDATE,DELETE') as destructive_mutations_denied from pg_class where oid in ('public.abp_video_assets'::regclass,'public.abp_video_revisions'::regclass);
select policyname,permissive,roles,cmd,qual,with_check from pg_policies where policyname like 'abp_video_%' or policyname in ('abp_assets_read','abp_revisions_read','abp_revisions_insert') order by policyname;
select p.proname,p.prosecdef,p.proconfig,has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'abp_%' order by p.proname;
select a.id,a.state,exists(select 1 from storage.objects o where o.bucket_id='abp-private-videos' and o.name=a.storage_path) as object_exists from public.abp_video_assets a where a.state<>'published';
rollback;
