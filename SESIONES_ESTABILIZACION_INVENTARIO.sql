-- Solo catálogo. No consulta datos personales ni ejecuta funciones de negocio.
select p.oid::regprocedure as funcion,p.prosecdef,p.proconfig,p.proacl,
 pg_get_userbyid(p.proowner) as propietario,pg_get_functiondef(p.oid) as definicion
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.prokind in ('f','p') and (
 p.proname like '%planned%session%' or p.proname like 'planned_library%'
 or p.proname like 'planned_editor_payload%' or p.proname like 'training_task_authorized%'
 or p.proname='training_task_player_distribution_valid'
 or p.proname in ('can_read_club_team_season','can_write_club_team_season'))
order by p.oid::regprocedure::text;

select c.relname as tabla,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid) as definicion,
 pg_get_functiondef(t.tgfoid) as funcion
from pg_trigger t join pg_class c on c.oid=t.tgrelid
join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and not t.tgisinternal and
 (c.relname like 'planned_session%' or c.relname='planned_training_sessions'
  or c.relname in ('training_tasks','training_task_media'))
order by c.relname,t.tgname;

select table_name,column_name,data_type,is_nullable,column_default
from information_schema.columns where table_schema='public'
 and (table_name like 'planned_session%' or table_name='planned_training_sessions'
 or table_name in ('training_tasks','training_task_media','training_task_library_links'))
order by table_name,ordinal_position;

select c.conrelid::regclass as tabla,c.conname,c.confrelid::regclass as destino,
 pg_get_constraintdef(c.oid) as definicion
from pg_constraint c join pg_class r on r.oid=c.conrelid
join pg_namespace n on n.oid=r.relnamespace
where n.nspname='public' and (
 r.relname like 'planned_session%' or r.relname='planned_training_sessions'
 or c.confrelid in (select oid from pg_class where relname like 'planned_session%'
   or relname='planned_training_sessions'))
order by c.conrelid::regclass::text,c.conname;

select schemaname,tablename,indexname,indexdef from pg_indexes
where schemaname='public' and
 (tablename like 'planned_session%' or tablename='planned_training_sessions');
select schemaname,tablename,policyname,roles,cmd,qual,with_check from pg_policies
where (schemaname='storage' and tablename='objects')
 or (schemaname='public' and (tablename like 'planned_session%'
 or tablename in ('planned_training_sessions','training_tasks','training_task_media','training_task_library_links')));
select c.relname,c.relrowsecurity,c.relforcerowsecurity,c.relacl
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and
 (c.relname like 'planned_session%' or c.relname='planned_training_sessions');
select id,name,public,file_size_limit,allowed_mime_types from storage.buckets
where id in ('training-task-files','planned-session-activity-images','planned-session-library-files','escudos');
