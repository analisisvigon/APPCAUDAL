-- NEXO CLUB · Ensayo autónomo del cierre 2A para SQL Editor.
-- Ejecutar únicamente en una rama aislada, con integraciones externas desactivadas.
-- Cambiar 'no' a 'yes' en esa rama tras revisar los triggers.
begin isolation level read committed;
set local appcaudal.security_2a_isolated = 'no';
do $rehearsal$
begin
  if current_setting('appcaudal.security_2a_isolated', true) <> 'yes' then
    raise exception 'Ensayo desactivado: habilitar solo en una rama aislada revisada';
  end if;
end
$rehearsal$;
-- Cierre 2A. Ejecutar íntegro después del diagnóstico previo.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
set local search_path = pg_catalog;

do $preflight$
declare
  helper oid := to_regprocedure('public.has_authorized_staff_scope()');
  target text;
  needed text;
begin
  if current_user <> 'postgres' or auth.uid() is not null then
    raise exception '2A cierre: ejecutar como postgres sin identidad de aplicación';
  end if;
  -- La definición instalada se conserva. El diagnóstico exporta su DDL exacto.
  if helper is null or not exists (
    select 1 from pg_proc p where p.oid = helper and p.prosecdef
      and p.prorettype = 'boolean'::regtype and not p.proretset
      and p.proconfig = array['search_path=pg_catalog']
      and position('current_membership' in p.prosrc) > 0
      and has_function_privilege('authenticated', p.oid, 'execute')
      and not has_function_privilege('anon', p.oid, 'execute')
      and not has_function_privilege('service_role', p.oid, 'execute')
      and not exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
        where a.privilege_type = 'EXECUTE' and a.grantee not in (p.proowner, 'authenticated'::regrole))
  ) then raise exception '2A cierre: la firma, ACL o configuración del helper instalado difiere'; end if;

  if to_regprocedure('public.get_my_team_load_evolution(date,date)') is null
    or has_function_privilege('authenticated', to_regprocedure('public.get_my_team_load_evolution(date,date)'), 'execute')
    or has_function_privilege('anon', to_regprocedure('public.get_my_team_load_evolution(date,date)'), 'execute')
  then raise exception '2A cierre: verificar antes el bloqueo PLAYER-02/04'; end if;

  foreach target in array array['jugadores','players_database','wellness_entries','rpe_entries',
    'training_sessions','training_session_load_metrics','equipos_rivales','training_library',
    'partidos','partido_eventos_sustitucion','physio_treatments','microcycle_physical_session_links']
  loop
    if not exists (select 1 from pg_class c where c.oid = to_regclass('public.' || target) and c.relrowsecurity) then
      raise exception '2A cierre: falta tabla con RLS: %', target;
    end if;
  end loop;
  if to_regprocedure('public.is_player()') is null or to_regprocedure('public.current_jugador_id()') is null
     or to_regprocedure('public.can_read_legacy_jugador_v1(uuid,uuid,uuid)') is null
     or to_regprocedure('public.can_write_legacy_jugador_v1(uuid,uuid,uuid)') is null
     or to_regprocedure('public.can_write_match(uuid)') is null
     or to_regprocedure('public.can_read_match(uuid)') is null
     or to_regprocedure('public.get_match_substitution_events(uuid)') is null
     or to_regprocedure('public.lock_availability_cts_2a4(uuid)') is null
     or to_regprocedure('public.mutate_match_substitution_atomic(text,uuid,uuid,jsonb,integer)') is null
     or to_regprocedure('public.get_physio_player_summary()') is null
  then raise exception '2A cierre: faltan contratos CTS o RPC'; end if;
  if not exists (select 1 from pg_proc p
    where p.oid = 'public.mutate_match_substitution_atomic(text,uuid,uuid,jsonb,integer)'::regprocedure
      and p.prosecdef and p.prorettype = 'jsonb'::regtype
      and p.proconfig = array['search_path=pg_catalog'] and pg_get_userbyid(p.proowner) = 'postgres')
  then raise exception '2A cierre: revisar la implementación de sustituciones'; end if;

  foreach needed in array array['current_membership()', 'is_player()', 'current_jugador_id()',
    'can_read_club_team_season(uuid)', 'can_write_club_team_season(uuid)',
    'can_read_match(uuid)', 'can_write_match(uuid)', 'can_read_match_snapshot_v1(uuid)',
    'can_write_match_snapshot_v1(uuid)', 'legacy_jugador_in_cts_v1(uuid,uuid)',
    'legacy_jugador_in_match_cts_v1(uuid,uuid)', 'legacy_jugador_in_snapshot_cts_v1(uuid,uuid)',
    'can_read_legacy_jugador_v1(uuid,uuid,uuid)', 'can_write_legacy_jugador_v1(uuid,uuid,uuid)',
    'create_own_player_atomic_v2(uuid,uuid,jsonb,jsonb,jsonb,jsonb)',
    'save_cts_daily_training_load_4b(uuid,date,text,integer,numeric,numeric,integer,integer,integer,numeric,numeric,text,uuid)']
  loop
    if not coalesce(has_function_privilege('authenticated', to_regprocedure('public.' || needed), 'execute'), false) then
      raise exception '2A cierre: falta EXECUTE authenticated en %', needed;
    end if;
  end loop;

  foreach target in array array['wellness_entries','rpe_entries']
  loop
    if not exists (select 1 from pg_trigger t join pg_attribute a on a.attrelid = t.tgrelid
      where t.tgrelid = to_regclass('public.' || target) and t.tgname = target || '_attribute_cts_4d'
        and not t.tgisinternal and t.tgenabled in ('O','A')
        and t.tgfoid = to_regprocedure('public.attribute_collective_recovery_cts_4d()')
        and a.attname = 'club_team_season_id' and a.atttypid = 'uuid'::regtype and not a.attisdropped
        and exists (select 1 from pg_constraint k where k.conrelid = t.tgrelid
          and k.contype = 'f' and k.convalidated and k.conkey = array[a.attnum]
          and k.confrelid = 'public.club_team_seasons'::regclass
          and k.confkey = array[(select attnum from pg_attribute
            where attrelid = k.confrelid and attname = 'id' and not attisdropped)]))
    then raise exception '2A cierre: falta contrato 4D efectivo en %', target; end if;
  end loop;
end
$preflight$;

-- Las vistas legacy no deben leer con privilegios del propietario.
alter view public.global_player_coverage_by_team set (security_invoker = true);
alter view public.own_player_migration_audit set (security_invoker = true);
alter view public.player_possible_duplicates set (security_invoker = true);

-- Las filas legacy sin club solo pertenecen al archivo consultable del
-- OWNER cuando existe exactamente un club en la instalación.
create function public.security_2a_legacy_archive()
returns boolean language sql stable security definer set search_path = pg_catalog
as $fn$
  select exists (select 1 from public.current_membership() m
    where m.is_active and m.role = 'owner' and exists (
      select 1 from public.clubs c where c.id = m.club_id
        and not exists (select 1 from public.clubs other where other.id <> c.id)));
$fn$;

-- Biblioteca ABP y catálogos legacy comparten la instalación de un club.
-- En multiclub se requiere una atribución explícita antes de abrirlos.
create function public.security_2a_shared_catalog()
returns boolean language sql stable security definer set search_path = pg_catalog
as $fn$
  select public.has_authorized_staff_scope() is true and exists (
    select 1 from public.current_membership() m join public.clubs c on c.id = m.club_id
    where not exists (select 1 from public.clubs other where other.id <> c.id));
$fn$;

create function public.security_2a_unlinked_player(p_jugador_id uuid)
returns boolean language sql stable security definer set search_path = pg_catalog
as $fn$
  select public.security_2a_legacy_archive() and not exists (
    select 1 from public.legacy_jugador_cts_links_v1 link where link.jugador_id = p_jugador_id);
$fn$;

-- Ámbito de una ficha legacy y un día de servicio. La relación inequívoca
-- del jugador acredita el equipo. Las fechas nunca crean un vínculo.
create function public.security_2a_player_cts(p_jugador_id uuid, p_date date, p_write boolean)
returns uuid language sql stable security definer set search_path = pg_catalog
as $fn$
  select c.id from public.jugadores j
  join public.legacy_jugador_cts_links_v1 l on l.jugador_id = j.id
  join public.club_team_season_players r on r.id = l.club_team_season_player_id
    and r.player_id = j.global_player_id
  join public.club_team_seasons c on c.id = r.club_team_season_id
  join public.club_seasons s on s.id = c.season_id and s.club_id = c.club_id
  join public.player_team_memberships stage on stage.id = j.membership_id
    and stage.player_id = r.player_id and stage.team_id = c.team_id
  where j.id = p_jugador_id and r.voided_at is null
    and p_date between s.starts_on and s.ends_on
    and (r.joined_on is null or r.joined_on <= p_date)
    and (p_write is false or r.left_on is not null or r.has_departed is false)
    and (r.left_on is null or p_date < r.left_on)
    and not exists (select 1 from public.legacy_jugador_cts_links_v1 other
      where other.club_team_season_player_id = r.id and other.jugador_id <> j.id)
    and public.has_authorized_staff_scope() is true
    and case when p_write then public.can_write_club_team_season(c.id)
             else public.can_read_club_team_season(c.id) end;
$fn$;

create function public.security_2a_physical_access(p_session_id uuid, p_write boolean)
returns boolean language sql stable security definer set search_path = pg_catalog
as $fn$
  select public.has_authorized_staff_scope() is true
    and case when p_write then exists (
      select 1 from public.microcycle_physical_session_links l
      where l.training_session_id = p_session_id and public.can_write_club_team_season(l.club_team_season_id))
    else coalesce((select public.can_read_club_team_season(l.club_team_season_id)
      from public.microcycle_physical_session_links l where l.training_session_id = p_session_id),
      public.security_2a_legacy_archive()) end;
$fn$;

create function public.security_2a_recovery_access(
  p_cts_id uuid, p_jugador_id uuid, p_date date, p_session_id uuid, p_write boolean
)
returns boolean language sql stable security definer set search_path = pg_catalog
as $fn$
  select case when p_cts_id is null
    then p_write is false and public.security_2a_legacy_archive()
    else p_cts_id = public.security_2a_player_cts(p_jugador_id, p_date, p_write)
      and (p_session_id is null or exists (
        select 1 from public.microcycle_physical_session_links l
        join public.training_sessions s on s.id = l.training_session_id
        where s.id = p_session_id and l.club_team_season_id = p_cts_id and s.session_date = p_date
      )) end;
$fn$;

-- Antes de 4D se rechaza el cambio de identidad, incluso si 4D iba a
-- normalizar el CTS. Después de 4D se comprueba la atribución ya calculada.
create function public.security_2a_guard_recovery()
returns trigger language plpgsql security definer set search_path = pg_catalog
as $fn$
declare
  scope_id uuid;
  attached_session uuid;
begin
  if tg_when = 'BEFORE' then
    scope_id := old.club_team_season_id;
    if tg_op = 'UPDATE' then
      if (new.id,new.jugador_id,new.entry_date,new.club_team_season_id) is distinct from
         (old.id,old.jugador_id,old.entry_date,old.club_team_season_id) then
        raise exception 'La identidad y la atribución del registro son inmutables' using errcode = '23514';
      end if;
      if tg_table_name = 'rpe_entries' and to_jsonb(new)->'session_id' is distinct from to_jsonb(old)->'session_id' then
        raise exception 'La sesión de RPE es inmutable' using errcode = '23514';
      end if;
    end if;
  else
    scope_id := new.club_team_season_id;
    attached_session := (to_jsonb(new)->>'session_id')::uuid;
    if scope_id is not null and attached_session is not null
       and not exists (select 1 from public.microcycle_physical_session_links l
         join public.training_sessions s on s.id = l.training_session_id
         where s.id = attached_session and l.club_team_season_id = scope_id and s.session_date = new.entry_date)
    then raise exception 'La sesión de RPE no corresponde al CTS y fecha acreditados' using errcode = '23514'; end if;
  end if;
  if scope_id is not null then
    perform 1 from public.club_team_seasons c join public.club_seasons s
      on s.id = c.season_id and s.club_id = c.club_id
      where c.id = scope_id and s.status = 'open' for share of s;
    if not found then raise exception 'Temporada cerrada: registro de solo lectura' using errcode = '42501'; end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$fn$;

create trigger security_2a_guard_recovery before update or delete on public.wellness_entries
  for each row execute function public.security_2a_guard_recovery();
create trigger security_2a_guard_recovery before update or delete on public.rpe_entries
  for each row execute function public.security_2a_guard_recovery();
create trigger security_2a_guard_recovery_insert after insert on public.wellness_entries
  for each row execute function public.security_2a_guard_recovery();
create trigger security_2a_guard_recovery_insert after insert on public.rpe_entries
  for each row execute function public.security_2a_guard_recovery();

create function public.security_2a_metric_access(p_session_id uuid, p_jugador_id uuid, p_write boolean)
returns boolean language sql stable security definer set search_path = pg_catalog
as $fn$
  select public.security_2a_physical_access(p_session_id, p_write)
    and (p_jugador_id is null or exists (
      select 1 from public.microcycle_physical_session_links l
      join public.training_sessions s on s.id = l.training_session_id
      where s.id = p_session_id
        and l.club_team_season_id = public.security_2a_player_cts(p_jugador_id, s.session_date, p_write)
    ));
$fn$;

create function public.security_2a_physio_access(p_club_id uuid, p_jugador_id uuid, p_date date, p_write boolean)
returns boolean language sql stable security definer set search_path = pg_catalog
as $fn$
  select exists (select 1 from public.current_membership() m
    where m.is_active and m.club_id = p_club_id and (
      exists (select 1 from public.club_team_seasons c where c.club_id = p_club_id
        and c.id = public.security_2a_player_cts(p_jugador_id, p_date, p_write))
      or (p_write is false and m.role = 'owner' and public.security_2a_unlinked_player(p_jugador_id))
    ));
$fn$;

-- Actores autorizados conservan las policies existentes. Las barreras
-- restrictivas también acotan cualquier otra policy permisiva vigente.
do $policies$
declare
  spec record;
  target regclass;
  insert_rule text;
  player_column text;
begin
  for spec in select * from (values
    ('jugadores', 'public.has_authorized_staff_scope() and (public.can_read_legacy_jugador_v1(id,global_player_id,membership_id) or public.security_2a_unlinked_player(id))',
      'public.has_authorized_staff_scope() and public.can_write_legacy_jugador_v1(id,global_player_id,membership_id)', 'false'),
    ('partidos', 'public.has_authorized_staff_scope() and (public.can_read_club_team_season(club_team_season_id) or (club_team_season_id is null and public.security_2a_legacy_archive()))',
      'public.has_authorized_staff_scope() and public.can_write_club_team_season(club_team_season_id)', null),
    ('wellness_entries', 'public.security_2a_recovery_access(club_team_season_id,jugador_id,entry_date,null,false) or (public.is_player() and jugador_id = public.current_jugador_id())',
      'public.security_2a_recovery_access(club_team_season_id,jugador_id,entry_date,null,true)', null),
    ('rpe_entries', 'public.security_2a_recovery_access(club_team_season_id,jugador_id,entry_date,session_id,false) or (public.is_player() and jugador_id = public.current_jugador_id())',
      'public.security_2a_recovery_access(club_team_season_id,jugador_id,entry_date,session_id,true)', null),
    ('rpe_sync_pending', 'public.security_2a_legacy_archive()', 'false', null),
    ('training_sessions', 'public.security_2a_physical_access(id,false)', 'public.security_2a_physical_access(id,true)', 'false'),
    ('training_session_load_metrics', 'public.security_2a_metric_access(session_id,jugador_id,false)', 'public.security_2a_metric_access(session_id,jugador_id,true)', null),
    ('physio_treatments', 'public.security_2a_physio_access(club_id,player_id,treatment_date,false)', 'public.security_2a_physio_access(club_id,player_id,treatment_date,true)', null),
    ('competitions', 'public.has_authorized_staff_scope() and (club_id is null or exists (select 1 from public.current_membership() m where m.club_id = competitions.club_id))',
      'public.has_authorized_staff_scope() and (case when club_id is null then public.security_2a_shared_catalog() else exists (select 1 from public.current_membership() m where m.club_id = competitions.club_id) end)', null)
  ) as scope(table_name, read_check, write_check, insert_check)
  loop
    target := to_regclass('public.' || spec.table_name);
    if target is null then raise exception '2A cierre: falta %', spec.table_name; end if;
    if not (select relrowsecurity from pg_class where oid = target) then
      raise exception '2A cierre: revisar RLS en %', target;
    end if;
    insert_rule := coalesce(spec.insert_check, spec.write_check);
    if spec.table_name = 'partidos' then
      foreach player_column in array array['captain_player_id','goalkeeper_protocol_primary_player_id',
        'goalkeeper_protocol_secondary_player_id']
      loop
        if exists (select 1 from pg_attribute where attrelid = target and attname = player_column
            and atttypid = 'uuid'::regtype and not attisdropped) then
          insert_rule := insert_rule || format(' and (%1$I is null or public.legacy_jugador_in_cts_v1(%1$I,club_team_season_id))', player_column);
        end if;
      end loop;
    end if;
    execute format('create policy security_2a_read on %s as restrictive for select to authenticated using (%s)', target, spec.read_check);
    execute format('create policy security_2a_insert on %s as restrictive for insert to authenticated with check (%s)', target, insert_rule);
    execute format('create policy security_2a_update on %s as restrictive for update to authenticated using (%s) with check (%s)',
      target, spec.write_check, case when spec.table_name = 'partidos' then insert_rule else spec.write_check end);
    execute format('create policy security_2a_delete on %s as restrictive for delete to authenticated using (%s)', target, spec.write_check);
  end loop;
end
$policies$;

create policy security_2a_owner_legacy on public.jugadores for select to authenticated
  using (public.security_2a_unlinked_player(id));
create policy security_2a_owner_legacy on public.partidos for select to authenticated
  using (club_team_season_id is null and public.security_2a_legacy_archive());

do $shared$
declare
  name text;
  target regclass;
begin
  foreach name in array array['players_database','player_team_memberships','player_positions','player_sources',
    'player_scouting_traits','legacy_own_player_migration','legacy_rival_player_migration','player_merge_history',
    'equipos_rivales','jugadores_rivales','equipo_rival_alineacion','equipo_rival_banquillo',
    'rival_scouting_legacy_imports','rival_scouting_player_profiles','rival_scouting_profiles',
    'rival_sync_history','training_library']
  loop
    target := to_regclass('public.' || name);
    if target is null then continue; end if;
    if not (select relrowsecurity from pg_class where oid = target) then
      raise exception '2A cierre: revisar RLS en %', target;
    end if;
    execute format('create policy security_2a_catalog on %s as restrictive for all to authenticated
      using ((select public.security_2a_shared_catalog())) with check ((select public.security_2a_shared_catalog()))', target);
  end loop;
end
$shared$;

-- Verifica que las dependencias directas descubiertas están en el manifiesto.
-- Las referencias nullable de scouting conservan sus documentos sin partido.
do $matches$
declare
  names text[] := array['partido_estadisticas_jugador','partido_eventos_gol','match_quick_events',
    'partido_alineacion_slots','partido_eventos_sistema','partido_snapshots_tacticos',
    'partido_snapshot_tactico_slots','partido_eventos_post','partido_convocados',
    'partido_notas_individuales_pre','partido_eventos_sustitucion','match_set_piece_diagrams',
    'match_set_piece_notes','match_set_piece_takers','season_memory_match_videos',
    'season_memory_match_video_revisions','jugador_suspension_consumptions',
    'rival_scouting_evidence','rival_scouting_connections'];
  target regclass;
  name text;
  edge text;
  reads text;
  writes text;
begin
  if exists (
    select 1 from pg_constraint k join pg_class c on c.oid = k.conrelid
    join pg_namespace n on n.oid = c.relnamespace
    where k.contype = 'f' and k.confrelid in ('public.partidos'::regclass,
      to_regclass('public.partido_snapshots_tacticos'))
      and n.nspname = 'public' and c.relname <> all (names)
      and (has_table_privilege('authenticated', c.oid, 'select,insert,update,delete')
        or has_any_column_privilege('authenticated', c.oid, 'select,insert,update'))
  ) then raise exception '2A cierre: dependencia de partido no inventariada. Ejecutar el diagnóstico'; end if;
  foreach name in array names loop
    target := to_regclass('public.' || name);
    if target is null then continue; end if;
    edge := case when name = 'partido_snapshot_tactico_slots' then 'snapshot_id' else 'partido_id' end;
    if not exists (select 1 from pg_attribute where attrelid = target and attname = edge
        and atttypid = 'uuid'::regtype and not attisdropped)
      or not (select relrowsecurity from pg_class where oid = target)
    then raise exception '2A cierre: revisar la relación de partido o RLS en %', target; end if;
    reads := case when edge = 'snapshot_id' then 'public.can_read_match_snapshot_v1(snapshot_id)'
                  else 'public.can_read_match(partido_id)' end;
    writes := case when edge = 'snapshot_id' then 'public.can_write_match_snapshot_v1(snapshot_id)'
                   else 'public.can_write_match(partido_id)' end;
    if name in ('rival_scouting_evidence','rival_scouting_connections') then
      reads := '(' || reads || ' or (partido_id is null and public.security_2a_shared_catalog()))';
      writes := '(' || writes || ' or (partido_id is null and public.security_2a_shared_catalog()))';
    end if;
    if name <> 'jugador_suspension_consumptions' and exists (
      select 1 from pg_attribute where attrelid = target and attname = 'jugador_id'
        and atttypid = 'uuid'::regtype and not attisdropped
    ) then
      writes := writes || case when edge = 'snapshot_id'
        then ' and (jugador_id is null or public.legacy_jugador_in_snapshot_cts_v1(jugador_id,snapshot_id))'
        else ' and (jugador_id is null or public.legacy_jugador_in_match_cts_v1(jugador_id,partido_id))' end;
    end if;
    execute format('create policy security_2a_read on %s as restrictive for select to authenticated
      using ((select public.has_authorized_staff_scope()) and (%s))', target, reads);
    execute format('create policy security_2a_insert on %s as restrictive for insert to authenticated
      with check ((select public.has_authorized_staff_scope()) and (%s))', target, writes);
    execute format('create policy security_2a_update on %s as restrictive for update to authenticated
      using ((select public.has_authorized_staff_scope()) and (%s))
      with check ((select public.has_authorized_staff_scope()) and (%s))', target, writes, writes);
    execute format('create policy security_2a_delete on %s as restrictive for delete to authenticated
      using ((select public.has_authorized_staff_scope()) and (%s))', target, writes);
  end loop;
end
$matches$;

-- Impide cambiar la pertenencia de un partido para acceder a sus hijos.
create function public.security_2a_match_cts_immutable()
returns trigger language plpgsql set search_path = pg_catalog
as $fn$
begin
  if old.club_team_season_id is distinct from new.club_team_season_id then
    raise exception 'El CTS del partido es inmutable' using errcode = '23514';
  end if;
  return new;
end
$fn$;
create trigger security_2a_match_cts_immutable before update on public.partidos
  for each row execute function public.security_2a_match_cts_immutable();

-- Los logos se administran como hasta ahora. La clasificación disciplinaria
-- y su ámbito solo los puede mantener el propietario/administrador del club.
create function public.security_2a_competition_identity()
returns trigger language plpgsql set search_path = pg_catalog
as $fn$
declare
  classification_changed boolean;
begin
  if auth.uid() is null and current_user = 'postgres' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  classification_changed := case tg_op
    when 'INSERT' then new.competition_type is not null and new.competition_type is distinct from
      case new.key when 'friendly' then 'friendly' when 'league' then 'official'
        when 'copa_rfef' then 'official' when 'playoff' then 'official' end
    when 'UPDATE' then (new.id,new.key,new.club_id,new.competition_type)
      is distinct from (old.id,old.key,old.club_id,old.competition_type)
    else true end;
  if classification_changed and not exists (select 1 from public.current_membership() m
      where m.is_active and m.role in ('owner','admin')) then
    raise exception 'Sin permiso para modificar la clasificación de competición' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$fn$;
create trigger security_2a_competition_identity before insert or update or delete on public.competitions
  for each row execute function public.security_2a_competition_identity();

-- La consulta existente conserva su JSON y queda sometida a RLS.
alter function public.get_match_substitution_events(uuid) security invoker;
revoke all on function public.get_match_substitution_events(uuid) from public, anon, authenticated;
grant execute on function public.get_match_substitution_events(uuid) to authenticated;

-- Conserva el cuerpo instalado y encapsula la mutación tras el control CTS.
alter function public.mutate_match_substitution_atomic(text,uuid,uuid,jsonb,integer)
  rename to mutate_match_substitution_atomic_internal_2a;
revoke all on function public.mutate_match_substitution_atomic_internal_2a(text,uuid,uuid,jsonb,integer)
  from public, anon, authenticated, service_role;
create function public.mutate_match_substitution_atomic(
  p_operation text, p_partido_id uuid, p_event_id uuid, p_event jsonb, p_match_duration integer default null
) returns jsonb language plpgsql security definer set search_path = pg_catalog
as $fn$
declare
  scope_id uuid;
begin
  if public.has_authorized_staff_scope() is not true or public.can_write_match(p_partido_id) is not true then
    raise exception 'Partido sin permiso de escritura' using errcode = '42501';
  end if;
  select p.club_team_season_id into scope_id from public.partidos p where p.id = p_partido_id;
  -- El helper instalado en 2A.4 bloquea temporada, membresía y asignación.
  perform public.lock_availability_cts_2a4(scope_id);
  perform 1 from public.partidos p where p.id = p_partido_id and p.club_team_season_id = scope_id for update of p;
  if not found or public.can_write_match(p_partido_id) is not true then
    raise exception 'Partido sin permiso de escritura' using errcode = '42501';
  end if;
  return public.mutate_match_substitution_atomic_internal_2a(
    p_operation,p_partido_id,p_event_id,p_event,p_match_duration);
end
$fn$;

-- Mantiene el contrato JSON del frontend. RLS filtra tanto los totales como
-- el desglose por zona, sin repetir comprobaciones de autorización aparte.
create or replace function public.get_physio_player_summary()
returns table (player_id uuid, player_name text, player_shirt_name text, player_number text,
  total_treatments bigint, total_treatment_days bigint, last_treatment_date date,
  body_area_counts jsonb, new_count bigint, follow_up_count bigint)
language sql stable security invoker set search_path = pg_catalog
as $fn$
  with visible as (
    select t.player_id, t.treatment_date, t.body_area, t.case_type
    from public.physio_treatments t
  ), areas as (
    select v.player_id, v.body_area, count(*) as n from visible v group by v.player_id, v.body_area
  )
  select v.player_id, j.name::text, j.shirt_name::text, j.number::text,
    count(*), count(distinct v.treatment_date), max(v.treatment_date),
    (select jsonb_agg(jsonb_build_object('body_area', a.body_area, 'treatment_count', a.n)
      order by a.n desc, a.body_area) from areas a where a.player_id = v.player_id),
    count(*) filter (where v.case_type = 'new'), count(*) filter (where v.case_type = 'follow_up')
  from visible v join public.jugadores j on j.id = v.player_id
  group by v.player_id, j.name, j.shirt_name, j.number
  order by count(*) desc, j.name, v.player_id;
$fn$;

create policy security_2a_legacy_assets on storage.objects as restrictive for all to authenticated
  using (bucket_id not in ('escudos','rival-player-assets','competition-assets','jugadores')
    or (select public.security_2a_shared_catalog()))
  with check (bucket_id not in ('escudos','rival-player-assets','competition-assets','jugadores')
    or (select public.security_2a_shared_catalog()));

revoke all on function public.security_2a_legacy_archive(), public.security_2a_shared_catalog(),
  public.security_2a_unlinked_player(uuid), public.security_2a_player_cts(uuid,date,boolean),
  public.security_2a_physical_access(uuid,boolean), public.security_2a_recovery_access(uuid,uuid,date,uuid,boolean),
  public.security_2a_guard_recovery(),
  public.security_2a_metric_access(uuid,uuid,boolean),
  public.security_2a_physio_access(uuid,uuid,date,boolean), public.security_2a_match_cts_immutable(),
  public.security_2a_competition_identity(),
  public.mutate_match_substitution_atomic(text,uuid,uuid,jsonb,integer),
  public.get_physio_player_summary() from public, anon, authenticated, service_role;
grant execute on function public.security_2a_legacy_archive(), public.security_2a_shared_catalog(),
  public.security_2a_unlinked_player(uuid), public.security_2a_physical_access(uuid,boolean),
  public.security_2a_recovery_access(uuid,uuid,date,uuid,boolean), public.security_2a_physio_access(uuid,uuid,date,boolean),
  public.security_2a_metric_access(uuid,uuid,boolean),
  public.mutate_match_substitution_atomic(text,uuid,uuid,jsonb,integer),
  public.get_physio_player_summary() to authenticated;


-- Cierre 2A · comprobación posterior. Solo lee tablas permanentes.
-- Los resultados temporales y cambios de rol/JWT se revierten al finalizar.
set local lock_timeout = '3s';
set local statement_timeout = '45s';
set local search_path = pg_catalog;
-- En producción dejar esta opción sin activar. El ensayo autónomo la activa en una rama aislada.

select pg_get_functiondef(p.oid) as ddl_instalado, md5(pg_get_functiondef(p.oid)) as huella_ddl
from pg_proc p where p.oid = to_regprocedure('public.has_authorized_staff_scope()');

select n.nspname as esquema, c.relname as tabla, c.relrowsecurity as rls,
  count(*) filter (where not p.polpermissive and p.polname like 'security_2a_%') as barreras_restrictivas,
  array_agg(p.polname order by p.polname) filter (where p.polname like 'security_2a_%') as barreras
from pg_class c join pg_namespace n on n.oid = c.relnamespace
join pg_policy p on p.polrelid = c.oid
where n.nspname in ('public','storage')
group by n.nspname,c.relname,c.relrowsecurity
having bool_or(p.polname like 'security_2a_%')
order by n.nspname,c.relname;

with expected(signature, can_execute, definer) as (values
 ('public.has_authorized_staff_scope()',true,true),
 ('public.get_physio_player_summary()',true,false),
 ('public.get_match_substitution_events(uuid)',true,false),
 ('public.mutate_match_substitution_atomic(text,uuid,uuid,jsonb,integer)',true,true),
 ('public.mutate_match_substitution_atomic_internal_2a(text,uuid,uuid,jsonb,integer)',false,true),
 ('public.get_my_team_load_evolution(date,date)',false,true)
)
select e.signature, coalesce(p.prosecdef = e.definer
  and has_function_privilege('authenticated',p.oid,'execute') = e.can_execute
  and not has_function_privilege('anon',p.oid,'execute'),false) as contrato_correcto
from expected e left join pg_proc p on p.oid = to_regprocedure(e.signature)
order by e.signature;

select c.oid::regclass as vista, coalesce('security_invoker=true' = any(c.reloptions),false) as aplica_rls_del_actor
from pg_class c where c.oid in (
  'public.global_player_coverage_by_team'::regclass,'public.own_player_migration_audit'::regclass,
  'public.player_possible_duplicates'::regclass);

select
  to_regclass('public.suspension_cycle_context_2a4') is not null as contexto_sanciones_presente,
  coalesce((select p.prosrc like '%OLD.id%' and p.prosrc like '%OLD.jugador_id%'
    from pg_proc p where p.oid = to_regprocedure('public.invalidate_suspension_link_2a4()')),false) as san_01_presente,
  not has_table_privilege('authenticated','public.jugador_suspension_consumptions','insert,update,delete')
    and not has_any_column_privilege('authenticated','public.jugador_suspension_consumptions','insert,update') as historial_solo_lectura,
  (select rolbypassrls from pg_roles where rolname = 'service_role') as forms_canal_bypass,
  has_table_privilege('service_role','public.wellness_entries','select')
    and has_table_privilege('service_role','public.wellness_entries','insert')
    and has_table_privilege('service_role','public.wellness_entries','update')
    and has_table_privilege('service_role','public.rpe_entries','select')
    and has_table_privilege('service_role','public.rpe_entries','insert')
    and has_table_privilege('service_role','public.rpe_entries','update') as forms_grants_conservados;

create temporary table security_2a_results (
  escenario text, comprobacion text, resultado text, detalle text
) on commit drop;

do $verify$
declare
  scenario record;
  tbl text;
  n bigint;
  total bigint;
  outcome text;
  detail text;
  no_match uuid;
begin
  if auth.uid() is not null or current_user <> 'postgres' then
    raise exception 'Ejecutar como postgres sin identidad de aplicación';
  end if;
  -- UUID sintético que se comprueba que no existe. No se toca ninguna fila.
  loop
    no_match := gen_random_uuid();
    exit when not exists (select 1 from public.partidos p where p.id = no_match)
      and not exists (select 1 from public.club_memberships m where m.user_id = no_match);
  end loop;
  for scenario in select 'sin membresía' as label, no_match as user_id
  loop
    if scenario.user_id is null then
      insert into pg_temp.security_2a_results values (scenario.label,'identidad','OMITIDO','El catálogo no ofrece ese caso');
      continue;
    end if;
    perform set_config('request.jwt.claim.sub', scenario.user_id::text, true);
    perform set_config('request.jwt.claim.role', 'authenticated', true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub',scenario.user_id,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    outcome := case when public.has_authorized_staff_scope() is false then 'OK' else 'FALLO' end;
    execute 'reset role';
    insert into pg_temp.security_2a_results values (scenario.label,'helper',outcome,'Debe devolver false');

    foreach tbl in array array['jugadores','players_database','wellness_entries','rpe_entries',
      'training_sessions','training_session_load_metrics','equipos_rivales','training_library',
      'training_tasks','partidos','partido_eventos_sustitucion','physio_treatments']
    loop
      execute format('select count(*) from public.%I',tbl) into total;
      execute 'set local role authenticated';
      begin
        execute format('select count(*) from public.%I',tbl) into n;
        outcome := case when n <> 0 then 'FALLO' when total = 0 then 'OMITIDO' else 'OK' end;
        detail := case when total = 0 then 'Tabla vacía' else format('Filas visibles %s',n) end;
      exception when insufficient_privilege then
        outcome := 'OK'; detail := 'SELECT denegado';
      end;
      execute 'reset role';
      insert into pg_temp.security_2a_results values (scenario.label,tbl,outcome,detail);
    end loop;
    execute 'set local role authenticated';
    begin
      perform public.mutate_match_substitution_atomic('materialize',no_match,null,null,null);
      outcome := 'FALLO';
    exception when insufficient_privilege then
      outcome := 'OK';
    end;
    execute 'reset role';
    insert into pg_temp.security_2a_results values (scenario.label,'RPC mutación sustituciones',outcome,
      'Solicitud sobre ID sintético inexistente debe denegarse antes de mutar');
  end loop;

  for scenario in
    select * from (values
      ('OWNER sobre temporada cerrada', (select m.user_id from public.club_memberships m
        where m.is_active and m.role = 'owner' and exists (
          select 1 from public.club_team_seasons c join public.club_seasons s on s.id = c.season_id
            and s.club_id = c.club_id where c.club_id = m.club_id and s.status = 'closed') order by m.id limit 1)),
      ('STAFF con CTS abierto', (select m.user_id from public.club_memberships m
        join public.club_team_season_permissions p on p.membership_id = m.id and p.club_id = m.club_id
        join public.club_team_seasons c on c.id = p.club_team_season_id and c.club_id = p.club_id
        join public.club_seasons s on s.id = c.season_id and s.club_id = c.club_id
        where m.is_active and m.role = 'staff' and s.status = 'open' order by m.id limit 1))
    ) cases(label,user_id)
  loop
    if scenario.user_id is null then
      insert into pg_temp.security_2a_results values (scenario.label,'permisos CTS','OMITIDO','El catálogo no ofrece ese caso');
      continue;
    end if;
    select c.id into no_match from public.club_team_seasons c
    join public.club_seasons s on s.id = c.season_id and s.club_id = c.club_id
    join public.club_memberships m on m.club_id = c.club_id and m.user_id = scenario.user_id and m.is_active
    where (m.role = 'owner' and s.status = 'closed') or (
      m.role = 'staff' and s.status = 'open' and exists (
        select 1 from public.club_team_season_permissions p where p.membership_id = m.id
          and p.club_id = m.club_id and p.club_team_season_id = c.id))
    order by c.id limit 1;
    perform set_config('request.jwt.claim.sub', scenario.user_id::text, true);
    perform set_config('request.jwt.claim.role', 'authenticated', true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub',scenario.user_id,'role','authenticated')::text, true);
    execute 'set local role authenticated';
    outcome := case when public.has_authorized_staff_scope() is true
      and public.can_read_club_team_season(no_match) is true
      and public.can_write_club_team_season(no_match) is not distinct from (scenario.label = 'STAFF con CTS abierto')
      then 'OK' else 'FALLO' end;
    execute 'reset role';
    insert into pg_temp.security_2a_results values (scenario.label,'permisos CTS',outcome,
      'Lectura permitida. Escritura condicionada al estado de la temporada');
  end loop;
end
$verify$;

-- Ensayo con datos sintéticos. Solo se habilita en una rama aislada revisada.
do $write_verify$
declare
  scope record;
  actor record;
  sample_day date;
  sample_player uuid;
  sample_match uuid;
  sample_session uuid;
  sample_staff_player uuid;
  sample_staff_date date;
  closed_season uuid := gen_random_uuid();
  closed_scope uuid := gen_random_uuid();
  closed_player uuid := gen_random_uuid();
  closed_outcome text;
  sample_competition_key text;
  sample_competition uuid;
  permission_before jsonb;
  permission_after jsonb;
  changed bigint;
  tbl text;
  count_before bigint;
  count_after bigint;
  outcomes jsonb := '{}'::jsonb;
  entry record;
begin
  if current_setting('appcaudal.security_2a_isolated', true) is distinct from 'yes' then
    insert into pg_temp.security_2a_results values ('ensayo aislado','escritura y revocación','OMITIDO',
      'Ejecutar el ensayo autónomo en una rama aislada');
    return;
  end if;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{}', true);
  select c.id as cts_id, c.club_id, c.team_id, s.starts_on, s.ends_on, e.name as team_name,
    staff.id as staff_membership_id, staff.user_id as staff_user_id,
    owner.id as owner_membership_id, owner.user_id as owner_user_id
  into scope
  from public.club_team_season_permissions p
  join public.club_memberships staff on staff.id = p.membership_id and staff.club_id = p.club_id
    and staff.is_active and staff.role = 'staff'
  join public.club_team_seasons c on c.id = p.club_team_season_id and c.club_id = p.club_id
  join public.club_seasons s on s.id = c.season_id and s.club_id = c.club_id and s.status = 'open'
  join public.equipos_rivales e on e.id = c.team_id and e.team_kind = 'own'
  join public.club_memberships owner on owner.club_id = c.club_id and owner.is_active and owner.role = 'owner'
  order by c.id,staff.id,owner.id limit 1;
  if not found then
    insert into pg_temp.security_2a_results values ('ensayo aislado','escritura y revocación','OMITIDO',
      'No existe un CTS abierto con OWNER y STAFF asignado');
    return;
  end if;

  for actor in select * from (values ('OWNER',scope.owner_user_id), ('STAFF autorizado',scope.staff_user_id)) a(label,user_id)
  loop
    sample_player := gen_random_uuid();
    sample_match := gen_random_uuid();
    sample_session := null;
    sample_competition := gen_random_uuid();
    select candidate.key into sample_competition_key
      from (values ('league'),('copa_rfef'),('playoff'),('friendly')) as candidate(key)
      where not exists (select 1 from public.competitions c where c.key = candidate.key)
      order by candidate.key limit 1;
    -- Evita actualizar cargas existentes, inclusive cuando OCC ya protegía esa fecha.
    select day::date into sample_day
    from generate_series(scope.starts_on::timestamp,scope.ends_on::timestamp,interval '1 day') day
    where not exists (select 1 from public.microcycle_physical_session_links l
      join public.training_sessions s on s.id = l.training_session_id
      where l.club_team_season_id = scope.cts_id and s.session_date = day::date)
    order by day limit 1;
    if sample_day is null then
      insert into pg_temp.security_2a_results values (actor.label,'carga 4B','OMITIDO','Sin un día libre para una carga sintética');
      sample_day := scope.starts_on;
    else
      execute 'set local role authenticated';
      perform set_config('request.jwt.claim.sub',actor.user_id::text,true);
      perform set_config('request.jwt.claim.role','authenticated',true);
      perform set_config('request.jwt.claims',jsonb_build_object('sub',actor.user_id,'role','authenticated')::text,true);
      begin
        sample_session := (public.save_cts_daily_training_load_4b(scope.cts_id,sample_day,'training',
          20,null,null,null,null,null,null,null,'Ensayo 2A',null)->'session'->>'id')::uuid;
        if sample_session is null or not exists (select 1 from public.training_sessions where id = sample_session)
          or not exists (select 1 from public.training_session_load_metrics where session_id = sample_session) then
          raise exception 'La sesión o métrica no está disponible bajo RLS';
        end if;
        if (public.save_cts_daily_training_load_4b(scope.cts_id,sample_day,'training',
          21,null,null,null,null,null,null,null,'Corrección ensayo 2A',sample_session)->'session'->>'id')::uuid
            is distinct from sample_session then
          raise exception 'El guardado de una corrección no conservó la sesión';
        end if;
        outcomes := outcomes || jsonb_build_object('carga 4B','OK');
      exception when others then
        sample_session := null;
        outcomes := outcomes || jsonb_build_object('carga 4B','FALLO ' || sqlstate || ': ' || sqlerrm);
      end;
      execute 'reset role';
    end if;
    perform set_config('request.jwt.claim.sub',actor.user_id::text,true);
    perform set_config('request.jwt.claim.role','authenticated',true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',actor.user_id,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    if sample_competition_key is not null then
      begin
        insert into public.competitions (id,key,name,competition_type)
        values (sample_competition,sample_competition_key,'Fixture 2A',
          case sample_competition_key when 'friendly' then 'friendly' else 'official' end);
        insert into public.competitions (id,key,name,logo_url)
          values (sample_competition,sample_competition_key,'Fixture 2A','https://example.invalid/fixture.png')
          on conflict (key) do update set logo_url = excluded.logo_url;
        if not found or not exists (select 1 from public.competitions c
            where c.id = sample_competition and c.logo_url is not null) then
          raise exception 'La competición sintética no pudo recibir el escudo';
        end if;
        outcomes := outcomes || jsonb_build_object('alta y logo de competición','OK');
      exception when others then
        outcomes := outcomes || jsonb_build_object('alta y logo de competición','FALLO ' || sqlstate || ': ' || sqlerrm);
      end;
    else
      outcomes := outcomes || jsonb_build_object('alta y logo de competición','OMITIDO: las claves permitidas ya existen');
    end if;
    begin
      perform public.create_own_player_atomic_v2(scope.cts_id,sample_player,
        jsonb_build_object('name','Fixture 2A ' || sample_player::text,'startDate',sample_day));
      update public.jugadores set google_forms_name = 'Alias ensayo 2A' where id = sample_player;
      if not found or not exists (select 1 from public.jugadores where id = sample_player) then
        raise exception 'No se pudo editar o releer el alta';
      end if;
      if actor.label = 'STAFF autorizado' then sample_staff_player := sample_player; end if;
      outcomes := outcomes || jsonb_build_object('alta y edición Plantilla','OK');
    exception when others then
      outcomes := outcomes || jsonb_build_object('alta y edición Plantilla','FALLO ' || sqlstate || ': ' || sqlerrm);
    end;
    if outcomes->>'alta y edición Plantilla' = 'OK' then
      begin
        insert into public.wellness_entries (jugador_id,entry_date,comment) values (sample_player,sample_day,'Ensayo 2A');
        insert into public.rpe_entries (jugador_id,entry_date,rpe,comment) values (sample_player,sample_day,3,'Ensayo 2A');
        update public.rpe_entries set rpe = 4 where jugador_id = sample_player and entry_date = sample_day;
        if not found or not exists (select 1 from public.rpe_entries where jugador_id = sample_player
            and club_team_season_id = scope.cts_id and rpe = 4 and session_id is null)
          or not exists (select 1 from public.wellness_entries where jugador_id = sample_player
            and club_team_season_id = scope.cts_id) then
          raise exception 'RPE diario o Wellness inaccesible o sin CTS';
        end if;
        update public.wellness_entries set comment = 'Corrección ensayo 2A' where jugador_id = sample_player;
        if not found then raise exception 'No se pudo corregir Wellness'; end if;
        if actor.label = 'STAFF autorizado' then sample_staff_date := sample_day; end if;
        outcomes := outcomes || jsonb_build_object('alta y edición 4D','OK');
      exception when others then
        outcomes := outcomes || jsonb_build_object('alta y edición 4D','FALLO ' || sqlstate || ': ' || sqlerrm);
      end;
      if outcomes->>'alta y edición 4D' = 'OK' then
        begin
          update public.rpe_entries set club_team_season_id = null where jugador_id = sample_player;
          outcomes := outcomes || jsonb_build_object('atribución RPE inmutable','FALLO: cambio no rechazado');
        exception when check_violation then
          outcomes := outcomes || jsonb_build_object('atribución RPE inmutable','OK');
        when others then
          outcomes := outcomes || jsonb_build_object('atribución RPE inmutable','FALLO ' || sqlstate || ': ' || sqlerrm);
        end;
      end if;
      begin
        insert into public.physio_treatments (player_id,treatment_date,body_area,reason,treatment_types,case_type,availability_status)
        values (sample_player,sample_day,'hamstrings','Ensayo 2A',array['manual_therapy'],'new','available');
        if not exists (select 1 from public.get_physio_player_summary() summary where summary.player_id = sample_player) then
          raise exception 'El resumen no incluye el tratamiento sintético';
        end if;
        outcomes := outcomes || jsonb_build_object('alta y resumen Fisio','OK');
      exception when others then
        outcomes := outcomes || jsonb_build_object('alta y resumen Fisio','FALLO ' || sqlstate || ': ' || sqlerrm);
      end;
    else
      outcomes := outcomes || jsonb_build_object('alta y edición 4D','OMITIDO: falló el alta del jugador',
        'alta y resumen Fisio','OMITIDO: falló el alta del jugador');
    end if;
    begin
      insert into public.partidos (id,club_team_season_id,date,time,type,round,stadium,opponent,is_home,home_team,away_team,status)
      values (sample_match,scope.cts_id,sample_day,'12:00','Liga','','','Fixture 2A',true,scope.team_name,'Fixture 2A','Previa');
      update public.partidos set stadium = 'Corrección ensayo 2A' where id = sample_match;
      if not found or not exists (select 1 from public.partidos where id = sample_match) then
        raise exception 'No se pudo editar o releer el partido';
      end if;
      outcomes := outcomes || jsonb_build_object('alta y edición Partidos','OK');
    exception when others then
      outcomes := outcomes || jsonb_build_object('alta y edición Partidos','FALLO ' || sqlstate || ': ' || sqlerrm);
    end;
    execute 'reset role';
    for entry in select * from jsonb_each_text(outcomes) loop
      insert into pg_temp.security_2a_results values (actor.label,entry.key,split_part(entry.value,' ',1),
        case when entry.value = 'OK' then 'Escritura/lectura sintética bajo RLS' else entry.value end);
    end loop;
    outcomes := '{}'::jsonb;
  end loop;

  if sample_staff_date is not null then
    perform set_config('request.jwt.claim.sub','',true);
    perform set_config('request.jwt.claim.role','service_role',true);
    perform set_config('request.jwt.claims','{"role":"service_role"}',true);
    execute 'set local role service_role';
    begin
      insert into public.wellness_entries (jugador_id,entry_date,comment)
      values (sample_staff_player,sample_staff_date,'Corrección Forms ensayo 2A')
      on conflict (jugador_id,entry_date) do update set comment = excluded.comment;
      if not exists (select 1 from public.wellness_entries where jugador_id = sample_staff_player
        and entry_date = sample_staff_date and club_team_season_id = scope.cts_id
        and comment = 'Corrección Forms ensayo 2A') then
        raise exception 'El canal de Forms no conservó la atribución de la respuesta';
      end if;
      outcomes := jsonb_build_object('corrección Forms por UPSERT','OK');
    exception when others then
      outcomes := jsonb_build_object('corrección Forms por UPSERT','FALLO ' || sqlstate || ': ' || sqlerrm);
    end;
    execute 'reset role';
    for entry in select * from jsonb_each_text(outcomes) loop
      insert into pg_temp.security_2a_results values ('service_role',entry.key,split_part(entry.value,' ',1),
        case when entry.value = 'OK' then 'Escritura sintética con el rol de integración' else entry.value end);
    end loop;
    outcomes := '{}'::jsonb;
  else
    insert into pg_temp.security_2a_results values ('service_role','corrección Forms por UPSERT','OMITIDO',
      'No se creó la respuesta sintética del STAFF');
  end if;

  begin
    insert into public.club_seasons (id,club_id,code,label,starts_on,ends_on,is_active,status)
    values (closed_season,scope.club_id,'fixture-' || closed_season::text,'Fixture 2A',
      scope.starts_on,scope.ends_on,false,'open');
    insert into public.club_team_seasons (id,club_id,team_id,season_id)
    values (closed_scope,scope.club_id,scope.team_id,closed_season);
    perform set_config('request.jwt.claim.sub',scope.owner_user_id::text,true);
    perform set_config('request.jwt.claim.role','authenticated',true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',scope.owner_user_id,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    perform public.create_own_player_atomic_v2(closed_scope,closed_player,
      jsonb_build_object('name','Fixture 2A ' || closed_player::text,'startDate',scope.starts_on));
    insert into public.rpe_entries (jugador_id,entry_date,rpe) values (closed_player,scope.starts_on,3);
    execute 'reset role';
    update public.club_seasons set status = 'closed', closed_at = clock_timestamp(),
      closed_by_membership_id = scope.owner_membership_id where id = closed_season;
    execute 'set local role authenticated';
    if not exists (select 1 from public.rpe_entries where jugador_id = closed_player
        and club_team_season_id = closed_scope) then
      raise exception 'La temporada cerrada perdió la lectura autorizada';
    end if;
    begin
      update public.rpe_entries set rpe = 5 where jugador_id = closed_player;
      get diagnostics changed = row_count;
    exception when insufficient_privilege then changed := 0;
    end;
    if changed <> 0 then raise exception 'Se pudo modificar la temporada cerrada'; end if;
    begin
      perform public.save_cts_daily_training_load_4b(closed_scope,scope.starts_on,'training',
        20,null,null,null,null,null,null,null,'Ensayo cerrado',null);
      raise exception 'Se pudo registrar carga en temporada cerrada';
    exception when insufficient_privilege then null;
    end;
    execute 'reset role';
    closed_outcome := 'OK';
  exception when others then
    closed_outcome := 'FALLO ' || sqlstate || ': ' || sqlerrm;
  end;
  insert into pg_temp.security_2a_results values ('OWNER','temporada sintética cerrada',
    split_part(closed_outcome,' ',1),case when closed_outcome = 'OK'
      then 'RPE visible, UPDATE y alta 4B bloqueados' else closed_outcome end);

  -- Subtransacción con ROLLBACK implícito. Se verifica la restitución de
  -- todas las filas de permisos, sin recrear manualmente ninguna asignación.
  select jsonb_agg(to_jsonb(p) order by p.id) into permission_before
  from public.club_team_season_permissions p where p.membership_id = scope.staff_membership_id;
  begin
    delete from public.club_team_season_permissions p where p.membership_id = scope.staff_membership_id;
    get diagnostics changed = row_count;
    if changed = 0 then raise exception 'No se retiraron asignaciones'; end if;
    perform set_config('request.jwt.claim.sub',scope.staff_user_id::text,true);
    perform set_config('request.jwt.claim.role','authenticated',true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',scope.staff_user_id,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    if public.has_authorized_staff_scope() is distinct from false
      or public.can_read_club_team_season(scope.cts_id) is distinct from false then
      raise exception 'El CTS sigue autorizado después de la retirada';
    end if;
    execute 'reset role';
    foreach tbl in array array['jugadores','players_database','wellness_entries','rpe_entries',
      'training_sessions','training_session_load_metrics','equipos_rivales','training_library',
      'training_tasks','partidos','partido_eventos_sustitucion','physio_treatments']
    loop
      execute format('select count(*) from public.%I',tbl) into count_before;
      execute 'set local role authenticated';
      begin
        execute format('select count(*) from public.%I',tbl) into count_after;
      exception when insufficient_privilege then count_after := 0;
      end;
      execute 'reset role';
      outcomes := outcomes || jsonb_build_object(tbl,
        case when count_after <> 0 then 'FALLO: filas visibles'
             when count_before = 0 then 'OMITIDO: tabla vacía incluso con administración'
             else 'OK' end);
    end loop;
    execute 'set local role authenticated';
    if sample_staff_player is not null then
      begin
        update public.jugadores set google_forms_name = 'Cambio denegado' where id = sample_staff_player;
        get diagnostics changed = row_count;
      exception when insufficient_privilege then changed := 0;
      end;
      outcomes := outcomes || jsonb_build_object('escritura en ficha sintética',
        case when changed = 0 then 'OK' else 'FALLO: se modificó la ficha' end);
    end if;
    if sample_staff_date is not null then
      begin
        update public.rpe_entries set rpe = 9 where jugador_id = sample_staff_player and entry_date = sample_staff_date;
        get diagnostics changed = row_count;
      exception when insufficient_privilege then changed := 0;
      end;
      outcomes := outcomes || jsonb_build_object('escritura en RPE sintético',
        case when changed = 0 then 'OK' else 'FALLO: se modificó el RPE' end);
    end if;
    execute 'reset role';
    raise exception 'Fin de simulación de revocación' using errcode = 'ZA201';
  exception
    when sqlstate 'ZA201' then null;
    when others then outcomes := outcomes || jsonb_build_object('revocación','FALLO ' || sqlstate || ': ' || sqlerrm);
  end;
  select jsonb_agg(to_jsonb(p) order by p.id) into permission_after
  from public.club_team_season_permissions p where p.membership_id = scope.staff_membership_id;
  outcomes := outcomes || jsonb_build_object('asignaciones restituidas',
    case when permission_before is not null and permission_before is not distinct from permission_after
      then 'OK' else 'FALLO: asignaciones distintas del estado anterior' end);
  for entry in select * from jsonb_each_text(outcomes) loop
    insert into pg_temp.security_2a_results values ('STAFF con asignaciones retiradas',entry.key,
      split_part(entry.value,' ',1),case when entry.value = 'OK' then 'Verificado' else entry.value end);
  end loop;
end
$write_verify$;
select * from pg_temp.security_2a_results order by escenario,comprobacion;

rollback;
