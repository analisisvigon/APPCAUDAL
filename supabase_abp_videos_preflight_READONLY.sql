begin read only;
select to_regclass('public.training_library') as library, to_regprocedure('public.can_edit_club_data(uuid)') as club_permission,
  to_regprocedure('public.security_2a_shared_catalog()') as shared_catalog_permission;
select schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check from pg_policies
where (schemaname='public' and tablename in ('training_library','club_memberships','abp_video_assets','abp_video_revisions')) or (schemaname='storage' and tablename='objects') order by schemaname,tablename,policyname;
select grantee,table_name,privilege_type from information_schema.role_table_grants where table_schema='public' and table_name='training_library' order by grantee,privilege_type;
select pg_get_functiondef('public.can_edit_club_data(uuid)'::regprocedure);
select p.oid::regprocedure as helper, pg_get_functiondef(p.oid) as definition,
  has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,
  has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute
from pg_proc p where p.oid=to_regprocedure('public.security_2a_shared_catalog()');
select id,public,file_size_limit,allowed_mime_types from storage.buckets order by id;
select tgname,pg_get_triggerdef(oid) from pg_trigger where tgrelid='public.training_library'::regclass and not tgisinternal;
select tipo,categoria,count(*) from public.training_library group by tipo,categoria order by tipo,categoria;
rollback;
