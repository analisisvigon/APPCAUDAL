begin read only;
select public.planned_session_delete_contract_v1() as contrato_borrado,
  to_regclass('public.planned_session_item_classification_corrections') is null as tabla_pendiente,
  to_regprocedure('public.lock_training_objective_session_scope_v2(uuid,uuid)') is not null as bloqueo_objetivos_disponible,
  to_regprocedure('public.training_objectives_phase2_scope_v1(uuid)') is not null as permisos_objetivos_disponibles,
  public.free_activity_classification_valid_v2('{"reviewed":true}'::jsonb) as validador_disponible,
  (select count(*) = 2 from pg_attribute where attrelid = 'public.planned_training_sessions'::regclass
   and attname in ('cancelled_at', 'retired_at') and not attisdropped) as ciclo_de_vida_disponible;
rollback;
