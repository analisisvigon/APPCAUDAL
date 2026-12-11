-- Pegar los dos valores del resultado de rollback_capture antes de ejecutar.
begin;
set local search_path = pg_catalog;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $rollback_2a$
declare
  backup_base64 text := $backup$PEGAR_RESPALDO_BASE64$backup$;
  backup_sha256 text := 'PEGAR_HUELLA_SHA256';
  backup_bytes bytea;
  backup jsonb;
  obj jsonb;
  acl_entry jsonb;
  role_name text;
  signature text;
  actual_oid oid;
  actual_owner text;
  observed_acl jsonb;
  table_name text;
  policy_name text;
  target regclass;
  trigger_row record;
  original_mutation constant text := 'public.mutate_match_substitution_atomic(text,uuid,uuid,jsonb,integer)';
  internal_mutation constant text := 'public.mutate_match_substitution_atomic_internal_2a(text,uuid,uuid,jsonb,integer)';
  scoped_tables constant text[] := array[
    'jugadores','partidos','wellness_entries','rpe_entries','rpe_sync_pending','training_sessions',
    'training_session_load_metrics','physio_treatments','competitions','partido_estadisticas_jugador',
    'partido_eventos_gol','match_quick_events','partido_alineacion_slots','partido_eventos_sistema',
    'partido_snapshots_tacticos','partido_snapshot_tactico_slots','partido_eventos_post','partido_convocados',
    'partido_notas_individuales_pre','partido_eventos_sustitucion','match_set_piece_diagrams',
    'match_set_piece_notes','match_set_piece_takers','season_memory_match_videos','season_memory_match_video_revisions',
    'jugador_suspension_consumptions','rival_scouting_evidence','rival_scouting_connections'];
  catalogs constant text[] := array[
    'players_database','player_team_memberships','player_positions','player_sources','player_scouting_traits',
    'legacy_own_player_migration','legacy_rival_player_migration','player_merge_history','equipos_rivales',
    'jugadores_rivales','equipo_rival_alineacion','equipo_rival_banquillo','rival_scouting_legacy_imports',
    'rival_scouting_player_profiles','rival_scouting_profiles','rival_sync_history','training_library'];
begin
  if current_user <> 'postgres' or auth.uid() is not null then
    raise exception 'Reversión 2A: ejecutar como postgres sin identidad de aplicación';
  end if;
  if backup_base64 !~ '^[A-Za-z0-9+/=[:space:]]+$' or backup_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'Reversión 2A: completar el respaldo y la huella de la captura previa';
  end if;
  backup_bytes := decode(backup_base64,'base64');
  if encode(sha256(backup_bytes),'hex') <> backup_sha256 then
    raise exception 'Reversión 2A: huella incorrecta o copia incompleta';
  end if;
  backup := convert_from(backup_bytes,'UTF8')::jsonb;
  if backup->>'format' is distinct from 'nexo-2a-close-v1'
    or backup->>'database' is distinct from current_database()
    or jsonb_array_length(backup->'functions') is distinct from 3
    or jsonb_array_length(backup->'views') is distinct from 3
    or (select array_agg(item->>'signature' order by item->>'signature')
      from jsonb_array_elements(backup->'functions') item) is distinct from array[
        'public.get_match_substitution_events(uuid)','public.get_physio_player_summary()',original_mutation]
    or (select array_agg(item->>'name' order by item->>'name')
      from jsonb_array_elements(backup->'views') item) is distinct from array[
        'public.global_player_coverage_by_team','public.own_player_migration_audit','public.player_possible_duplicates']
  then raise exception 'Reversión 2A: respaldo incompatible'; end if;

  if not exists (select 1 from pg_proc p where p.oid = to_regprocedure(original_mutation)
      and strpos(p.prosrc, 'public.mutate_match_substitution_atomic_internal_2a(') > 0)
    or not exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.get_physio_player_summary()')
      and not p.prosecdef and strpos(p.prosrc, 'with visible as (') > 0)
    or not exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.get_match_substitution_events(uuid)')
      and not p.prosecdef)
  then raise exception 'Reversión 2A: las RPC no corresponden al cierre instalado'; end if;

  for obj in select value from jsonb_array_elements(backup->'functions') loop
    signature := case when obj->>'signature' = original_mutation then internal_mutation else obj->>'signature' end;
    actual_oid := to_regprocedure(signature);
    if obj->>'ddl' is null or (obj->>'owner_grants_only')::boolean is distinct from true
      or actual_oid is null or actual_oid is distinct from (obj->>'oid')::oid
    then raise exception 'Reversión 2A: origen, OID o cadena de permisos incompatibles en %', signature; end if;
    if signature = internal_mutation and replace(pg_get_functiondef(actual_oid),
      'FUNCTION public.mutate_match_substitution_atomic_internal_2a(',
      'FUNCTION public.mutate_match_substitution_atomic(') is distinct from obj->>'ddl'
    then raise exception 'Reversión 2A: el cuerpo original de sustituciones ha cambiado'; end if;
    if signature = 'public.get_match_substitution_events(uuid)'
      and (select p.prosrc from pg_proc p where p.oid = actual_oid) is distinct from obj->>'body'
    then raise exception 'Reversión 2A: la consulta de sustituciones contiene otros cambios'; end if;
  end loop;

  for obj in select value from jsonb_array_elements(backup->'views') loop
    actual_oid := to_regclass(obj->>'name');
    if actual_oid is null or actual_oid is distinct from (obj->>'oid')::oid or not exists (
      select 1 from pg_class c where c.oid = actual_oid and c.relkind = 'v'
        and pg_get_viewdef(c.oid,false) is not distinct from obj->>'ddl'
        and pg_get_userbyid(c.relowner) is not distinct from obj->>'owner_name'
        and c.relacl::text is not distinct from obj->>'catalog_acl'
        and 'security_invoker=true' = any(c.reloptions)
    ) then raise exception 'Reversión 2A: la vista % ha cambiado fuera del paquete', obj->>'name'; end if;
  end loop;

  foreach table_name in array scoped_tables loop
    target := to_regclass('public.' || table_name);
    if target is null then continue; end if;
    foreach policy_name in array array['security_2a_read','security_2a_insert','security_2a_update','security_2a_delete'] loop
      execute format('drop policy if exists %I on %s',policy_name,target);
    end loop;
  end loop;
  foreach table_name in array catalogs loop
    target := to_regclass('public.' || table_name);
    if target is not null then
      execute format('drop policy if exists security_2a_catalog on %s',target);
    end if;
  end loop;
  drop policy security_2a_owner_legacy on public.jugadores;
  drop policy security_2a_owner_legacy on public.partidos;
  drop policy security_2a_legacy_assets on storage.objects;

  for trigger_row in select * from (values
    ('wellness_entries','security_2a_guard_recovery'),
    ('rpe_entries','security_2a_guard_recovery'),
    ('wellness_entries','security_2a_guard_recovery_insert'),
    ('rpe_entries','security_2a_guard_recovery_insert'),
    ('partidos','security_2a_match_cts_immutable'),
    ('competitions','security_2a_competition_identity')
  ) s(table_name,trigger_name) loop
    execute format('drop trigger %I on public.%I restrict',trigger_row.trigger_name,trigger_row.table_name);
  end loop;

  -- Recupera el OID original para las dependencias y conserva el cuerpo,
  -- atributos y comentario de la mutación preexistente.
  execute 'drop function ' || original_mutation || ' restrict';
  execute 'alter function ' || internal_mutation || ' rename to mutate_match_substitution_atomic';

  for obj in select value from jsonb_array_elements(backup->'functions') loop
    signature := obj->>'signature';
    actual_oid := to_regprocedure(signature);
    select pg_get_userbyid(p.proowner) into actual_owner from pg_proc p where p.oid = actual_oid;
    if actual_owner is distinct from obj->>'owner_name' then
      execute format('alter function %s owner to %I',signature,obj->>'owner_name');
    end if;
    if signature <> original_mutation then execute obj->>'ddl'; end if;
    if exists (select 1 from pg_proc p
      cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
      where p.oid = actual_oid and a.grantor <> p.proowner)
    then raise exception 'Reversión 2A: cadena de GRANT posterior en %', signature; end if;
    execute format('set local role %I',obj->>'owner_name');
    for role_name in select distinct case when a.grantee = 0 then 'PUBLIC'
        else quote_ident(pg_get_userbyid(a.grantee)) end
      from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
      where p.oid = actual_oid
    loop
      execute format('revoke all on function %s from %s restrict',signature,role_name);
    end loop;
    for acl_entry in select value from jsonb_array_elements(obj->'execute_acl') loop
      role_name := case when acl_entry->>'grantee' is null then 'PUBLIC'
        else quote_ident(acl_entry->>'grantee') end;
      execute format('grant execute on function %s to %s%s',signature,role_name,
        case when (acl_entry->>'grantable')::boolean then ' with grant option' else '' end);
    end loop;
    execute 'reset role';
    select coalesce(jsonb_agg(jsonb_build_object(
      'grantee',case when a.grantee = 0 then null else pg_get_userbyid(a.grantee) end,
      'grantor',pg_get_userbyid(a.grantor),'grantable',a.is_grantable
    ) order by a.grantee,a.grantor),'[]'::jsonb) into observed_acl
    from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
    where p.oid = actual_oid and a.privilege_type = 'EXECUTE';
    if pg_get_functiondef(actual_oid) is distinct from obj->>'ddl'
      or observed_acl is distinct from obj->'execute_acl'
      or not exists (select 1 from pg_proc p where p.oid = actual_oid
        and pg_get_userbyid(p.proowner) = obj->>'owner_name'
        and coalesce(to_jsonb(p.proconfig),'null'::jsonb) = obj->'configuration')
    then raise exception 'Reversión 2A: definición, configuración o ACL no restaurados en %', signature; end if;
  end loop;

  for obj in select value from jsonb_array_elements(backup->'views') loop
    actual_oid := to_regclass(obj->>'name');
    select split_part(option, '=', 2) into role_name
    from jsonb_array_elements_text(case when jsonb_typeof(obj->'options') = 'array'
      then obj->'options' else '[]'::jsonb end) option
    where split_part(option, '=', 1) = 'security_invoker';
    if role_name is null then
      execute format('alter view %s reset (security_invoker)',actual_oid::regclass);
    elsif role_name in ('true','false') then
      execute format('alter view %s set (security_invoker = %s)',actual_oid::regclass,role_name);
    else raise exception 'Reversión 2A: opción de vista inválida'; end if;
    if (select coalesce(jsonb_agg(opt order by opt),'[]'::jsonb)
        from pg_class c cross join lateral unnest(c.reloptions) opt where c.oid = actual_oid)
      is distinct from
      (select coalesce(jsonb_agg(opt order by opt),'[]'::jsonb)
        from jsonb_array_elements_text(case when jsonb_typeof(obj->'options') = 'array'
          then obj->'options' else '[]'::jsonb end) opt)
    then raise exception 'Reversión 2A: configuración distinta de la capturada en %', actual_oid::regclass; end if;
  end loop;

  drop function public.security_2a_guard_recovery() restrict;
  drop function public.security_2a_competition_identity() restrict;
  drop function public.security_2a_match_cts_immutable() restrict;
  drop function public.security_2a_physio_access(uuid,uuid,date,boolean) restrict;
  drop function public.security_2a_metric_access(uuid,uuid,boolean) restrict;
  drop function public.security_2a_recovery_access(uuid,uuid,date,uuid,boolean) restrict;
  drop function public.security_2a_physical_access(uuid,boolean) restrict;
  drop function public.security_2a_player_cts(uuid,date,boolean) restrict;
  drop function public.security_2a_unlinked_player(uuid) restrict;
  drop function public.security_2a_shared_catalog() restrict;
  drop function public.security_2a_legacy_archive() restrict;
end
$rollback_2a$;

notify pgrst, 'reload schema';
commit;
