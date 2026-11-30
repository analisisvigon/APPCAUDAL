-- Solo lectura. Compartir resultados completos sin credenciales ni URLs firmadas.
-- Registrar especialmente el validador que ahora acepta 43/43 tareas.
select p.oid::regprocedure as funcion,pg_get_userbyid(p.proowner) as propietario,
 p.prosecdef,p.proconfig,p.proacl,pg_get_functiondef(p.oid) as definicion
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.prokind='f' and (
 p.proname like 'planned_editor_payload_snapshot_safe%'
 or p.proname in ('planned_library_snapshot','save_planned_session_03c',
 'guard_planned_session_activity_image','planned_session_activity_image_path_matches',
 'planned_session_delete_contract_v1','delete_planned_session_v1',
 'can_delete_planned_session_activity_storage','can_manage_planned_session_activity_cleanup',
 'list_planned_session_activity_cleanup_v1','confirm_planned_session_activity_cleanup_v1',
 'training_task_authorized','training_task_player_distribution_valid'))
order by p.oid::regprocedure::text;
select policyname,roles,cmd,qual,with_check from pg_policies
where schemaname='storage' and tablename='objects';
select c.conrelid::regclass as tabla,c.conname,pg_get_constraintdef(c.oid) as definicion
from pg_constraint c where c.conrelid in
 ('public.planned_session_activity_images'::regclass,'public.planned_session_items'::regclass);
select t.tgrelid::regclass as tabla,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid) as definicion
from pg_trigger t where not t.tgisinternal and t.tgrelid in
 ('public.planned_session_activity_images'::regclass,'public.planned_session_items'::regclass);
