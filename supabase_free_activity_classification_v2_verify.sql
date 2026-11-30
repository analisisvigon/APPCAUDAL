-- Read-only. Review installed guards BEFORE installation as well as running this after it.
select t.tgname, pg_get_functiondef(t.tgfoid) as installed_definition
from pg_trigger t where t.tgrelid='public.planned_session_items'::regclass and not t.tgisinternal;

select column_name,data_type,is_nullable from information_schema.columns
where table_schema='public' and table_name='planned_session_items' and column_name='statistical_classification';
select
  public.free_activity_classification_valid_v2(null) as accepts_legacy,
  public.free_activity_classification_valid_v2('{}') as accepts_empty,
  public.free_activity_classification_valid_v2('{"task_type":"rondos","game_phase":"offensive","game_moment":"creation"}') as accepts_complete,
  not public.free_activity_classification_valid_v2('{"task_type":"unknown"}') as rejects_unknown_type,
  not public.free_activity_classification_valid_v2('{"game_phase":"defensive","game_moment":"creation"}') as rejects_incompatible_moment,
  not public.free_activity_classification_valid_v2('{"game_moment":"creation"}') as rejects_moment_without_phase,
  not public.free_activity_classification_valid_v2('{"extra":true}') as rejects_extra_keys,
  not public.free_activity_classification_valid_v2('[]') as rejects_array;
select p.proname, has_function_privilege('authenticated',p.oid,'execute') as authenticated_allowed,
  not has_function_privilege('anon',p.oid,'execute') as anon_blocked,
  p.prosecdef, p.proconfig
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in ('can_classify_free_activities_v2','classify_free_activity_v2','save_planned_session_classification_v2');
select kind,count(*) as items,count(statistical_classification) as classified from public.planned_session_items group by kind;
select public.planned_session_delete_contract_v1() as session_delete_contract_still_valid;
select
  has_table_privilege('authenticated','public.planned_session_items','SELECT') as can_read_under_rls,
  not has_column_privilege('authenticated','public.planned_session_items','statistical_classification','UPDATE') as direct_update_blocked;
-- Run authenticated read/write acceptance tests with fictitious activities in an
-- open CTS before rollout. SQL Editor as postgres cannot prove STAFF RLS behavior.

-- Installed function bodies: structural checks, not a concurrent execution test.
with bodies as (
  select lower(pg_get_functiondef('public.classify_free_activity_v2(uuid,uuid,jsonb,jsonb)'::regprocedure)) as edit,
    lower(pg_get_functiondef('public.save_planned_session_classification_v2(jsonb,boolean)'::regprocedure)) as adapter
), locks as (
  select *, strpos(edit,'where c.id=p_cts_id for update of s') as season_lock,
    strpos(edit,'s.club_team_season_id=p_cts_id for update of s') as session_lock,
    strpos(edit,'for share of m') as membership_lock, strpos(edit,'for share of p') as staff_lock,
    strpos(edit,'session_id=v_session for update') as item_lock,
    strpos(adapter,'v_result := public.save_planned_session_03c(') as save03c,
    strpos(adapter,'v_result := public.save_planned_session(') as save03a,
    strpos(adapter,'for update') as first_adapter_lock
  from bodies
)
select season_lock>0 and session_lock>season_lock and membership_lock>session_lock
  and staff_lock>membership_lock and item_lock>staff_lock as classification_lock_order,
  save03c>0 and save03a>0 and first_adapter_lock>greatest(save03a,save03c) as delegates_before_item_lock,
  strpos(adapter,'statistical_classification is not distinct from v_expected')>0 as compares_client_baseline,
  strpos(edit,'v_item.statistical_classification is distinct from p_expected')>0 as independent_cas
from locks;

-- State used by both historical saves and audit hashes. Inspect its definition
-- even on an empty database. Exercise the installed projection for existing rows.
select pg_get_functiondef('public.planned_session_state(uuid)'::regprocedure) as installed_state;
select count(*) as projected_items,
  count(*) filter (where item ?| array['statistical_classification','statistical_classification_expected','updated_at'])
    as unexpected_metadata_in_historical_state
from public.planned_training_sessions s
cross join lateral jsonb_array_elements(public.planned_session_state(s.id)->'slots') sl(slot)
cross join lateral jsonb_array_elements(slot->'items') it(item);
