begin transaction read only;
select c.relrowsecurity, c.relforcerowsecurity, pg_get_userbyid(c.relowner) as owner
from pg_class c where c.oid='public.team_calendar_events'::regclass;
select policyname,roles,cmd,qual,with_check from pg_policies
where schemaname='public' and tablename='team_calendar_events';
select r.role_name,p.privilege,has_table_privilege(r.role_name,'public.team_calendar_events',p.privilege) as allowed
from (values('anon'),('authenticated')) r(role_name)
cross join (values('SELECT'),('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('REFERENCES'),('TRIGGER')) p(privilege);
select p.oid::regprocedure,p.prosecdef,p.proconfig,
  has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
  has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute
from pg_proc p where p.oid in (
  to_regprocedure('public.lock_team_calendar_scope_v1(uuid)'),
  to_regprocedure('public.save_team_calendar_event_v1(uuid,uuid,integer,jsonb)'),
  to_regprocedure('public.delete_team_calendar_event_v1(uuid,uuid,integer)')
);
do $$
begin
  if not (select relrowsecurity from pg_class where oid='public.team_calendar_events'::regclass)
    or has_table_privilege('anon','public.team_calendar_events','SELECT,INSERT,UPDATE,DELETE')
    or not has_table_privilege('authenticated','public.team_calendar_events','SELECT')
    or has_table_privilege('authenticated','public.team_calendar_events','INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    or has_function_privilege('authenticated','public.lock_team_calendar_scope_v1(uuid)','EXECUTE')
    or has_function_privilege('anon','public.save_team_calendar_event_v1(uuid,uuid,integer,jsonb)','EXECUTE')
    or has_function_privilege('anon','public.delete_team_calendar_event_v1(uuid,uuid,integer)','EXECUTE')
    or not has_function_privilege('authenticated','public.save_team_calendar_event_v1(uuid,uuid,integer,jsonb)','EXECUTE')
    or not has_function_privilege('authenticated','public.delete_team_calendar_event_v1(uuid,uuid,integer)','EXECUTE')
  then raise exception 'Privilegios inesperados en agenda'; end if;
end $$;
rollback;
