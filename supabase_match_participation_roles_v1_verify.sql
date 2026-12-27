-- Run after migration. Read only.
begin transaction read only;
select b.signature, md5(pg_get_functiondef(p.oid))=b.installed_digest as expected_definition,
  p.proowner=b.owner_oid and p.proacl is not distinct from b.acl and p.prosecdef=b.security_definer and p.proconfig is not distinct from b.settings and p.provolatile=b.volatility as preserved_security,
  not has_function_privilege('anon',p.oid,'EXECUTE') as anon_blocked,has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_allowed
from public.match_participation_roles_v1_rpc_backup b join pg_proc p on p.oid=b.signature::regprocedure;
select count(*)=3 as three_rpcs_verified from public.match_participation_roles_v1_rpc_backup b join pg_proc p on p.oid=b.signature::regprocedure where md5(pg_get_functiondef(p.oid))=b.installed_digest;
select not has_table_privilege('authenticated','public.match_participation_roles_v1_rpc_backup','SELECT') as backup_private;
rollback;
