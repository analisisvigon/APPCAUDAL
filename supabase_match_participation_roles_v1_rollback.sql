-- Restore the exact installed definitions only if they still match this migration.
begin;
set local lock_timeout='5s';
select pg_advisory_xact_lock(hashtextextended('nexo:match_participation_roles_v1',0));
do $$ declare b record; p pg_proc%rowtype; begin
  if current_user<>'postgres' or auth.uid() is not null then raise exception 'Execute as postgres without application JWT'; end if;
  if (select count(*) from public.match_participation_roles_v1_rpc_backup)<>3 then raise exception 'Incomplete RPC backup'; end if;
  for b in select * from public.match_participation_roles_v1_rpc_backup loop
    select * into strict p from pg_proc where oid=b.signature::regprocedure;
    if md5(pg_get_functiondef(p.oid))<>b.installed_digest or p.proowner<>b.owner_oid or p.proacl is distinct from b.acl or p.prosecdef<>b.security_definer or p.proconfig is distinct from b.settings or p.provolatile<>b.volatility then raise exception 'RPC changed after installation: %',b.signature; end if;
  end loop;
  for b in select * from public.match_participation_roles_v1_rpc_backup loop execute b.original_definition; end loop;
end $$;
drop table public.match_participation_roles_v1_rpc_backup;
commit;
