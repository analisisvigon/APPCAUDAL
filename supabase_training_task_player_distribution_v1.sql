begin;

select pg_catalog.pg_advisory_xact_lock(
  pg_catalog.hashtextextended('nexo:training_task_player_distribution_v1', 0)
);

do $preflight$
declare
  v_rpc text;
begin
  if to_regclass('public.training_tasks') is null
     or to_regprocedure('public.create_shared_training_task_v1(uuid,uuid,jsonb)') is null then
    raise exception 'Distribución de jugadores: falta el contrato de Biblioteca por equipo';
  end if;
  select pg_catalog.pg_get_functiondef('public.create_shared_training_task_v1(uuid,uuid,jsonb)'::regprocedure)
  into v_rpc;
  if v_rpc !~ 'training_task_library_links'
     or v_rpc !~ 'can_write_club_team_season'
     or v_rpc !~ 'jsonb_populate_record' then
    raise exception 'Distribución de jugadores: la RPC compartida instalada es desconocida';
  end if;
end
$preflight$;

create or replace function public.training_task_player_distribution_valid(p_value jsonb)
returns boolean
language plpgsql
immutable
strict
set search_path = pg_catalog
as $function$
declare
  v_team jsonb;
begin
  if pg_catalog.jsonb_typeof(p_value) <> 'object'
     or p_value - array['version','teams','jokers','goalkeepers']::text[] <> '{}'::jsonb
     or pg_catalog.jsonb_typeof(p_value->'version') <> 'number'
     or (p_value->>'version') !~ '^1$'
     or pg_catalog.jsonb_typeof(p_value->'teams') <> 'array'
     or pg_catalog.jsonb_array_length(p_value->'teams') not between 1 and 8
     or pg_catalog.jsonb_typeof(p_value->'jokers') <> 'number'
     or (p_value->>'jokers') !~ '^(0|[1-9][0-9]?)$'
     or pg_catalog.jsonb_typeof(p_value->'goalkeepers') <> 'number'
     or (p_value->>'goalkeepers') !~ '^(0|[1-9][0-9]?)$' then
    return false;
  end if;
  for v_team in select value from pg_catalog.jsonb_array_elements(p_value->'teams') loop
    if pg_catalog.jsonb_typeof(v_team) <> 'number'
       or v_team #>> '{}' !~ '^[1-9][0-9]?$' then
      return false;
    end if;
  end loop;
  return true;
exception when others then
  return false;
end
$function$;

alter function public.training_task_player_distribution_valid(jsonb) owner to postgres;
revoke all on function public.training_task_player_distribution_valid(jsonb) from public, anon, authenticated;
grant execute on function public.training_task_player_distribution_valid(jsonb) to authenticated;

alter table public.training_tasks
  add column if not exists player_distribution jsonb;

alter table public.training_tasks
  drop constraint if exists training_tasks_player_distribution_check;
alter table public.training_tasks
  add constraint training_tasks_player_distribution_check
  check (
    player_distribution is null
    or public.training_task_player_distribution_valid(player_distribution)
  ) not valid;
alter table public.training_tasks validate constraint training_tasks_player_distribution_check;

comment on column public.training_tasks.player_distribution is
  'Distribución V1 opcional: equipos de campo, comodines y porteros. NULL conserva el formato histórico sin reinterpretarlo.';

create or replace function public.create_shared_training_task_v1(
  p_cts_id uuid,
  p_task_id uuid,
  p_task_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_relation record;
  v_candidate public.training_tasks%rowtype;
  v_created public.training_tasks%rowtype;
  v_unknown_keys text[];
begin
  if auth.uid() is null then
    raise exception 'Biblioteca de Tareas: autenticación requerida' using errcode = '42501';
  end if;
  if p_task_id is null or p_task_payload is null
     or pg_catalog.jsonb_typeof(p_task_payload) is distinct from 'object' then
    raise exception 'Biblioteca de Tareas: tarea no válida' using errcode = '22023';
  end if;

  select relation.id, relation.club_id, relation.team_id
  into v_relation
  from public.club_team_seasons relation
  join public.club_teams team
    on team.id = relation.team_id and team.club_id = relation.club_id and team.is_active
  join public.club_seasons season
    on season.id = relation.season_id and season.club_id = relation.club_id
  where relation.id = p_cts_id
    and season.status = 'open'
    and season.is_active
    and public.can_write_club_team_season(relation.id)
  for share of relation, team, season;
  if v_relation.id is null then
    raise exception 'Biblioteca de Tareas: CTS abierto no autorizado' using errcode = '42501';
  end if;

  select pg_catalog.array_agg(key order by key) into v_unknown_keys
  from pg_catalog.jsonb_object_keys(p_task_payload) key
  where key <> all (array[
    'name','task_code','description','objective','task_type','players_spec',
    'players_min','players_max','player_distribution','duration_minutes','series_count','minutes_per_series',
    'space_width_m','space_length_m','material','technical_content','tactical_content',
    'exercise_rules','tactical_content_offensive','tactical_content_defensive',
    'game_phase','game_moment','observations','stage_keys','variants',
    'preview_path','attachment_path','attachment_name','attachment_mime','attachment_size',
    'editor_payload'
  ]::text[]);
  if v_unknown_keys is not null then
    raise exception 'Biblioteca de Tareas: campos no permitidos %', v_unknown_keys using errcode = '22023';
  end if;
  if p_task_payload ? 'player_distribution'
     and p_task_payload->'player_distribution' <> 'null'::jsonb
     and not public.training_task_player_distribution_valid(p_task_payload->'player_distribution') then
    raise exception 'Biblioteca de Tareas: distribución de jugadores no válida' using errcode = '22023';
  end if;
  if exists (select 1 from public.training_tasks task where task.id = p_task_id) then
    raise exception 'Biblioteca de Tareas: identificador de tarea ya utilizado' using errcode = '23505';
  end if;

  v_candidate := pg_catalog.jsonb_populate_record(null::public.training_tasks, p_task_payload);

  insert into public.training_tasks (
    id, club_id, author_user_id, name, task_code, description, objective, task_type,
    players_spec, players_min, players_max, player_distribution,
    duration_minutes, series_count, minutes_per_series,
    space_width_m, space_length_m, material, technical_content, tactical_content,
    exercise_rules, tactical_content_offensive, tactical_content_defensive,
    game_phase, game_moment, observations, stage_keys, variants,
    preview_path, attachment_path, attachment_name, attachment_mime, attachment_size,
    editor_payload
  ) values (
    p_task_id, v_relation.club_id, auth.uid(), v_candidate.name, v_candidate.task_code,
    v_candidate.description, v_candidate.objective, coalesce(v_candidate.task_type, 'Otro'),
    v_candidate.players_spec, v_candidate.players_min, v_candidate.players_max,
    v_candidate.player_distribution, v_candidate.duration_minutes, v_candidate.series_count,
    v_candidate.minutes_per_series, v_candidate.space_width_m, v_candidate.space_length_m,
    v_candidate.material, v_candidate.technical_content, v_candidate.tactical_content,
    v_candidate.exercise_rules, v_candidate.tactical_content_offensive,
    v_candidate.tactical_content_defensive, v_candidate.game_phase, v_candidate.game_moment,
    v_candidate.observations, coalesce(v_candidate.stage_keys, '{}'::text[]), v_candidate.variants,
    null, null, null, null, null, coalesce(v_candidate.editor_payload, '{}'::jsonb)
  ) returning * into v_created;

  insert into public.training_task_library_links (
    task_id, club_id, team_id, shared_by_user_id
  ) values (
    v_created.id, v_relation.club_id, v_relation.team_id, auth.uid()
  );

  return pg_catalog.to_jsonb(v_created) || pg_catalog.jsonb_build_object(
    'is_shared_with_team', true,
    'library_team_ids', pg_catalog.jsonb_build_array(v_relation.team_id)
  );
end
$function$;

alter function public.create_shared_training_task_v1(uuid, uuid, jsonb) owner to postgres;
revoke all on function public.create_shared_training_task_v1(uuid, uuid, jsonb) from public, anon;
grant execute on function public.create_shared_training_task_v1(uuid, uuid, jsonb) to authenticated;

do $postflight$
declare
  v_rpc text;
begin
  if not public.training_task_player_distribution_valid(
    '{"version":1,"teams":[6,6],"jokers":1,"goalkeepers":2}'::jsonb
  ) or public.training_task_player_distribution_valid(
    '{"version":1,"teams":[6,-1],"jokers":1,"goalkeepers":2}'::jsonb
  ) then
    raise exception 'Distribución de jugadores: el validador no supera el contrato';
  end if;
  select pg_catalog.pg_get_functiondef('public.create_shared_training_task_v1(uuid,uuid,jsonb)'::regprocedure)
  into v_rpc;
  if v_rpc !~ 'player_distribution'
     or v_rpc !~ 'training_task_library_links'
     or v_rpc !~ 'can_write_club_team_season' then
    raise exception 'Distribución de jugadores: la RPC ampliada no conserva el contrato';
  end if;
  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conrelid = 'public.training_tasks'::regclass
      and conname = 'training_tasks_player_distribution_check'
      and convalidated
  ) then
    raise exception 'Distribución de jugadores: la restricción no quedó validada';
  end if;
end
$postflight$;

notify pgrst, 'reload schema';

commit;
