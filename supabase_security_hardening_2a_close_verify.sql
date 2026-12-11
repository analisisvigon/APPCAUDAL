-- Cierre 2A · comprobación posterior. Solo lee tablas permanentes.
-- Los resultados temporales y cambios de rol/JWT se revierten al finalizar.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '45s';
set local search_path = pg_catalog;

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
  for scenario in select * from (values
    ('sin membresía', no_match),
    ('STAFF sin CTS', (select m.user_id from public.club_memberships m where m.is_active and m.role = 'staff'
      and not exists (select 1 from public.club_team_season_permissions p
        where p.membership_id = m.id and p.club_id = m.club_id) order by m.id limit 1))
  ) s(label, user_id)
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
      execute 'set local role authenticated';
      begin
        execute format('select count(*) from public.%I',tbl) into n;
        outcome := case when n = 0 then 'OK' else 'FALLO' end;
        detail := format('Filas visibles %s',n);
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
select * from pg_temp.security_2a_results order by escenario,comprobacion;

rollback;
