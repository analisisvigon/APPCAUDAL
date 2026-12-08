-- psql -X -v ON_ERROR_STOP=1 -d nexo_2a4_test -f scripts/security2a4.fixture.sql
-- Instancia local desechable. Esquema mínimo que ejecuta la migración real.
\set ON_ERROR_STOP on
do $$
begin
  if current_database() <> 'nexo_2a4_test' or current_user <> 'postgres'
     or to_regclass('public.jugadores') is not null or to_regnamespace('auth') is not null then
    raise exception 'Se requiere la base local vacía nexo_2a4_test con rol postgres';
  end if;
end $$;
create role anon;
create role authenticated;
create role service_role;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to authenticated;

create function public.fixture_id(n integer) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;
create table public.club_seasons (id uuid primary key, club_id uuid, status text, starts_on date, ends_on date);
create table public.club_team_seasons (id uuid primary key, season_id uuid, club_id uuid, team_id uuid);
create table public.club_memberships (id uuid primary key, club_id uuid, user_id uuid, is_active boolean, role text);
create table public.club_team_season_permissions (membership_id uuid, club_id uuid, club_team_season_id uuid);
create table public.player_team_memberships (id uuid primary key, player_id uuid, team_id uuid);
create table public.club_team_season_players (
  id uuid primary key, club_team_season_id uuid, player_id uuid, joined_on date, left_on date,
  has_departed boolean default false, voided_at timestamptz
);
create table public.jugadores (
  id uuid primary key, global_player_id uuid, membership_id uuid, active_in_squad boolean default true
);
create table public.legacy_jugador_cts_links_v1 (
  jugador_id uuid primary key references public.jugadores(id) on delete cascade,
  club_team_season_player_id uuid not null references public.club_team_season_players(id) on delete restrict
);
create table public.competitions (id uuid primary key, key text, club_id uuid, competition_type text);
create table public.partidos (
  id uuid primary key, club_team_season_id uuid, competition_key text, competition_id uuid,
  date date, time text, status text, home_score integer, away_score integer,
  goals_for integer, goals_against integer
);
create table public.partido_eventos_gol (partido_id uuid);
create function public.can_read_club_team_season(target uuid) returns boolean
language sql stable security definer set search_path = pg_catalog as $$
  select exists (
    select 1 from public.club_team_seasons c join public.club_memberships m on m.club_id = c.club_id
    where c.id = target and m.user_id = auth.uid() and m.is_active and (
      m.role in ('owner', 'admin') or (m.role = 'staff' and exists (
        select 1 from public.club_team_season_permissions p
        where p.membership_id = m.id and p.club_team_season_id = c.id and p.club_id = c.club_id
      ))
    )
  )
$$;
create function public.can_write_club_team_season(target uuid) returns boolean
language sql stable security definer set search_path = pg_catalog as $$
  select public.can_read_club_team_season(target) and exists (
    select 1 from public.club_team_seasons c join public.club_seasons s on s.id = c.season_id
    where c.id = target and s.status = 'open'
  )
$$;
create function public.can_write_match(target uuid) returns boolean
language sql stable security definer set search_path = pg_catalog as $$
  select public.can_write_club_team_season(p.club_team_season_id) from public.partidos p where p.id = target
$$;
create function public.can_read_match(target uuid) returns boolean
language sql stable security definer set search_path = pg_catalog as $$
  select public.can_read_club_team_season(p.club_team_season_id) from public.partidos p where p.id = target
$$;
\ir ../supabase_player_availability.sql
\ir ../supabase_security_hardening_2a4.sql

insert into public.club_seasons values (fixture_id(1), fixture_id(2), 'open', current_date - 30, current_date + 30);
insert into public.club_team_seasons values
  (fixture_id(3), fixture_id(1), fixture_id(2), fixture_id(4)),
  (fixture_id(5), fixture_id(1), fixture_id(2), fixture_id(6));
insert into public.club_memberships values
  (fixture_id(7), fixture_id(2), fixture_id(8), true, 'staff'),
  (fixture_id(9), fixture_id(2), fixture_id(10), true, 'owner');
insert into public.club_team_season_permissions values (fixture_id(7), fixture_id(2), fixture_id(3));
insert into public.player_team_memberships values (fixture_id(11), fixture_id(12), fixture_id(4));
insert into public.club_team_season_players (id, club_team_season_id, player_id, joined_on) values
  (fixture_id(13), fixture_id(3), fixture_id(12), null),
  (fixture_id(16), fixture_id(3), fixture_id(12), current_date - 1);
insert into public.jugadores (id, global_player_id, membership_id) values (fixture_id(14), fixture_id(12), fixture_id(11));
insert into public.legacy_jugador_cts_links_v1 values (fixture_id(14), fixture_id(13));
insert into public.competitions values (fixture_id(15), 'league', fixture_id(2), 'official');
insert into public.partidos (id, club_team_season_id, competition_key, competition_id, date, time, status) values
  (fixture_id(20), fixture_id(3), 'league', fixture_id(15), current_date - 4, '12:00', 'played'),
  (fixture_id(21), fixture_id(3), 'league', fixture_id(15), current_date - 2, '12:00', 'played'),
  (fixture_id(22), fixture_id(3), 'league', fixture_id(15), current_date - 1, '12:00', 'played'),
  (fixture_id(23), fixture_id(5), 'league', fixture_id(15), current_date - 1, '12:00', 'played');

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', fixture_id(8)::text, true);
select * from public.set_player_availability_v2(fixture_id(14), fixture_id(3), 'suspended', 2);
reset role;
-- Solo el reloj sintético se retrotrae para usar partidos pasados en el ensayo.
update public.jugadores set suspension_started_at = (current_date - 3 + time '12:00') at time zone 'Europe/Madrid';
do $$
begin
  if not exists (select 1 from public.suspension_cycle_context_2a4 proof
    join public.jugadores j on j.id = proof.jugador_id and j.suspension_cycle_id = proof.cycle_id
    where proof.cts_id = fixture_id(3) and proof.roster_id = fixture_id(13)) then
    raise exception 'La RPC no acreditó el ciclo';
  end if;
end $$;
set local role authenticated;
do $$
begin
  if exists (select 1 from public.consume_player_suspensions_for_match_v2(fixture_id(20))) then
    raise exception 'Descuento anterior al inicio';
  end if;
  begin
    perform public.consume_player_suspensions_for_match_v2(fixture_id(23));
    raise exception 'STAFF escribió en otro CTS';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub', fixture_id(10)::text, true);
  if exists (select 1 from public.consume_player_suspensions_for_match_v2(fixture_id(23))) then
    raise exception 'OWNER descontó en el CTS incorrecto';
  end if;
  if (select count(*) from public.consume_player_suspensions_for_match_v2(fixture_id(21))) <> 1 then
    raise exception 'Fallo en el descuento inicial sin fecha de alta';
  end if;
  if exists (select 1 from public.consume_player_suspensions_for_match_v2(fixture_id(21))) then
    raise exception 'Fallo de idempotencia';
  end if;
end $$;
reset role;
savepoint roster_intacto;
insert into public.jugadores (id, global_player_id, membership_id) values (fixture_id(17), fixture_id(12), fixture_id(11));
insert into public.legacy_jugador_cts_links_v1 values (fixture_id(17), fixture_id(13));
set local role authenticated;
do $$ begin
  if exists (select 1 from public.consume_player_suspensions_for_match_v2(fixture_id(22))) then
    raise exception 'Descuento con un vínculo inverso ambiguo';
  end if;
end $$;
rollback to roster_intacto;
update public.club_team_season_players set has_departed = true where id = fixture_id(13);
set local role authenticated;
do $$ begin
  if exists (select 1 from public.consume_player_suspensions_for_match_v2(fixture_id(22))) then
    raise exception 'Descuento tras una baja sin fecha';
  end if;
end $$;
rollback to roster_intacto;
update public.club_team_season_players set voided_at = now() where id = fixture_id(13);
set local role authenticated;
do $$ begin
  if exists (select 1 from public.consume_player_suspensions_for_match_v2(fixture_id(22))) then
    raise exception 'Descuento tras una anulación';
  end if;
end $$;
rollback to roster_intacto;
update public.legacy_jugador_cts_links_v1 set club_team_season_player_id = fixture_id(16);
update public.legacy_jugador_cts_links_v1 set club_team_season_player_id = fixture_id(13);
set local role authenticated;
do $$ begin
  if exists (select 1 from public.consume_player_suspensions_for_match_v2(fixture_id(22))) then
    raise exception 'El ciclo recuperó indebidamente el vínculo reasignado';
  end if;
end $$;
rollback to roster_intacto;
update public.club_team_season_players set joined_on = current_date where id = fixture_id(13);
set local role authenticated;
do $$ begin
  if exists (select 1 from public.consume_player_suspensions_for_match_v2(fixture_id(22))) then
    raise exception 'Descuento antes del alta acreditada';
  end if;
end $$;
rollback to roster_intacto;
update public.club_team_season_players set joined_on = current_date - 10 where id = fixture_id(13);
set local role authenticated;
do $$ begin
  if (select count(*) from public.consume_player_suspensions_for_match_v2(fixture_id(22))) <> 1 then
    raise exception 'Fallo en último partido con alta acreditada';
  end if;
end $$;
reset role;
do $$ begin
  if exists (select 1 from public.suspension_cycle_context_2a4)
     or exists (select 1 from public.jugadores where availability_status <> 'available') then
    raise exception 'El último descuento no limpió el ciclo';
  end if;
end $$;
rollback to roster_intacto;
set local role authenticated;
select suspension_cycle_id as cancel_cycle
from public.set_player_availability_v2(fixture_id(14), fixture_id(3), 'suspended', 1) \gset
select * from public.set_player_availability_v2(fixture_id(14), fixture_id(3), 'available', 0, :'cancel_cycle');
reset role;
do $$ begin
  if exists (select 1 from public.suspension_cycle_context_2a4)
     or exists (select 1 from public.jugadores where suspension_cycle_id is not null) then
    raise exception 'La cancelación no limpió el ciclo';
  end if;
end $$;
rollback;
