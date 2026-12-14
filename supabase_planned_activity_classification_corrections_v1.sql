-- Correcciones metodológicas de actividades realizadas, separadas del snapshot.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if to_regprocedure('public.lock_training_objective_session_scope_v2(uuid,uuid)') is null
     or to_regprocedure('public.training_objectives_phase2_scope_v1(uuid)') is null
     or public.free_activity_classification_valid_v2('{"reviewed":true}'::jsonb) is not true
     or public.planned_session_delete_contract_v1() is not true then
    raise exception 'Faltan los contratos verificados de objetivos, clasificación o eliminación';
  end if;
end $$;

create table public.planned_session_item_classification_corrections (
  item_id uuid primary key references public.planned_session_items(id) on delete cascade,
  original_classification jsonb not null check (jsonb_typeof(original_classification) = 'object'),
  correction jsonb not null check (public.free_activity_classification_valid_v2(correction)),
  revision integer not null check (revision > 0),
  correction_history jsonb not null check (jsonb_typeof(correction_history) = 'array'
    and jsonb_array_length(correction_history) = revision)
);

alter table public.planned_session_item_classification_corrections enable row level security;
revoke all on public.planned_session_item_classification_corrections from public, anon, authenticated;
grant select on public.planned_session_item_classification_corrections to authenticated;

create policy planned_activity_classification_corrections_read
on public.planned_session_item_classification_corrections for select to authenticated using (exists (
  select 1 from public.planned_session_items i
  join public.planned_training_sessions s on s.id = i.session_id
  where i.id = item_id and public.can_read_club_team_season(s.club_team_season_id)
));

create function public.correct_planned_activity_classification_v1(
  p_cts_id uuid, p_item_id uuid, p_expected_revision integer, p_value jsonb, p_expected_base jsonb
)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  v_session uuid;
  v_item public.planned_session_items%rowtype;
  v_saved public.planned_session_item_classification_corrections%rowtype;
  v_source jsonb;
  v_original jsonb;
begin
  if auth.uid() is null or p_cts_id is null or p_item_id is null then
    raise exception 'Clasificación no autorizada' using errcode = '42501';
  end if;
  select i.session_id into v_session
  from public.planned_session_items i
  join public.planned_training_sessions s on s.id = i.session_id
  where i.id = p_item_id and s.club_team_season_id = p_cts_id;
  -- Contrato de Objetivos. Bloquea temporada, membresía y permiso del STAFF.
  perform public.lock_training_objective_session_scope_v2(v_session, p_cts_id);
  perform 1 from public.planned_training_sessions s
  where s.id = v_session and s.club_team_season_id = p_cts_id and s.planning_state = 'confirmed'
    and s.cancelled_at is null and s.retired_at is null for update;
  if not found or not exists (
    select 1 from public.planned_session_realizations r where r.session_id = v_session
  ) then
    raise exception 'Solo se corrigen actividades de sesiones realizadas' using errcode = '42501';
  end if;
  select * into v_item from public.planned_session_items i
  where i.id = p_item_id and i.session_id = v_session and i.kind in ('free', 'library_task') for update;
  if not found then
    raise exception 'La actividad ya no pertenece a la sesión' using errcode = '42501';
  end if;

  select * into v_saved from public.planned_session_item_classification_corrections where item_id = p_item_id;
  if p_expected_revision is distinct from coalesce(v_saved.revision, 0)
    or (v_saved.revision is null and v_item.kind = 'free' and v_item.statistical_classification is distinct from p_expected_base) then
    raise exception 'La clasificación cambió. Actualiza antes de corregir.' using errcode = 'PT409';
  end if;
  if p_value is null or not (p_value ?& array['task_type', 'game_phase', 'game_moment'])
     or public.free_activity_classification_valid_v2(p_value) is not true then
    raise exception 'Tipología, fase o momento incompatibles' using errcode = '22023';
  end if;

  v_source := case when v_item.kind = 'free' then v_item.statistical_classification else v_item.task_snapshot->'source' end;
  v_original := jsonb_build_object('task_type', v_source->'task_type', 'game_phase', v_source->'game_phase',
    'game_moment', v_source->'game_moment') || case when v_item.kind = 'free' and v_source ? 'reviewed'
      then jsonb_build_object('reviewed', v_source->'reviewed') else '{}'::jsonb end;
  insert into public.planned_session_item_classification_corrections
    (item_id, original_classification, correction, revision, correction_history)
  values (p_item_id, coalesce(v_saved.original_classification, v_original), p_value,
    p_expected_revision + 1, coalesce(v_saved.correction_history, '[]'::jsonb) || jsonb_build_array(
      jsonb_build_object('actor', auth.uid(), 'at', clock_timestamp(), 'previous', v_saved.correction,
                         'value', p_value, 'revision', p_expected_revision + 1)))
  on conflict (item_id) do update set correction = excluded.correction, revision = excluded.revision,
    correction_history = excluded.correction_history
  returning * into v_saved;
  return jsonb_build_object('item_id', v_saved.item_id, 'correction', v_saved.correction, 'revision', v_saved.revision);
end $$;

-- Una pestaña con V2 antiguo no puede informar de un cambio que la corrección oculta.
create function public.guard_corrected_activity_classification_v1()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  if exists (select 1 from public.planned_session_item_classification_corrections where item_id = old.id) then
    raise exception 'Esta clasificación tiene una corrección posterior. Actualiza NEXO CLUB antes de editar.' using errcode = 'PT409';
  end if;
  return new;
end $$;

alter function public.correct_planned_activity_classification_v1(uuid,uuid,integer,jsonb,jsonb) owner to postgres;
alter function public.guard_corrected_activity_classification_v1() owner to postgres;
revoke all on function public.correct_planned_activity_classification_v1(uuid,uuid,integer,jsonb,jsonb),
  public.guard_corrected_activity_classification_v1() from public, anon, authenticated;
grant execute on function public.correct_planned_activity_classification_v1(uuid,uuid,integer,jsonb,jsonb) to authenticated;

create trigger planned_item_classification_correction_guard
before update of statistical_classification on public.planned_session_items
for each row when (old.statistical_classification is distinct from new.statistical_classification)
execute function public.guard_corrected_activity_classification_v1();

insert into public.planned_session_delete_fk_manifest_v1 (
  child_schema,child_name,parent_schema,parent_name,child_columns,parent_columns,
  delete_action,update_action,is_validated,is_deferrable
) values (
  'public','planned_session_item_classification_corrections','public','planned_session_items',
  array['item_id'],array['id'],'c','a',true,false
);
do $$
begin
  if public.planned_session_delete_contract_v1() is not true then
    raise exception 'El contrato de eliminación no incluye correctamente las correcciones';
  end if;
end $$;
notify pgrst, 'reload schema';
commit;
