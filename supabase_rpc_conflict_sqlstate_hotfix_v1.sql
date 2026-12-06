-- NEXO CLUB · RPC conflict SQLSTATE hotfix V1
--
-- Purpose: change only application-level revision conflicts from 40001 to
-- PT409. 40001 is PostgreSQL serialization_failure; 40P01 is
-- deadlock_detected. Both real PostgreSQL conditions, and every other SQLSTATE,
-- remain untouched. This file is intentionally independent from the original
-- migrations: it rewrites the installed definitions in place and preserves
-- their owners, grants, SECURITY DEFINER and search_path.
--
-- Run once as the database owner/postgres after the read-only verifier. It is
-- idempotent: a fully applied PT409 contract is accepted without rewriting.

begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $hotfix$
declare
  r record;
  v_missing integer;
  v_extra integer;
  v_old integer;
  v_new integer;
  v_expected integer;
  v_definition text;
  v_after text;
  v_delete_before text;
  v_delete_after text;
begin
  create temporary table rpc_contract_expected(
    signature text primary key,
    expected_conflicts integer not null
  ) on commit drop;

  insert into rpc_contract_expected(signature, expected_conflicts) values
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
    ('public.sync_planned_session_roster_v1(uuid,integer)', 1);

  select count(*) into v_missing
  from rpc_contract_expected e
  where to_regprocedure(e.signature) is null;
  if v_missing <> 0 then
    raise exception 'RPC conflict hotfix abortado: faltan % firmas del inventario explícito', v_missing
      using errcode = 'P0001';
  end if;

  create temporary table rpc_contract_before on commit drop as
  select e.signature,
         to_regprocedure(e.signature)::oid as function_oid,
         e.expected_conflicts,
         p.proowner,
         p.proacl,
         p.prosecdef,
         p.proconfig,
         p.provolatile,
         p.proparallel,
         p.proleakproof,
         p.proisstrict,
         p.proretset,
         p.prokind,
         pg_get_functiondef(p.oid) as definition,
         (select count(*) from regexp_matches(pg_get_functiondef(p.oid),
           $$using\s+errcode\s*=\s*'40001'$$, 'gi'))::integer as old_conflicts,
         (select count(*) from regexp_matches(pg_get_functiondef(p.oid),
           $$using\s+errcode\s*=\s*'PT409'$$, 'gi'))::integer as new_conflicts
  from rpc_contract_expected e
  join pg_proc p on p.oid = to_regprocedure(e.signature);

  select count(*) into v_old from rpc_contract_before where old_conflicts <> 0;
  select count(*) into v_new from rpc_contract_before where new_conflicts <> 0;
  select coalesce(sum(old_conflicts), 0) into v_old from rpc_contract_before;
  select coalesce(sum(new_conflicts), 0) into v_new from rpc_contract_before;
  select coalesce(sum(expected_conflicts), 0) into v_expected from rpc_contract_before;

  if not ((v_old = v_expected and v_new = 0) or (v_old = 0 and v_new = v_expected)) then
    raise exception 'RPC conflict hotfix abortado: inventario 40001/PT409 inesperado (old %, new %, expected %)',
      v_old, v_new, v_expected using errcode = 'P0001';
  end if;

  if exists (select 1 from rpc_contract_before where old_conflicts + new_conflicts <> expected_conflicts) then
    raise exception 'RPC conflict hotfix abortado: una firma no contiene exactamente sus conflictos declarados'
      using errcode = 'P0001';
  end if;

  -- No se permite dejar un 40001 de aplicación fuera del inventario cerrado.
  select count(*) into v_extra
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.prokind = 'f'
    and p.prosrc ~* $$using\s+errcode\s*=\s*'40001'$$
    and not exists (select 1 from rpc_contract_before b where b.function_oid = p.oid);
  if v_extra <> 0 then
    raise exception 'RPC conflict hotfix abortado: % funciones con 40001 fuera del inventario aprobado', v_extra
      using errcode = 'P0001';
  end if;

  select pg_get_functiondef(to_regprocedure('public.delete_planned_session_v1(uuid,uuid,integer,boolean)'))
    into v_delete_before;
  if v_delete_before is null then
    raise exception 'RPC conflict hotfix abortado: falta delete_planned_session_v1'
      using errcode = 'P0001';
  end if;
  if v_delete_before ~* $$using\s+errcode\s*=\s*'40001'$$ then
    raise exception 'RPC conflict hotfix abortado: delete_planned_session_v1 contiene un 40001 directo'
      using errcode = 'P0001';
  end if;
  if position('planned_session_04b_lock' in v_delete_before) = 0 then
    raise exception 'RPC conflict hotfix abortado: no se pudo verificar el helper de conflicto de eliminación'
      using errcode = 'P0001';
  end if;
  if to_regprocedure('public.planned_session_04b_lock(uuid,integer)') is null then
    raise exception 'RPC conflict hotfix abortado: falta planned_session_04b_lock'
      using errcode = 'P0001';
  end if;

  -- Si ya está instalado, solo se comprueba la integridad y se deja todo igual.
  if v_old = 0 then
    for r in select * from rpc_contract_before loop
      v_definition := regexp_replace(r.definition,
        $$using\s+errcode\s*=\s*'(?:40001|PT409)'$$,
        'using errcode = ''<REVISION_CONFLICT>''', 'gi');
      v_after := regexp_replace(r.definition,
        $$using\s+errcode\s*=\s*'40001'$$,
        'using errcode = ''PT409''', 'gi');
      if (select pg_get_functiondef(r.function_oid)) is distinct from v_after then
        raise exception 'RPC conflict hotfix abortado: definición no reproducible para %', r.signature
          using errcode = 'P0001';
      end if;
      -- El texto funcional (mensajes, validaciones y bloqueos) queda idéntico
      -- salvo el SQLSTATE explícitamente autorizado.
      if regexp_replace(pg_get_functiondef(r.function_oid),
           $$using\s+errcode\s*=\s*'(?:40001|PT409)'$$,
           'using errcode = ''<REVISION_CONFLICT>''', 'gi') is distinct from v_definition then
        raise exception 'RPC conflict hotfix abortado: cambio no autorizado en %', r.signature
          using errcode = 'P0001';
      end if;
      if exists (select 1 from pg_proc p where p.oid=r.function_oid and
        (p.proowner is distinct from r.proowner or p.proacl is distinct from r.proacl or
         p.prosecdef is distinct from r.prosecdef or p.proconfig is distinct from r.proconfig or
         p.provolatile is distinct from r.provolatile or p.proparallel is distinct from r.proparallel or
         p.proleakproof is distinct from r.proleakproof or p.proisstrict is distinct from r.proisstrict or
         p.proretset is distinct from r.proretset or p.prokind is distinct from r.prokind)) then
        raise exception 'RPC conflict hotfix abortado: metadatos de % alterados', r.signature
          using errcode = 'P0001';
      end if;
    end loop;
  elsif v_old = v_expected then
    for r in select * from rpc_contract_before loop
      v_definition := regexp_replace(r.definition,
        $$using\s+errcode\s*=\s*'40001'$$,
        'using errcode = ''PT409''', 'gi');
      execute v_definition;
      if regexp_replace(pg_get_functiondef(r.function_oid),
           $$using\s+errcode\s*=\s*'(?:40001|PT409)'$$,
           'using errcode = ''<REVISION_CONFLICT>''', 'gi') is distinct from
         regexp_replace(r.definition,
           $$using\s+errcode\s*=\s*'40001'$$,
           'using errcode = ''<REVISION_CONFLICT>''', 'gi') then
        raise exception 'RPC conflict hotfix abortado: cuerpo funcional alterado en %', r.signature
          using errcode = 'P0001';
      end if;
      if exists (select 1 from pg_proc p where p.oid=r.function_oid and
        (p.proowner is distinct from r.proowner or p.proacl is distinct from r.proacl or
         p.prosecdef is distinct from r.prosecdef or p.proconfig is distinct from r.proconfig or
         p.provolatile is distinct from r.provolatile or p.proparallel is distinct from r.proparallel or
         p.proleakproof is distinct from r.proleakproof or p.proisstrict is distinct from r.proisstrict or
         p.proretset is distinct from r.proretset or p.prokind is distinct from r.prokind)) then
        raise exception 'RPC conflict hotfix abortado: metadatos de % alterados', r.signature
          using errcode = 'P0001';
      end if;
    end loop;
  end if;

  v_delete_after := pg_get_functiondef(to_regprocedure('public.delete_planned_session_v1(uuid,uuid,integer,boolean)'));
  if v_delete_after is distinct from v_delete_before then
    raise exception 'RPC conflict hotfix abortado: delete_planned_session_v1 fue alterada'
      using errcode = 'P0001';
  end if;

  select coalesce(sum((select count(*) from regexp_matches(pg_get_functiondef(function_oid),
    $$using\s+errcode\s*=\s*'PT409'$$, 'gi'))),0) into v_new from rpc_contract_before;
  select coalesce(sum((select count(*) from regexp_matches(pg_get_functiondef(function_oid),
    $$using\s+errcode\s*=\s*'40001'$$, 'gi'))),0) into v_old from rpc_contract_before;
  if v_new <> v_expected or v_old <> 0 then
    raise exception 'RPC conflict hotfix abortado: verificación final old %, new %, expected %', v_old, v_new, v_expected
      using errcode = 'P0001';
  end if;
end
$hotfix$;

commit;

