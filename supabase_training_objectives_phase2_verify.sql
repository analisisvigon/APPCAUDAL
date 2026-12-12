-- Solo lectura. Los indicadores del primer resultado deben devolver true.
begin read only;
with tables_to_check(oid) as (values
  ('public.training_task_objective_selections'::regclass),
  ('public.planned_session_item_objectives'::regclass)
), api(oid) as (values
  ('public.training_objectives_phase2_scope_v1(uuid)'::regprocedure),
  ('public.save_training_task_objectives_v1(uuid,uuid,timestamptz,jsonb,uuid[],uuid,uuid)'::regprocedure),
  ('public.save_planned_session_objectives_v1(jsonb,boolean,jsonb)'::regprocedure),
  ('public.correct_planned_activity_objectives_v1(uuid,uuid,integer,uuid[],uuid)'::regprocedure)
)
select
  public.planned_session_delete_contract_v1() as contrato_borrado,
  (select count(*) = 2 and bool_and(c.relrowsecurity and
    has_table_privilege('authenticated', c.oid, 'SELECT') and
    not has_table_privilege('authenticated', c.oid, 'INSERT,UPDATE,DELETE,TRUNCATE') and
    not has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE'))
    from tables_to_check t join pg_class c on c.oid=t.oid) as datos_rls_solo_lectura,
  (select count(*) = 2 and bool_and(polcmd = 'r' and
    polroles = array['authenticated'::regrole::oid]) from pg_policy
    where polrelid in (select oid from tables_to_check)) as politicas_select,
  (select count(*) = 4 and bool_and(p.prosecdef and p.proconfig @> array['search_path=pg_catalog']
    and p.proowner = 'postgres'::regrole and has_function_privilege('authenticated', p.oid, 'EXECUTE')
    and not has_function_privilege('anon', p.oid, 'EXECUTE'))
    from api a join pg_proc p on a.oid = p.oid) as rpc_privilegios,
  not has_function_privilege('authenticated', 'public.capture_training_objectives_v2(uuid,uuid[],uuid,jsonb)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'public.lock_training_objective_session_scope_v2(uuid,uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.capture_training_objectives_v2(uuid,uuid[],uuid,jsonb)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.lock_training_objective_session_scope_v2(uuid,uuid)', 'EXECUTE') as auxiliares_privados,
  (select count(*) = 1 from public.planned_session_delete_fk_manifest_v1 m
    where (m.child_schema,m.child_name,m.parent_schema,m.parent_name) =
      ('public','planned_session_item_objectives','public','planned_session_items')
      and m.child_columns = array['item_id'] and m.parent_columns = array['id']
      and m.delete_action = 'c' and m.update_action = 'a' and m.is_validated and not m.is_deferrable
  ) as fk_registrada,
  (select count(*) = 1 from pg_attribute
    where attrelid = 'public.planned_session_item_objectives'::regclass
      and attname = 'effective_selection' and attgenerated = 's' and not attisdropped) as fuente_efectiva;

-- Contadores de integridad, sin revelar contenido personal. Cero es válido al instalar.
select count(*) as actividades_con_registro,
  count(*) filter (where correction is not null) as actividades_corregidas,
  count(*) filter (where correction = '[]'::jsonb) as correcciones_vacias,
  count(*) filter (where effective_selection is distinct from coalesce(correction, original_selection)
    or revision <> jsonb_array_length(correction_history)) as inconsistencias
from public.planned_session_item_objectives;
rollback;
