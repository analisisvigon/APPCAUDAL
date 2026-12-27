-- Refuse rollback after feature use to preserve classification and session selections.
begin;
lock table public.club_team_season_players in access exclusive mode;
do $$ declare original text; begin
 if exists(select 1 from public.club_team_season_players where membership_type<>'regular') or exists(select 1 from public.planned_session_audit_events where metadata->>'operation'='reinforcement_selection') then raise exception 'Rollback blocked: existing reinforcement memberships'; end if;
 select definition into strict original from public.cts_reinforcements_rollback_v1; execute original;
end $$;
drop function public.set_planned_session_reinforcement_v1(uuid,integer,uuid,boolean);
drop function public.sync_planned_session_roster_membership_v2(uuid,integer,uuid,boolean);
drop function public.create_own_player_with_membership_v1(uuid,uuid,jsonb,jsonb,jsonb,jsonb,text);
drop function public.set_cts_membership_type_v1(uuid,uuid,text);
drop function public.get_cts_membership_types_v1(uuid);
alter table public.club_team_season_players drop column membership_type;
drop table public.cts_reinforcements_rollback_v1;
commit;
