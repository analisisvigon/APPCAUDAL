-- Read-only preflight
select to_regprocedure('public.sync_planned_session_roster_v1(uuid,integer)'),to_regprocedure('public.create_own_player_atomic_v2(uuid,uuid,jsonb,jsonb,jsonb,jsonb)'),to_regprocedure('public.planned_session_04b_lock(uuid,integer)');
select club_team_season_id,player_id,count(*) from public.club_team_season_players where voided_at is null and not has_departed and left_on is null group by 1,2 having count(*)>1;
select pg_get_functiondef('public.sync_planned_session_roster_v1(uuid,integer)'::regprocedure);
