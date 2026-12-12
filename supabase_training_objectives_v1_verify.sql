-- Solo lectura. Comprobaciones de catálogo PostgreSQL tras instalar.
with catalog_tables as (
  select c.oid, c.relrowsecurity from pg_class c
  where c.oid in ('public.training_objective_families'::regclass, 'public.training_objectives'::regclass)
), public_rpcs as (
  select p.oid, p.prosecdef, p.proconfig from pg_proc p where p.oid in (
    'public.can_read_training_objectives_v1(uuid)'::regprocedure,
    'public.save_training_objective_v1(uuid,text,uuid,integer,text,text,integer,uuid,boolean)'::regprocedure,
    'public.seed_training_objectives_v1(uuid)'::regprocedure
  )
)
select (select count(*) = 2 and bool_and(relrowsecurity) from catalog_tables) as rls_activa,
       (select count(*) = 2 from pg_policy p join catalog_tables t on t.oid = p.polrelid
         where p.polname in ('training_objective_families_read_v1', 'training_objectives_read_v1')
           and p.polcmd = 'r' and p.polroles = array['authenticated'::regrole::oid]
           and pg_get_expr(p.polqual,p.polrelid) in ('can_read_training_objectives_v1(team_id)',
             'public.can_read_training_objectives_v1(team_id)')) as politicas_de_lectura,
       (select bool_and(has_table_privilege('authenticated', oid, 'SELECT')
          and not has_table_privilege('authenticated', oid, 'INSERT,UPDATE,DELETE,TRUNCATE')
          and not has_table_privilege('anon', oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')) from catalog_tables) as acceso_directo,
       (select count(*) = 3 and bool_and(prosecdef and coalesce(proconfig @> array['search_path=pg_catalog'], false)
          and has_function_privilege('authenticated', oid, 'EXECUTE')
          and not has_function_privilege('anon', oid, 'EXECUTE')) from public_rpcs)
          and not has_function_privilege('authenticated', 'public.lock_training_objective_scope_v1(uuid,boolean)', 'EXECUTE') as permisos_rpc,
       public.training_objective_name_key_v1(E'  PRESIÓN\t tras   PÉRDIDA  ') = 'presion tras perdida'
         and public.training_objective_name_key_v1(U&'Posicio\0301n') = 'posicion' as normalizacion_correcta,
       (select count(*) = 2 from pg_constraint where contype = 'u'
         and conrelid in (select oid from catalog_tables)
         and pg_get_constraintdef(oid) = 'UNIQUE (team_id, name_key)') as nombres_unicos,
       exists (select 1 from pg_constraint where contype = 'f' and convalidated
         and conrelid = 'public.training_objectives'::regclass and confrelid = 'public.training_objective_families'::regclass
         and confdeltype = 'r' and pg_get_constraintdef(oid) like 'FOREIGN KEY (family_id, team_id)%') as relacion_estable;

-- Con un equipo sin personalizaciones, después de la carga inicial se esperan
-- 11 familias y 121 objetivos de origen. Sin carga inicial, esta consulta no devuelve filas.
with counts as (
  select team_id, 1 as families, 0 as objectives from public.training_objective_families where seed_key is not null
  union all
  select team_id, 0, 1 from public.training_objectives where seed_key is not null
)
select team_id, sum(families) as familias_con_origen, sum(objectives) as objetivos_con_origen
from counts group by team_id order by team_id;
