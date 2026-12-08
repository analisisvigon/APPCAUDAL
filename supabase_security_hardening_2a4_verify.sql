-- NEXO CLUB · Seguridad 2A.4 · Solo lectura. Ejecutar antes y después.
begin read only;

select count(*) filter (where availability_status = 'suspended'
      or suspension_matches_remaining <> 0 or suspension_cycle_id is not null
      or suspension_started_at is not null) as fichas_con_sancion,
  (select count(*) from public.jugador_suspension_consumptions) as consumos_registrados
from public.jugadores;

-- Cuantifica los casos que requieren revisión sin mostrar nombres ni UUID de jugadores.
select r.club_team_season_id,
  count(*) filter (where not r.has_departed and r.left_on is null) as pertenencias_activas,
  count(*) filter (where not r.has_departed and r.left_on is null and r.joined_on is null)
    as activas_sin_fecha_de_alta,
  count(*) filter (where (select count(*) from public.legacy_jugador_cts_links_v1 l
    where l.club_team_season_player_id = r.id) <> 1) as sin_ficha_unica
from public.club_team_season_players r
where r.voided_at is null
group by r.club_team_season_id
order by r.club_team_season_id;

select pg_get_constraintdef(k.oid) as definicion, k.convalidated, k.condeferrable
from pg_constraint k
where k.conrelid = 'public.legacy_jugador_cts_links_v1'::regclass
order by k.contype, k.conname;

select count(*) as pertenencias_con_mas_de_una_ficha
from (select l.club_team_season_player_id from public.legacy_jugador_cts_links_v1 l
  group by l.club_team_season_player_id having count(*) > 1) ambiguous;

select c.relrowsecurity and not exists (
    select 1 from (values ('anon'), ('authenticated'), ('service_role')) r(role_name)
    where has_any_column_privilege(r.role_name, c.oid, 'select,insert,update,references')
      or has_table_privilege(r.role_name, c.oid, 'delete,truncate,trigger')
  ) as contexto_privado,
  (select count(*) = 2 from pg_trigger t where not t.tgisinternal
    and t.tgenabled in ('O', 'A')
    and t.tgfoid = to_regprocedure('public.invalidate_suspension_link_2a4()')
    and t.tgname in ('invalidate_suspension_link_2a4', 'invalidate_suspension_stage_2a4')) as invalidacion_activa
from (select 1) base left join pg_class c on c.oid = to_regclass('public.suspension_cycle_context_2a4');

select p.policyname, p.permissive, p.roles, p.cmd, p.qual, p.with_check
from pg_catalog.pg_policies p
where p.schemaname = 'public'
  and p.tablename in ('jugador_suspension_consumptions', 'competitions')
order by p.tablename, p.policyname;

with expected(signature, callable, definer, marker) as (values
  ('public.set_player_availability_v2(uuid,uuid,text,integer,uuid)', true, true, 'public.lock_availability_roster_2a4'),
  ('public.set_player_availability(uuid,text,integer)', true, true, 'public.set_player_availability_v2'),
  ('public.consume_player_suspensions_for_match(uuid)', true, true, 'public.lock_availability_roster_2a4'),
  ('public.consume_player_suspensions_for_match_v2(uuid)', true, false, 'public.consume_player_suspensions_for_match'),
  ('public.invalidate_suspension_link_2a4()', false, true, 'public.suspension_cycle_context_2a4'),
  ('public.lock_availability_cts_2a4(uuid)', false, false, 'public.club_team_season_permissions'),
  ('public.lock_availability_roster_2a4(uuid,uuid,date,boolean)', false, false, 'public.legacy_jugador_cts_links_v1'),
  ('public.guard_availability_columns_2a4()', false, false, 'current_user')
)
select e.signature,
  coalesce(p.prosecdef = e.definer and p.proconfig = array['search_path=pg_catalog']
    and pg_catalog.pg_get_userbyid(p.proowner) = 'postgres'
    and strpos(p.prosrc, e.marker) > 0, false) as definicion_esperada,
  coalesce(pg_catalog.has_function_privilege('authenticated', p.oid, 'execute') = e.callable
    and not pg_catalog.has_function_privilege('anon', p.oid, 'execute')
    and not pg_catalog.has_function_privilege('service_role', p.oid, 'execute'), false) as acceso_esperado
from expected e left join pg_catalog.pg_proc p on p.oid = pg_catalog.to_regprocedure(e.signature)
order by e.signature;

select
  (select relrowsecurity from pg_catalog.pg_class
    where oid = 'public.jugador_suspension_consumptions'::regclass) as rls_activa,
  exists (select 1 from pg_catalog.pg_policies
    where schemaname = 'public' and tablename = 'jugador_suspension_consumptions'
      and policyname = 'suspension_consumptions_read_match_2a4' and cmd = 'SELECT'
      and roles = array['authenticated']::name[]
      and qual in ('can_read_match(partido_id)', 'public.can_read_match(partido_id)')) as lectura_acotada,
  exists (select 1 from pg_catalog.pg_policies
    where schemaname = 'public' and tablename = 'jugador_suspension_consumptions'
      and policyname = 'suspension_consumptions_scope_2a4' and cmd = 'SELECT'
      and permissive = 'RESTRICTIVE' and roles = array['public']::name[]
      and qual in ('can_read_match(partido_id)', 'public.can_read_match(partido_id)')) as limite_restrictivo,
  pg_catalog.has_table_privilege('authenticated', 'public.jugador_suspension_consumptions', 'select')
    and not pg_catalog.has_any_column_privilege('anon', 'public.jugador_suspension_consumptions', 'select')
    and not exists (
      select 1 from (values ('anon'), ('authenticated')) r(role_name)
      where pg_catalog.has_any_column_privilege(r.role_name, 'public.jugador_suspension_consumptions', 'insert,update,references')
         or pg_catalog.has_table_privilege(r.role_name, 'public.jugador_suspension_consumptions',
           'delete,truncate,references,trigger')
    ) as historial_solo_lectura,
  exists (select 1 from pg_catalog.pg_trigger
    where tgrelid = 'public.jugadores'::regclass and tgname = 'guard_availability_columns_2a4'
      and tgenabled in ('O', 'A') and not tgisinternal
      and tgfoid = pg_catalog.to_regprocedure('public.guard_availability_columns_2a4()')) as escritura_directa_protegida;

select c.key, c.competition_type, c.club_id is not null as catalogo_de_club,
  count(p.id) as partidos_con_esa_clave,
  count(p.id) filter (where p.competition_id is distinct from c.id and p.competition_id is not null)
    as referencias_incoherentes
from public.competitions c left join public.partidos p on p.competition_key = c.key
group by c.id, c.key, c.competition_type, c.club_id
order by c.key, c.club_id;

rollback;
