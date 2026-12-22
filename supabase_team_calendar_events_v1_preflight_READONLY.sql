begin transaction read only;
select current_setting('server_encoding') as encoding,
  to_regclass('public.team_calendar_events') as existing_calendar,
  to_regclass('public.club_team_seasons') as cts,
  to_regclass('public.club_team_season_permissions') as permissions,
  to_regclass('public.operational_cts_v1') as operational_scope;
select p.oid::regprocedure as helper, p.proargnames, p.prosecdef, p.provolatile,
  has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,
  has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
  pg_get_functiondef(p.oid) as installed_definition
from pg_proc p where p.oid in (
  to_regprocedure('public.can_read_club_team_season(uuid)'),
  to_regprocedure('public.can_write_club_team_season(uuid)')
);
select table_name,column_name,data_type from information_schema.columns
where table_schema='public' and table_name in ('club_memberships','club_team_seasons',
  'club_seasons','club_team_season_permissions','planned_training_sessions','planned_session_realizations')
order by table_name,ordinal_position;
select schemaname,tablename,policyname,roles,cmd,qual,with_check from pg_policies
where schemaname='public' and tablename in ('club_memberships','club_team_seasons','club_seasons');
rollback;
