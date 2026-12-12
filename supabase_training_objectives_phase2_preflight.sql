-- Solo lectura. La primera consulta debe devolver todos los indicadores en true.
begin read only;
select
  to_regclass('public.training_objectives') is not null
    and to_regclass('public.training_objective_families') is not null as catalogo_instalado,
  to_regprocedure('public.lock_training_objective_scope_v1(uuid,boolean)') is not null
    and to_regprocedure('public.can_read_training_objectives_v1(uuid)') is not null as permisos_catalogo,
  to_regprocedure('public.create_shared_training_task_v1(uuid,uuid,jsonb)') is not null
    and to_regprocedure('public.training_task_authorized(uuid,text)') is not null as biblioteca,
  to_regprocedure('public.save_planned_session_classification_v2(jsonb,boolean)') is not null
    and to_regclass('public.planned_session_realizations') is not null as sesiones,
  to_regclass('public.planned_session_delete_fk_manifest_v1') is not null
    and to_regprocedure('public.planned_session_delete_contract_v1()') is not null as contrato_de_borrado_instalado,
  to_regclass('public.planned_session_item_objectives') is null
    and to_regclass('public.training_task_objective_selections') is null as fase_2_pendiente;

-- Ejecutar este bloque solo si contrato_de_borrado_instalado es true.
select public.planned_session_delete_contract_v1() as contrato_de_borrado_valido;

-- Contrastar los contratos reales de autorización y bloqueo de sesión.
select p.oid::regprocedure as contrato, pg_get_functiondef(p.oid) as definicion
from pg_proc p
where p.oid in (
  to_regprocedure('public.lock_training_objective_scope_v1(uuid,boolean)'),
  to_regprocedure('public.create_shared_training_task_v1(uuid,uuid,jsonb)'),
  to_regprocedure('public.save_planned_session_classification_v2(jsonb,boolean)')
) order by p.proname;
rollback;
