-- Solo lectura. Compartir los resultados antes de instalar V5.
select p.oid::regprocedure as funcion, pg_get_functiondef(p.oid) as definicion
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public'
 and (p.proname in ('guard_planned_session_mc_v4','save_planned_session_mc_v4')
      or p.prosrc ilike '%mc_number%')
order by p.oid::regprocedure::text;
select t.tgname, t.tgenabled, pg_get_triggerdef(t.oid) as definicion
from pg_trigger t where t.tgrelid='public.planned_training_sessions'::regclass and not t.tgisinternal;
select c.conname, pg_get_constraintdef(c.oid) as definicion
from pg_constraint c where c.conrelid='public.planned_training_sessions'::regclass;
select indexname,indexdef from pg_indexes
where schemaname='public' and tablename='planned_training_sessions';
select schemaname,viewname,definition from pg_views
where schemaname='public' and definition ilike '%mc_number%';
select schemaname,tablename,policyname,qual,with_check from pg_policies
where schemaname='public' and
 (coalesce(qual,'') ilike '%mc_number%' or coalesce(with_check,'') ilike '%mc_number%');
select id,club_team_season_id,session_date,session_number,mc_number,revision
from public.planned_training_sessions
where club_team_season_id='961970c8-0fcf-4c45-94d6-787647619c61'
order by session_date,id;
