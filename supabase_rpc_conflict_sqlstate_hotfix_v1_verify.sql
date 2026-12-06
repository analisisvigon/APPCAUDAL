-- NEXO CLUB · Verificador de solo lectura del hotfix RPC PT409.
-- No modifica funciones, datos, RLS ni permisos.

with expected(signature, expected_conflicts) as (values
  ('public.classify_free_activity_v2(uuid,uuid,jsonb,jsonb)', 1),
  ('public.confirm_planned_session(uuid,integer)', 1),
  ('public.confirm_planned_session_03c(uuid,integer)', 1),
  ('public.depart_roster_player_v1(uuid,uuid,boolean,date)', 1),
  ('public.manage_planned_microcycle_template_2c(uuid,integer,text,text,boolean)', 1),
  ('public.planned_session_04b_lock(uuid,integer)', 1),
  ('public.prepare_session_photos_v1(uuid,integer,uuid,uuid)', 1),
  ('public.save_planned_microcycle_2b(uuid,date,integer,jsonb,jsonb)', 2),
  ('public.save_planned_session(uuid,integer,date,jsonb,jsonb,integer,uuid[],uuid[])', 1),
  ('public.save_planned_session_03c(uuid,integer,date,jsonb,jsonb,integer,uuid[],uuid[])', 1),
  ('public.save_planned_session_classification_v2(jsonb,boolean)', 1),
  ('public.save_planned_session_free_video_links_v1(uuid,uuid,integer,jsonb)', 2),
  ('public.save_planned_session_library_video_links_v1(uuid,uuid,integer,jsonb)', 2),
  ('public.save_planned_session_library_video_links_v2(uuid,uuid,integer,jsonb)', 2),
  ('public.save_planned_session_library_video_links_v3(uuid,uuid,integer,jsonb)', 2),
  ('public.save_planned_session_material(uuid,integer,jsonb)', 1),
  ('public.save_planned_session_mc_v4(uuid,integer,integer)', 1),
  ('public.save_season_memory_match_videos_v1(uuid,uuid,integer,timestamptz,jsonb)', 1),
  ('public.save_session_with_photos_v1(jsonb,uuid[])', 1),
  ('public.sync_planned_session_roster_v1(uuid,integer)', 1)
), inventory as (
  select e.signature,e.expected_conflicts,to_regprocedure(e.signature)::oid as oid,
    pg_get_functiondef(to_regprocedure(e.signature)) as definition
  from expected e
), per_function as (
  select signature,expected_conflicts,oid,
    (select count(*) from regexp_matches(definition,$$using\s+errcode\s*=\s*'PT409'$$,'gi'))::int as pt409_count,
    (select count(*) from regexp_matches(definition,$$using\s+errcode\s*=\s*'40001'$$,'gi'))::int as old_count,
    ((select count(*) from regexp_matches(definition,$$using\s+errcode\s*=\s*'PT409'$$,'gi'))::int = expected_conflicts
      and (select count(*) from regexp_matches(definition,$$using\s+errcode\s*=\s*'40001'$$,'gi'))::int = 0) as firma_contrato_ok,
    has_function_privilege('authenticated',oid,'execute') as authenticated_execute,
    has_function_privilege('anon',oid,'execute') as anon_execute,
    (select p.prosecdef from pg_proc p where p.oid=oid) as security_definer,
    (select p.proconfig from pg_proc p where p.oid=oid) as search_path_config
  from inventory
)
select * from per_function order by signature;

with expected(signature, expected_conflicts) as (values
  ('public.classify_free_activity_v2(uuid,uuid,jsonb,jsonb)', 1),
  ('public.confirm_planned_session(uuid,integer)', 1),
  ('public.confirm_planned_session_03c(uuid,integer)', 1),
  ('public.depart_roster_player_v1(uuid,uuid,boolean,date)', 1),
  ('public.manage_planned_microcycle_template_2c(uuid,integer,text,text,boolean)', 1),
  ('public.planned_session_04b_lock(uuid,integer)', 1),
  ('public.prepare_session_photos_v1(uuid,integer,uuid,uuid)', 1),
  ('public.save_planned_microcycle_2b(uuid,date,integer,jsonb,jsonb)', 2),
  ('public.save_planned_session(uuid,integer,date,jsonb,jsonb,integer,uuid[],uuid[])', 1),
  ('public.save_planned_session_03c(uuid,integer,date,jsonb,jsonb,integer,uuid[],uuid[])', 1),
  ('public.save_planned_session_classification_v2(jsonb,boolean)', 1),
  ('public.save_planned_session_free_video_links_v1(uuid,uuid,integer,jsonb)', 2),
  ('public.save_planned_session_library_video_links_v1(uuid,uuid,integer,jsonb)', 2),
  ('public.save_planned_session_library_video_links_v2(uuid,uuid,integer,jsonb)', 2),
  ('public.save_planned_session_library_video_links_v3(uuid,uuid,integer,jsonb)', 2),
  ('public.save_planned_session_material(uuid,integer,jsonb)', 1),
  ('public.save_planned_session_mc_v4(uuid,integer,integer)', 1),
  ('public.save_season_memory_match_videos_v1(uuid,uuid,integer,timestamptz,jsonb)', 1),
  ('public.save_session_with_photos_v1(jsonb,uuid[])', 1),
  ('public.sync_planned_session_roster_v1(uuid,integer)', 1)
), checks as (
  select
    (select count(*) from expected e where to_regprocedure(e.signature) is not null)=20 as firmas_instaladas,
    (select coalesce(bool_and(firma_contrato_ok), false) from per_function) as firmas_contrato_exactas,
    (select coalesce(sum((select count(*) from regexp_matches(pg_get_functiondef(to_regprocedure(e.signature)),$$using\s+errcode\s*=\s*'PT409'$$,'gi'))),0) from expected e)=25 as pt409_total,
    (select coalesce(sum((select count(*) from regexp_matches(pg_get_functiondef(to_regprocedure(e.signature)),$$using\s+errcode\s*=\s*'40001'$$,'gi'))),0) from expected e)=0 as old_40001_ausente,
    (select count(*)=0 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and p.prokind='f'
        and p.prosrc ~* $$using\s+errcode\s*=\s*'40001'$$
        and p.oid not in (select oid from inventory)) as sin_funciones_no_inventariadas,
    to_regprocedure('public.delete_planned_session_v1(uuid,uuid,integer,boolean)') is not null as delete_instalada,
    to_regprocedure('public.planned_session_04b_lock(uuid,integer)') is not null as lock_helper_instalado,
    (position('planned_session_04b_lock' in pg_get_functiondef(
      to_regprocedure('public.delete_planned_session_v1(uuid,uuid,integer,boolean)'))) > 0) as delete_usa_helper,
    (pg_get_functiondef(to_regprocedure('public.delete_planned_session_v1(uuid,uuid,integer,boolean)'))
      !~* $$using\s+errcode\s*=\s*'40001'$$) as delete_sin_40001_directo
)
select *, (firmas_instaladas and firmas_contrato_exactas and pt409_total and old_40001_ausente
  and sin_funciones_no_inventariadas and delete_instalada and lock_helper_instalado
  and delete_usa_helper and delete_sin_40001_directo) as contrato_ok
from checks;

select
  (pg_get_functiondef(to_regprocedure('public.delete_planned_session_v1(uuid,uuid,integer,boolean)'))
    !~* $$using\s+errcode\s*=\s*'40001'$$) as delete_sin_40001_directo,
  (position('planned_session_04b_lock' in pg_get_functiondef(
    to_regprocedure('public.delete_planned_session_v1(uuid,uuid,integer,boolean)'))) > 0) as delete_usa_helper;

-- Diagnóstico de excepciones no inventariadas. Debe devolver cero filas.
select p.oid::regprocedure as funcion, n.nspname as esquema
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public'
  and p.prokind='f'
  and p.prosrc ~* $$using\s+errcode\s*=\s*'40001'$$
  and p.oid not in (
    select to_regprocedure(signature) from (values
      ('public.classify_free_activity_v2(uuid,uuid,jsonb,jsonb)'),('public.confirm_planned_session(uuid,integer)'),
      ('public.confirm_planned_session_03c(uuid,integer)'),('public.depart_roster_player_v1(uuid,uuid,boolean,date)'),
      ('public.manage_planned_microcycle_template_2c(uuid,integer,text,text,boolean)'),('public.planned_session_04b_lock(uuid,integer)'),
      ('public.prepare_session_photos_v1(uuid,integer,uuid,uuid)'),('public.save_planned_microcycle_2b(uuid,date,integer,jsonb,jsonb)'),
      ('public.save_planned_session(uuid,integer,date,jsonb,jsonb,integer,uuid[],uuid[])'),('public.save_planned_session_03c(uuid,integer,date,jsonb,jsonb,integer,uuid[],uuid[])'),
      ('public.save_planned_session_classification_v2(jsonb,boolean)'),('public.save_planned_session_free_video_links_v1(uuid,uuid,integer,jsonb)'),
      ('public.save_planned_session_library_video_links_v1(uuid,uuid,integer,jsonb)'),('public.save_planned_session_library_video_links_v2(uuid,uuid,integer,jsonb)'),
      ('public.save_planned_session_library_video_links_v3(uuid,uuid,integer,jsonb)'),('public.save_planned_session_material(uuid,integer,jsonb)'),
      ('public.save_planned_session_mc_v4(uuid,integer,integer)'),('public.save_season_memory_match_videos_v1(uuid,uuid,integer,timestamptz,jsonb)'),
      ('public.save_session_with_photos_v1(jsonb,uuid[])'),('public.sync_planned_session_roster_v1(uuid,integer)')
    ) v(signature)
  );

