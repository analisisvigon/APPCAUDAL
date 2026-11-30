-- NEXO CLUB · Inventario de solo lectura para Análisis Grupal > Entrenamientos.
-- Ejecutar en Supabase SQL Editor con un usuario autorizado o como administrador.
-- No modifica esquema, políticas ni datos.

-- 1. Contrato instalado de las tablas que alimentarían la V1.
select
  c.table_name,
  c.ordinal_position,
  c.column_name,
  c.data_type,
  c.udt_name,
  c.is_nullable
from information_schema.columns c
where c.table_schema = 'public'
  and c.table_name in (
    'planned_training_sessions',
    'planned_session_realizations',
    'planned_session_slots',
    'planned_session_items',
    'planned_session_activity_images',
    'training_tasks'
  )
order by c.table_name, c.ordinal_position;

-- 2. Políticas RLS instaladas. La futura lectura debe conservar este aislamiento.
select
  p.tablename,
  p.policyname,
  p.roles,
  p.cmd,
  p.qual,
  p.with_check
from pg_catalog.pg_policies p
where p.schemaname = 'public'
  and p.tablename in (
    'planned_training_sessions',
    'planned_session_realizations',
    'planned_session_slots',
    'planned_session_items',
    'planned_session_activity_images'
  )
order by p.tablename, p.policyname;

-- Las consultas siguientes se limitan al CTS verificado de Al-Madina SC Sub-23,
-- temporada 2026/2027. Cambiar solo este UUID para inventariar otro contexto.

-- 3. Cobertura de sesiones realizadas y volumen temporal sin duplicar minutos.
-- La duración general es la suma de slots; nunca se suman sus items entre sí.
with target as (
  select '961970c8-0fcf-4c45-94d6-787647619c61'::uuid as cts_id
), slot_totals as (
  select
    s.id as session_id,
    count(sl.id) as slot_count,
    coalesce(sum(sl.duration_minutes), 0) as session_minutes
  from public.planned_training_sessions s
  join target t on t.cts_id = s.club_team_season_id
  left join public.planned_session_slots sl on sl.session_id = s.id
  group by s.id
)
select
  count(*) as realized_sessions,
  min(s.session_date) as first_realized_session_date,
  max(s.session_date) as last_realized_session_date,
  coalesce(sum(st.slot_count), 0) as slots,
  coalesce(sum(st.session_minutes), 0) as total_minutes_without_item_duplication,
  count(*) filter (where st.slot_count = 0) as realized_sessions_without_slots,
  count(*) filter (where st.session_minutes = 0) as realized_sessions_without_minutes
from public.planned_training_sessions s
join target t on t.cts_id = s.club_team_season_id
join public.planned_session_realizations r on r.session_id = s.id
left join slot_totals st on st.session_id = s.id;

-- 4. Inventario por sesión: estado, MC manual, slots, ejercicios y minutos.
with target as (
  select '961970c8-0fcf-4c45-94d6-787647619c61'::uuid as cts_id
), slot_rollup as (
  select
    sl.session_id,
    count(*) as slots,
    sum(sl.duration_minutes) as session_minutes
  from public.planned_session_slots sl
  group by sl.session_id
), item_rollup as (
  select
    i.session_id,
    count(*) as exercises,
    count(*) filter (where i.kind = 'library_task') as library_exercises,
    count(*) filter (where i.kind = 'free') as free_exercises,
    count(*) filter (where i.activity_minutes is null) as exercises_without_activity_minutes,
    sum(i.activity_minutes) as associated_item_minutes
  from public.planned_session_items i
  group by i.session_id
)
select
  s.id,
  s.session_date,
  s.mc_number,
  s.planning_state,
  (r.session_id is not null) as is_realized,
  r.realized_at,
  coalesce(sr.slots, 0) as slots,
  coalesce(sr.session_minutes, 0) as session_minutes,
  coalesce(ir.exercises, 0) as exercises,
  coalesce(ir.library_exercises, 0) as library_exercises,
  coalesce(ir.free_exercises, 0) as free_exercises,
  coalesce(ir.exercises_without_activity_minutes, 0) as exercises_without_activity_minutes,
  coalesce(ir.associated_item_minutes, 0) as associated_item_minutes
from public.planned_training_sessions s
join target t on t.cts_id = s.club_team_season_id
left join public.planned_session_realizations r on r.session_id = s.id
left join slot_rollup sr on sr.session_id = s.id
left join item_rollup ir on ir.session_id = s.id
order by s.session_date, s.starts_at, s.id;

-- 5. Simultaneidad y coherencia de duraciones.
-- Varios items en un mismo slot son simultáneos: el total general usa una sola
-- vez duration_minutes. Los minutos asociados por contenido no son sumables al total.
select
  sl.session_id,
  sl.id as slot_id,
  sl.phase,
  sl.sort_order,
  sl.duration_minutes as slot_minutes,
  count(i.id) as item_count,
  array_agg(i.kind order by i.sort_order) filter (where i.id is not null) as item_kinds,
  sum(i.activity_minutes) as summed_item_minutes,
  max(i.activity_minutes) as maximum_item_minutes,
  bool_or(i.activity_minutes > sl.duration_minutes) as any_item_exceeds_slot
from public.planned_session_slots sl
join public.planned_training_sessions s on s.id = sl.session_id
join public.planned_session_realizations r on r.session_id = s.id
left join public.planned_session_items i on i.slot_id = sl.id
where s.club_team_season_id = '961970c8-0fcf-4c45-94d6-787647619c61'::uuid
group by sl.session_id, sl.id, sl.phase, sl.sort_order, sl.duration_minutes
having count(i.id) > 1
    or bool_or(i.activity_minutes is null)
    or bool_or(i.activity_minutes > sl.duration_minutes)
order by sl.session_id, sl.phase, sl.sort_order;

-- 6. Cobertura y versión de los snapshots históricos de tareas de Biblioteca.
-- No consulta training_tasks: mide exclusivamente lo congelado en la sesión.
select
  count(*) as realized_library_exercises,
  count(*) filter (where i.task_snapshot is null) as missing_snapshot,
  count(*) filter (where jsonb_typeof(i.task_snapshot) <> 'object') as invalid_snapshot_shape,
  count(*) filter (where i.task_snapshot->>'snapshot_version' is null) as missing_snapshot_version,
  count(*) filter (where i.task_snapshot->'source' is null) as missing_source,
  count(*) filter (where i.task_snapshot->'working' is null) as missing_working,
  count(*) filter (where nullif(btrim(i.task_snapshot->'source'->>'task_type'), '') is null) as missing_task_type,
  count(*) filter (where nullif(btrim(i.task_snapshot->'source'->>'technical_content'), '') is null) as missing_technical_content,
  count(*) filter (where nullif(btrim(i.task_snapshot->'source'->>'tactical_content_offensive'), '') is null) as missing_offensive_content,
  count(*) filter (where nullif(btrim(i.task_snapshot->'source'->>'tactical_content_defensive'), '') is null) as missing_defensive_content,
  count(*) filter (where nullif(btrim(i.task_snapshot->'source'->>'game_phase'), '') is null) as missing_game_phase,
  count(*) filter (where nullif(btrim(i.task_snapshot->'source'->>'game_moment'), '') is null) as missing_game_moment
from public.planned_session_items i
join public.planned_training_sessions s on s.id = i.session_id
join public.planned_session_realizations r on r.session_id = s.id
where s.club_team_season_id = '961970c8-0fcf-4c45-94d6-787647619c61'::uuid
  and i.kind = 'library_task';

-- 7. Diferencias locales entre la fuente congelada y el valor efectivo de sesión.
-- Solo muestra campos que el snapshot permite sobrescribir localmente.
select
  s.session_date,
  i.id as session_item_id,
  i.source_task_uuid_snapshot,
  field.key as field_name,
  i.task_snapshot->'source'->>field.key as original_snapshot_value,
  i.task_snapshot->'working'->>field.key as local_session_value
from public.planned_session_items i
join public.planned_training_sessions s on s.id = i.session_id
join public.planned_session_realizations r on r.session_id = s.id
cross join lateral unnest(array[
  'name','description','objective','material','technical_content','tactical_content',
  'exercise_rules','tactical_content_offensive','tactical_content_defensive',
  'observations','series_count','minutes_per_series','duration_minutes'
]) as field(key)
where s.club_team_season_id = '961970c8-0fcf-4c45-94d6-787647619c61'::uuid
  and i.kind = 'library_task'
  and coalesce(i.task_snapshot->'working', '{}'::jsonb) ? field.key
  and (i.task_snapshot->'working'->>field.key) is distinct from (i.task_snapshot->'source'->>field.key)
order by s.session_date, i.id, field.key;

-- 8. Valores efectivos en sesiones realizadas para evaluar la normalización.
-- Contenidos técnicos/tácticos son texto libre; se listan sin interpretarlos.
select
  s.session_date,
  s.mc_number,
  i.id as session_item_id,
  i.activity_minutes,
  i.task_snapshot->'source'->>'task_type' as task_type,
  case when coalesce(i.task_snapshot->'working', '{}'::jsonb) ? 'technical_content'
    then i.task_snapshot->'working'->>'technical_content'
    else i.task_snapshot->'source'->>'technical_content' end as technical_content,
  case when coalesce(i.task_snapshot->'working', '{}'::jsonb) ? 'tactical_content_offensive'
    then i.task_snapshot->'working'->>'tactical_content_offensive'
    else i.task_snapshot->'source'->>'tactical_content_offensive' end as tactical_content_offensive,
  case when coalesce(i.task_snapshot->'working', '{}'::jsonb) ? 'tactical_content_defensive'
    then i.task_snapshot->'working'->>'tactical_content_defensive'
    else i.task_snapshot->'source'->>'tactical_content_defensive' end as tactical_content_defensive,
  i.task_snapshot->'source'->>'game_phase' as game_phase,
  i.task_snapshot->'source'->>'game_moment' as game_moment
from public.planned_session_items i
join public.planned_training_sessions s on s.id = i.session_id
join public.planned_session_realizations r on r.session_id = s.id
where s.club_team_season_id = '961970c8-0fcf-4c45-94d6-787647619c61'::uuid
  and i.kind = 'library_task'
order by s.session_date, i.sort_order, i.id;

-- 9. Actividades libres realizadas: útiles para volumen y frecuencia, pero sin
-- clasificación táctica/técnica estructurada en el contrato actual.
select
  count(*) as realized_free_exercises,
  count(*) filter (where nullif(btrim(i.free_title), '') is null) as without_title,
  count(*) filter (where nullif(btrim(i.free_description), '') is null) as without_description,
  count(*) filter (where i.activity_minutes is null) as without_activity_minutes,
  min(s.session_date) as first_date,
  max(s.session_date) as last_date
from public.planned_session_items i
join public.planned_training_sessions s on s.id = i.session_id
join public.planned_session_realizations r on r.session_id = s.id
where s.club_team_season_id = '961970c8-0fcf-4c45-94d6-787647619c61'::uuid
  and i.kind = 'free';

-- 10. Resumen real por tipo de tarea, solo desde snapshots de sesiones realizadas.
select
  coalesce(nullif(btrim(i.task_snapshot->'source'->>'task_type'), ''), '(sin tipo)') as task_type,
  count(*) as exercise_count,
  sum(i.activity_minutes) as associated_minutes,
  count(*) filter (where i.activity_minutes is null) as exercises_without_minutes,
  max(s.session_date) as last_worked_date
from public.planned_session_items i
join public.planned_training_sessions s on s.id = i.session_id
join public.planned_session_realizations r on r.session_id = s.id
where s.club_team_season_id = '961970c8-0fcf-4c45-94d6-787647619c61'::uuid
  and i.kind = 'library_task'
group by coalesce(nullif(btrim(i.task_snapshot->'source'->>'task_type'), ''), '(sin tipo)')
order by exercise_count desc, task_type;
