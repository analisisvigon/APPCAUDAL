-- Cierre 2A · comprobación posterior. Solo lee tablas permanentes.
-- Los resultados temporales y cambios de rol/JWT se revierten al finalizar.
begin;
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
