-- Solo lectura. Deben existir cuatro políticas de autor, RLS forzada y ninguna concesión anon.
select relrowsecurity, relforcerowsecurity from pg_class where oid = 'public.external_training_sessions'::regclass;
select policyname, roles, cmd, qual, with_check from pg_policies where schemaname='public' and tablename='external_training_sessions' order by policyname;
select grantee, privilege_type from information_schema.role_table_grants where table_schema='public' and table_name='external_training_sessions';
select grantee, column_name, privilege_type from information_schema.column_privileges where table_schema='public' and table_name='external_training_sessions' and privilege_type='UPDATE';
select tgname, pg_get_triggerdef(oid) from pg_trigger where tgrelid='public.external_training_sessions'::regclass and not tgisinternal;
select has_table_privilege('anon','public.external_training_sessions','SELECT,INSERT,DELETE') as anon_has_access,
       has_column_privilege('authenticated','public.external_training_sessions','author_user_id','UPDATE') as authenticated_can_change_author,
       has_column_privilege('authenticated','public.external_training_sessions','id','UPDATE') as authenticated_can_change_id;
select conname, pg_get_constraintdef(oid) from pg_constraint where conrelid='public.external_training_sessions'::regclass;
