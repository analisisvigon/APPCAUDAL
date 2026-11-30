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
