-- Read-only permission checks. See scripts/ctsReinforcementsPostgres.test.mjs for isolated behavioral tests.
select role_name, signature, has_function_privilege(role_name,signature,'EXECUTE') as allowed
from (values ('anon'),('authenticated'),('service_role')) r(role_name)
cross join (values ('public.set_cts_membership_type_v1(uuid,uuid,text)'),('public.create_own_player_with_membership_v1(uuid,uuid,jsonb,jsonb,jsonb,jsonb,text)'),('public.set_planned_session_reinforcement_v1(uuid,integer,uuid,boolean)'),('public.sync_planned_session_roster_membership_v2(uuid,integer,uuid,boolean)'),('public.get_cts_membership_types_v1(uuid)')) f(signature);
