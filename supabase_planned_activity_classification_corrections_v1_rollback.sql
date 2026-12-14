-- Reversión de instalación. Se detiene si ya hay correcciones para conservar su auditoría.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
lock table public.planned_session_items in access exclusive mode;
lock table public.planned_session_item_classification_corrections in access exclusive mode;
do $$
begin
  if exists (select 1 from public.planned_session_item_classification_corrections) then
    raise exception 'Ya existen correcciones. Para conservarlas se requiere una reversión compatible con estos datos.';
  end if;
end $$;
drop trigger planned_item_classification_correction_guard on public.planned_session_items;
drop function public.guard_corrected_activity_classification_v1();
drop function public.correct_planned_activity_classification_v1(uuid,uuid,integer,jsonb,jsonb);
drop table public.planned_session_item_classification_corrections;
delete from public.planned_session_delete_fk_manifest_v1
where child_schema = 'public' and child_name = 'planned_session_item_classification_corrections'
  and parent_schema = 'public' and parent_name = 'planned_session_items'
  and child_columns = array['item_id'] and parent_columns = array['id']
  and delete_action = 'c' and update_action = 'a' and is_validated and not is_deferrable;
do $$
begin
  if public.planned_session_delete_contract_v1() is not true then
    raise exception 'La reversión dejaría incompleto el contrato de eliminación';
  end if;
end $$;
notify pgrst, 'reload schema';
commit;
