-- Retirada de Fase 2 antes de empezar a registrar objetivos. Conserva Fase 1.
-- Con datos, retirar primero el frontend y mantener las tablas hasta acordar su exportación.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
lock table public.training_task_objective_selections, public.planned_session_item_objectives in access exclusive mode;

do $$
begin
  if exists (select 1 from public.training_task_objective_selections)
     or exists (select 1 from public.planned_session_item_objectives) then
    raise exception 'La Fase 2 contiene selecciones o correcciones. Se conserva la información.';
  end if;
  if public.planned_session_delete_contract_v1() is not true then
    raise exception 'Comprueba el contrato de eliminación antes de revertir';
  end if;
end $$;

drop function public.training_objectives_phase2_scope_v1(uuid);
drop function public.correct_planned_activity_objectives_v1(uuid,uuid,integer,uuid[],uuid);
drop function public.save_planned_session_objectives_v1(jsonb,boolean,jsonb);
drop function public.save_training_task_objectives_v1(uuid,uuid,timestamptz,jsonb,uuid[],uuid,uuid);
drop function public.lock_training_objective_session_scope_v2(uuid,uuid);
drop function public.capture_training_objectives_v2(uuid,uuid[],uuid,jsonb);
drop table public.planned_session_item_objectives;
drop table public.training_task_objective_selections;

delete from public.planned_session_delete_fk_manifest_v1 m where
  (m.child_schema,m.child_name,m.parent_schema,m.parent_name) =
  ('public','planned_session_item_objectives','public','planned_session_items')
  and m.child_columns = array['item_id'] and m.parent_columns = array['id']
  and m.delete_action = 'c' and m.update_action = 'a' and m.is_validated and not m.is_deferrable;
do $$
begin
  if public.planned_session_delete_contract_v1() is not true then
    raise exception 'La reversión no conserva el contrato de eliminación';
  end if;
end $$;
notify pgrst, 'reload schema';
commit;
