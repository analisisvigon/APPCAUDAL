select membership_type,count(*) from public.club_team_season_players group by 1;
select has_function_privilege('authenticated','public.set_planned_session_reinforcement_v1(uuid,integer,uuid,boolean)','EXECUTE') as authenticated_allowed, not has_function_privilege('anon','public.set_planned_session_reinforcement_v1(uuid,integer,uuid,boolean)','EXECUTE') as anon_denied;
select pg_get_functiondef('public.sync_planned_session_roster_v1(uuid,integer)'::regprocedure);
