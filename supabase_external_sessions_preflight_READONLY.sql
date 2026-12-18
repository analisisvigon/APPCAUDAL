-- Diagnóstico de solo lectura. Revisar antes de instalar.
select to_regclass('public.external_training_sessions') as existing_table;
select to_regprocedure('auth.uid()') as auth_uid;
select rolname from pg_roles where rolname in ('anon','authenticated');
select table_name, grantee, privilege_type from information_schema.role_table_grants where table_schema='public' and table_name='external_training_sessions';
-- Contratos existentes utilizados únicamente al reutilizar actividades o crear borradores propios.
select contract.name, exists (
  select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname=contract.name
) as installed
from (values
  ('can_write_club_team_season'),
  ('create_planned_session_draft'),
  ('save_planned_session_classification_v2'),
  ('save_planned_session_mc_v4'),
  ('save_planned_session_exercise_dimensions_v12'),
  ('save_planned_session_free_video_links_v1'),
  ('create_shared_training_task_v1'),
  ('save_training_task_objectives_v1')
) as contract(name);
