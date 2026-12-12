-- NEXO CLUB · Objetivos de entrenamiento V1, fase 2.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if to_regprocedure('public.lock_training_objective_scope_v1(uuid,boolean)') is null
     or to_regprocedure('public.save_planned_session_classification_v2(jsonb,boolean)') is null
     or to_regprocedure('public.create_shared_training_task_v1(uuid,uuid,jsonb)') is null
     or to_regprocedure('public.planned_session_delete_contract_v1()') is null
     or to_regclass('public.planned_session_delete_fk_manifest_v1') is null then
    raise exception 'Faltan contratos requeridos por Objetivos fase 2';
  end if;
  if public.planned_session_delete_contract_v1() is not true then
    raise exception 'El contrato de eliminación de sesiones ya estaba incompleto';
  end if;
end $$;

create table public.training_task_objective_selections (
  task_id uuid not null references public.training_tasks(id) on delete cascade,
  team_id uuid not null references public.club_teams(id),
  selection jsonb not null check (jsonb_typeof(selection) = 'array'),
  primary key (task_id, team_id)
);

create table public.planned_session_item_objectives (
  item_id uuid primary key references public.planned_session_items(id) on delete cascade,
  original_selection jsonb not null check (jsonb_typeof(original_selection) = 'array'),
  correction jsonb check (jsonb_typeof(correction) = 'array'),
  revision integer not null default 0 check (revision >= 0),
  correction_history jsonb not null default '[]' check (jsonb_typeof(correction_history) = 'array'),
  effective_selection jsonb generated always as (coalesce(correction, original_selection)) stored,
  check ((revision = 0) = (correction is null)),
  check (jsonb_array_length(correction_history) = revision)
);

alter table public.training_task_objective_selections enable row level security;
alter table public.planned_session_item_objectives enable row level security;
revoke all on public.training_task_objective_selections, public.planned_session_item_objectives
  from public, anon, authenticated;
grant select on public.training_task_objective_selections, public.planned_session_item_objectives
  to authenticated;

create policy task_objectives_read on public.training_task_objective_selections
  for select to authenticated using (
    public.can_read_training_objectives_v1(team_id)
    and public.training_task_authorized(task_id, 'read')
  );
create policy session_item_objectives_read on public.planned_session_item_objectives
  for select to authenticated using (exists (
    select 1 from public.planned_session_items i
    join public.planned_training_sessions s on s.id = i.session_id
    where i.id = item_id and public.can_read_club_team_season(s.club_team_season_id)
  ));

create function public.capture_training_objectives_v2(
  p_team uuid, p_ids uuid[], p_primary uuid, p_previous jsonb
)
returns jsonb language plpgsql set search_path = pg_catalog as $$
declare v_result jsonb;
begin
  if p_ids is null or array_position(p_ids, null) is not null
     or cardinality(p_ids) <> (select count(distinct id) from unnest(p_ids) as u(id))
     or (p_primary is not null and not (p_primary = any(p_ids))) then
    raise exception 'Selección de objetivos no válida' using errcode = '22023';
  end if;

  perform 1 from public.training_objective_families f
  where f.team_id = p_team and exists (
    select 1 from public.training_objectives o
    where o.team_id = p_team and o.family_id = f.id and o.id = any(p_ids)
  ) order by f.id for share;
  perform 1 from public.training_objectives o
  where o.team_id = p_team and o.id = any(p_ids) order by o.id for share;
  select coalesce(jsonb_agg(
    (case when previous.entry is not null then previous.entry else jsonb_build_object(
      'id', o.id, 'name', o.name, 'family_id', f.id, 'family_name', f.name
    ) end) || jsonb_build_object('primary', o.id is not distinct from p_primary)
    order by wanted.ordinal_no), '[]'::jsonb)
  into v_result
  from unnest(p_ids) with ordinality as wanted(id, ordinal_no)
  join public.training_objectives o on o.id = wanted.id and o.team_id = p_team
  join public.training_objective_families f on f.id = o.family_id and f.team_id = p_team
  left join lateral (
    select entry from jsonb_array_elements(coalesce(p_previous, '[]'::jsonb)) entry
    where entry->>'id' = o.id::text
  ) previous on true
  where (o.archived_at is null and f.archived_at is null) or previous.entry is not null;
  if jsonb_array_length(v_result) <> cardinality(p_ids) then
    raise exception 'Hay objetivos archivados o ajenos a este equipo' using errcode = '22023';
  end if;
  return v_result;
end $$;

create function public.save_training_task_objectives_v1(
  p_cts_id uuid, p_task_id uuid, p_expected_updated_at timestamptz, p_task_payload jsonb,
  p_objective_ids uuid[], p_primary uuid, p_duplicate_from uuid default null
)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  v_team uuid := public.lock_training_objective_scope_v1(p_cts_id, false);
  v_club uuid;
  v_task public.training_tasks%rowtype;
  v_saved jsonb;
  v_previous jsonb;
  v_selection jsonb;
  v_columns text;
  v_values text;
begin
  select club_id into strict v_club from public.club_team_seasons where id = p_cts_id;
  if p_task_id is null or jsonb_typeof(p_task_payload) is distinct from 'object' or exists (
    select 1 from jsonb_object_keys(p_task_payload) k where k <> all (array[
      'name','task_code','description','objective','task_type','players_spec','players_min','players_max',
      'player_distribution','duration_minutes','series_count','minutes_per_series','space_width_m',
      'space_length_m','material','technical_content','tactical_content','exercise_rules',
      'tactical_content_offensive','tactical_content_defensive','game_phase','game_moment',
      'observations','stage_keys','variants','preview_path','attachment_path','attachment_name',
      'attachment_mime','attachment_size','editor_payload'
    ])
  ) or p_task_payload = '{}'::jsonb then
    raise exception 'Datos de tarea no admitidos' using errcode = '22023';
  end if;
  if p_expected_updated_at is null then
    if p_duplicate_from is not null then
      if not exists (select 1 from public.training_tasks t
          where t.id = p_duplicate_from and t.club_id = v_club)
         or public.training_task_authorized(p_duplicate_from, 'read') is not true then
        raise exception 'Tarea de origen no autorizada' using errcode = '42501';
      end if;
      select selection into v_previous from public.training_task_objective_selections
      where task_id = p_duplicate_from and team_id = v_team;
      -- Copiar la selección acreditada, incluidos objetivos archivados, desde su origen.
      v_selection := coalesce(v_previous, '[]'::jsonb);
    end if;
    v_saved := public.create_shared_training_task_v1(p_cts_id, p_task_id, p_task_payload);
  else
    if p_duplicate_from is not null then
      raise exception 'Origen de duplicación no válido' using errcode = '22023';
    end if;
    select * into v_task from public.training_tasks t
    where t.id = p_task_id and t.club_id = v_club and t.author_user_id = auth.uid()
    for update;
    if not found or public.training_task_authorized(p_task_id, 'write') is not true then
      raise exception 'Tarea no autorizada para edición' using errcode = '42501';
    end if;
    if v_task.updated_at is distinct from p_expected_updated_at then
      raise exception 'La tarea cambió. Recarga antes de guardar.' using errcode = 'PT409';
    end if;
    select selection into v_previous from public.training_task_objective_selections
    where task_id = p_task_id and team_id = v_team;
    -- Solo las claves enumeradas arriba se interpolan como identificadores.
    select string_agg(format('%I', k), ',' order by k), string_agg(format('r.%I', k), ',' order by k)
      into v_columns, v_values from jsonb_object_keys(p_task_payload) k;
    execute format('update public.training_tasks t set (%s) =
      (select %s from jsonb_populate_record(null::public.training_tasks, $1) r)
      where t.id = $2 returning to_jsonb(t)', v_columns, v_values)
      into v_saved using p_task_payload, p_task_id;
  end if;
  v_selection := coalesce(v_selection,
    public.capture_training_objectives_v2(v_team, p_objective_ids, p_primary, v_previous));
  if v_selection <> '[]'::jsonb then
    insert into public.training_task_objective_selections (task_id, team_id, selection)
    values (p_task_id, v_team, v_selection)
    on conflict (task_id, team_id) do update set selection = excluded.selection;
  else
    delete from public.training_task_objective_selections where task_id = p_task_id and team_id = v_team;
  end if;
  return v_saved || jsonb_build_object('objective_entries', v_selection);
end $$;

-- Las RPC de sesiones adquieren primero el bloqueo exclusivo de temporada.
create function public.lock_training_objective_session_scope_v2(p_session_id uuid, p_cts_id uuid)
returns uuid language plpgsql set search_path = pg_catalog as $$
declare v_cts uuid;
begin
  select s.club_team_season_id into v_cts
  from public.planned_training_sessions s
  join public.club_team_seasons c on c.id = s.club_team_season_id
  join public.club_seasons season on season.id = c.season_id
  where s.id = p_session_id and (p_cts_id is null or s.club_team_season_id = p_cts_id)
    and public.can_write_club_team_season(c.id)
  for update of season;
  if not found then
    raise exception 'Sesión o temporada sin permiso de escritura' using errcode = '42501';
  end if;
  return public.lock_training_objective_scope_v1(v_cts, false);
end $$;

create function public.save_planned_session_objectives_v1(
  p_payload jsonb, p_use_03c boolean, p_changes jsonb
)
returns integer language plpgsql security definer set search_path = pg_catalog as $$
declare
  v_session uuid := (p_payload->>'p_session_id')::uuid;
  v_team uuid := public.lock_training_objective_session_scope_v2(v_session, null);
  v_revision integer;
  v_item uuid;
  v_selection jsonb;
  v_change record;
begin
  if jsonb_typeof(p_changes) is distinct from 'array' or
     jsonb_array_length(p_changes) <> (
       select count(distinct c->>'item_id') from jsonb_array_elements(p_changes) c
     ) then
    raise exception 'Actividades duplicadas o no válidas para objetivos' using errcode = '22023';
  end if;
  v_revision := public.save_planned_session_classification_v2(p_payload, p_use_03c);
  if exists (select 1 from public.planned_session_realizations r where r.session_id = v_session) then
    raise exception 'Los objetivos originales de una sesión realizada se conservan' using errcode = '42501';
  end if;

  -- 03C ya validó el origen y conservó su UUID en el snapshot.
  insert into public.planned_session_item_objectives (item_id, original_selection)
  select i.id, t.selection
  from jsonb_array_elements(p_payload->'p_slots') sl
  cross join lateral jsonb_array_elements(sl->'items') candidate
  join public.planned_session_items i on i.id = (candidate->>'id')::uuid and i.session_id = v_session
    and i.kind = 'library_task' and i.source_task_uuid_snapshot = (candidate->>'source_task_id')::uuid
  join public.training_task_objective_selections t on t.task_id = i.source_task_uuid_snapshot and t.team_id = v_team
  on conflict (item_id) do nothing;

  for v_change in select * from jsonb_to_recordset(p_changes)
    as change(item_id uuid, objective_ids uuid[], primary_id uuid)
  loop
    select i.id into v_item from public.planned_session_items i
    where i.id = v_change.item_id and i.session_id = v_session and i.kind in ('free', 'library_task');
    if not found then
      raise exception 'La actividad no pertenece a la sesión' using errcode = '22023';
    end if;
    select original_selection into v_selection from public.planned_session_item_objectives where item_id = v_item;
    v_selection := public.capture_training_objectives_v2(v_team, v_change.objective_ids, v_change.primary_id, v_selection);
    insert into public.planned_session_item_objectives (item_id, original_selection)
    values (v_item, v_selection)
    on conflict (item_id) do update set original_selection = excluded.original_selection
    where planned_session_item_objectives.revision = 0;
    if not found then raise exception 'La actividad tiene una corrección histórica' using errcode = '42501'; end if;
  end loop;
  return v_revision;
end $$;

create function public.correct_planned_activity_objectives_v1(
  p_cts_id uuid, p_item_id uuid, p_expected_revision integer, p_objective_ids uuid[], p_primary uuid
)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  v_team uuid;
  v_session uuid;
  v_row public.planned_session_item_objectives%rowtype;
  v_selection jsonb;
begin
  select i.session_id into v_session from public.planned_session_items i
  join public.planned_training_sessions s on s.id = i.session_id and s.club_team_season_id = p_cts_id
  where i.id = p_item_id and i.kind in ('free', 'library_task');
  v_team := public.lock_training_objective_session_scope_v2(v_session, p_cts_id);
  perform 1 from public.planned_training_sessions s
  where s.id = v_session and s.club_team_season_id = p_cts_id for update;
  if not found or not exists (
    select 1 from public.planned_session_realizations r where r.session_id = v_session
  ) or not exists (
    select 1 from public.planned_session_items i where i.id = p_item_id and i.session_id = v_session
  ) then
    raise exception 'Solo se corrigen actividades de sesiones realizadas' using errcode = '42501';
  end if;
  select * into v_row from public.planned_session_item_objectives where item_id = p_item_id;
  if p_expected_revision is distinct from coalesce(v_row.revision, 0) then
    raise exception 'Los objetivos cambiaron. Actualiza antes de corregir.' using errcode = 'PT409';
  end if;
  v_selection := public.capture_training_objectives_v2(v_team, p_objective_ids, p_primary,
    coalesce(v_row.effective_selection, '[]'::jsonb) || coalesce((
      select jsonb_agg(entry) from jsonb_array_elements(v_row.original_selection) entry
      where not coalesce(v_row.effective_selection, '[]'::jsonb) @> jsonb_build_array(jsonb_build_object('id', entry->>'id'))
    ), '[]'::jsonb));
  insert into public.planned_session_item_objectives (
    item_id, original_selection, correction, revision, correction_history
  ) values (p_item_id, coalesce(v_row.original_selection, '[]'::jsonb), v_selection,
    p_expected_revision + 1, coalesce(v_row.correction_history, '[]'::jsonb) || jsonb_build_array(
      jsonb_build_object('actor', auth.uid(), 'at', clock_timestamp(), 'previous', v_row.correction,
                         'value', v_selection, 'revision', p_expected_revision + 1)))
  on conflict (item_id) do update set correction = excluded.correction, revision = excluded.revision,
    correction_history = excluded.correction_history
  returning * into v_row;
  return jsonb_build_object('item_id', v_row.item_id, 'effective_selection', v_row.effective_selection,
    'correction', v_row.correction, 'revision', v_row.revision);
end $$;

create function public.training_objectives_phase2_scope_v1(p_cts_id uuid)
returns jsonb language sql stable security definer set search_path = pg_catalog as $$
  select jsonb_build_object('teamId', c.team_id, 'canReadCatalog',
    public.can_read_training_objectives_v1(c.team_id), 'canWrite',
    public.can_write_club_team_season(c.id) and c_season.is_active and t.is_active,
    'canSeed', m.role = 'owner')
  from public.club_team_seasons c
  join public.club_teams t on (t.id,t.club_id) = (c.team_id,c.club_id)
  join public.club_seasons c_season on (c_season.id,c_season.club_id) = (c.season_id,c.club_id)
  join public.club_memberships m on m.club_id = c.club_id and m.user_id = auth.uid() and m.is_active
  where c.id = p_cts_id and m.role in ('owner', 'staff')
    and public.can_read_club_team_season(c.id)
  order by (m.role = 'owner') desc limit 1
$$;

alter function public.save_training_task_objectives_v1(uuid,uuid,timestamptz,jsonb,uuid[],uuid,uuid) owner to postgres;
alter function public.save_planned_session_objectives_v1(jsonb,boolean,jsonb) owner to postgres;
alter function public.correct_planned_activity_objectives_v1(uuid,uuid,integer,uuid[],uuid) owner to postgres;
alter function public.training_objectives_phase2_scope_v1(uuid) owner to postgres;
alter function public.capture_training_objectives_v2(uuid,uuid[],uuid,jsonb) owner to postgres;
alter function public.lock_training_objective_session_scope_v2(uuid,uuid) owner to postgres;
revoke all on function public.capture_training_objectives_v2(uuid,uuid[],uuid,jsonb),
  public.lock_training_objective_session_scope_v2(uuid,uuid),
  public.save_training_task_objectives_v1(uuid,uuid,timestamptz,jsonb,uuid[],uuid,uuid),
  public.save_planned_session_objectives_v1(jsonb,boolean,jsonb),
  public.correct_planned_activity_objectives_v1(uuid,uuid,integer,uuid[],uuid),
  public.training_objectives_phase2_scope_v1(uuid) from public, anon, authenticated;
grant execute on function public.save_training_task_objectives_v1(uuid,uuid,timestamptz,jsonb,uuid[],uuid,uuid),
  public.save_planned_session_objectives_v1(jsonb,boolean,jsonb),
  public.correct_planned_activity_objectives_v1(uuid,uuid,integer,uuid[],uuid),
  public.training_objectives_phase2_scope_v1(uuid) to authenticated;

insert into public.planned_session_delete_fk_manifest_v1 (
  child_schema,child_name,parent_schema,parent_name,child_columns,parent_columns,
  delete_action,update_action,is_validated,is_deferrable
) values (
  'public','planned_session_item_objectives','public','planned_session_items',
  array['item_id'],array['id'],'c','a',true,false
);
do $$
begin
  if public.planned_session_delete_contract_v1() is not true then
    raise exception 'No se ha podido ampliar el contrato de eliminación de sesiones';
  end if;
end $$;
notify pgrst, 'reload schema';
commit;
