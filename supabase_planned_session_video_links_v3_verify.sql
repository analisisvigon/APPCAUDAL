-- Verificador de solo lectura. No modifica tablas, funciones ni datos.
with expected(name, present) as (
  values
    ('planned_session_free_video_links', to_regclass('public.planned_session_free_video_links') is not null),
    ('planned_session_library_video_links_ready_v3', to_regprocedure('public.planned_session_library_video_links_ready_v3()') is not null),
    ('save_planned_session_library_video_links_v3', to_regprocedure('public.save_planned_session_library_video_links_v3(uuid,uuid,integer,jsonb)') is not null),
    ('planned_session_free_video_links_ready_v1', to_regprocedure('public.planned_session_free_video_links_ready_v1()') is not null),
    ('save_planned_session_free_video_links_v1', to_regprocedure('public.save_planned_session_free_video_links_v1(uuid,uuid,integer,jsonb)') is not null)
)
select name, present from expected order by name;

select c.relname as table_name, c.relrowsecurity as rls_enabled,
  has_table_privilege('anon', c.oid, 'select,insert,update,delete') as anon_table_access,
  has_table_privilege('authenticated', c.oid, 'select,insert,update,delete') as authenticated_table_access
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname='planned_session_free_video_links';

select p.oid::regprocedure as function_name,
  has_function_privilege('anon', p.oid, 'execute') as anon_execute,
  has_function_privilege('authenticated', p.oid, 'execute') as authenticated_execute,
  p.prosecdef as security_definer
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in (
  'planned_session_library_video_links_ready_v3',
  'save_planned_session_library_video_links_v3',
  'planned_session_free_video_links_ready_v1',
  'save_planned_session_free_video_links_v1'
) order by 1;

select conrelid::regclass as table_name, conname, pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid='public.planned_session_free_video_links'::regclass
order by conname;
