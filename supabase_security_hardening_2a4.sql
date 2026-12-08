-- NEXO CLUB · Seguridad 2A.4. Instalación coordinada y manual.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

-- Congela el inventario mientras se sustituye el contrato anterior.
lock table public.jugadores, public.jugador_suspension_consumptions,
  public.legacy_jugador_cts_links_v1 in share row exclusive mode;
do $preflight$
begin
  if auth.uid() is not null then
    raise exception '2A.4 requiere una intervención administrativa';
  end if;
  if not exists (
    select 1 from pg_constraint k
    where k.conrelid = 'public.legacy_jugador_cts_links_v1'::regclass
      and k.contype = 'p' and k.convalidated and not k.condeferrable
      and k.conkey = array[(select attnum from pg_attribute
        where attrelid = k.conrelid and attname = 'jugador_id' and not attisdropped)]
  ) or not exists (
    select 1 from pg_constraint k
    where k.conrelid = 'public.legacy_jugador_cts_links_v1'::regclass
      and k.confrelid = 'public.club_team_season_players'::regclass
      and k.contype = 'f' and k.convalidated and not k.condeferrable
      and k.confdeltype = 'r'
      and k.conkey = array[(select attnum from pg_attribute
        where attrelid = k.conrelid and attname = 'club_team_season_player_id' and not attisdropped)]
      and k.confkey = array[(select attnum from pg_attribute
        where attrelid = k.confrelid and attname = 'id' and not attisdropped)]
  ) then
    raise exception '2A.4: revisar la PK y FK inmediata del vínculo CTS antes de instalar';
  end if;
  if exists (select 1 from public.jugadores where availability_status = 'suspended'
      or suspension_matches_remaining <> 0 or suspension_cycle_id is not null
      or suspension_started_at is not null)
     or exists (select 1 from public.jugador_suspension_consumptions) then
    raise exception '2A.4: inventario distinto del auditado. Revisar ciclos e historial antes de instalar';
  end if;
end
$preflight$;

create table public.suspension_cycle_context_2a4 (
  jugador_id uuid primary key references public.jugadores(id) on delete cascade,
  cycle_id uuid not null,
  cts_id uuid not null,
  roster_id uuid not null,
  stage_id uuid not null
);
alter table public.suspension_cycle_context_2a4 enable row level security;
revoke all on public.suspension_cycle_context_2a4 from public, anon, authenticated, service_role;

create function public.invalidate_suspension_link_2a4()
returns trigger language plpgsql security definer set search_path = pg_catalog
as $fn$
begin
  delete from public.suspension_cycle_context_2a4 proof where proof.jugador_id = old.jugador_id;
  return null;
end
$fn$;
create trigger invalidate_suspension_link_2a4 after update or delete
  on public.legacy_jugador_cts_links_v1 for each row
  execute function public.invalidate_suspension_link_2a4();
create trigger invalidate_suspension_stage_2a4 after update of membership_id, global_player_id
  on public.jugadores for each row
  when (old.membership_id is distinct from new.membership_id
    or old.global_player_id is distinct from new.global_player_id)
  execute function public.invalidate_suspension_link_2a4();

-- Orden: temporada → CTS → membresía → asignación STAFF → partido/ficha.
create function public.lock_availability_cts_2a4(p_cts_id uuid)
returns public.club_seasons
language plpgsql security invoker set search_path = pg_catalog
as $fn$
declare
  v_cts public.club_team_seasons%rowtype;
  v_season public.club_seasons%rowtype;
  v_actor public.club_memberships%rowtype;
begin
  if auth.uid() is null or public.can_write_club_team_season(p_cts_id) is not true then
    raise exception 'Equipo o temporada sin permiso de escritura' using errcode = '42501';
  end if;
  select c.* into v_cts from public.club_team_seasons c where c.id = p_cts_id;
  select s.* into v_season from public.club_seasons s
    where s.id = v_cts.season_id and s.club_id = v_cts.club_id for share of s;
  if not found or v_season.status is distinct from 'open' then
    raise exception 'Temporada cerrada o no disponible' using errcode = '42501';
  end if;
  perform 1 from public.club_team_seasons c where c.id = p_cts_id
    and c.season_id = v_cts.season_id and c.club_id = v_cts.club_id
    and c.team_id = v_cts.team_id for share of c;
  if not found then
    raise exception 'El equipo o temporada ha cambiado' using errcode = 'PT409';
  end if;
  select m.* into v_actor from public.club_memberships m
    where m.club_id = v_season.club_id and m.user_id = auth.uid() and m.is_active
      and m.role in ('owner', 'admin', 'staff') order by m.id limit 1 for share of m;
  if not found then
    raise exception 'Membresía activa requerida' using errcode = '42501';
  end if;
  if v_actor.role = 'staff' then
    perform 1 from public.club_team_season_permissions p
      where p.membership_id = v_actor.id and p.club_id = v_season.club_id
        and p.club_team_season_id = p_cts_id for share of p;
    if not found then
      raise exception 'Asignación al equipo y temporada requerida' using errcode = '42501';
    end if;
  end if;
  if public.can_write_club_team_season(p_cts_id) is not true then
    raise exception 'Se ha revocado el acceso al equipo y temporada' using errcode = '42501';
  end if;
  return v_season;
end
$fn$;

-- Comparte la acreditación de Plantilla: ficha → vínculo inequívoco →
-- pertenencia no anulada del UUID global y etapa del mismo equipo.
create function public.lock_availability_roster_2a4(
  p_jugador_id uuid, p_cts_id uuid, p_on date, p_historical boolean
) returns uuid
language plpgsql security invoker set search_path = pg_catalog
as $fn$
declare
  v_roster_id uuid;
begin
  select r.id into v_roster_id
    from public.legacy_jugador_cts_links_v1 link
    join public.club_team_season_players r on r.id = link.club_team_season_player_id
    join public.club_team_seasons c on c.id = r.club_team_season_id
    join public.jugadores j on j.id = link.jugador_id and j.global_player_id = r.player_id
    join public.player_team_memberships stage on stage.id = j.membership_id
      and stage.player_id = r.player_id and stage.team_id = c.team_id
    where j.id = p_jugador_id and r.club_team_season_id = p_cts_id
      and r.voided_at is null
      and case when p_historical
        then exists (
          select 1 from public.suspension_cycle_context_2a4 proof
          where proof.jugador_id = j.id and proof.cycle_id = j.suspension_cycle_id
            and proof.cts_id = c.id and proof.roster_id = r.id and proof.stage_id = stage.id
        ) and ((r.joined_on <= p_on
            and (r.left_on > p_on or (r.left_on is null and not r.has_departed)))
          or (r.joined_on is null and r.left_on is null and not r.has_departed
            and j.active_in_squad is not false))
        else (r.joined_on is null or r.joined_on <= p_on)
          and r.left_on is null and not r.has_departed and j.active_in_squad is not false
      end
    -- FOR UPDATE de r estabiliza también el conjunto de fichas de esa
    -- pertenencia: insertar otro vínculo necesita bloquear su FK a r.
    for update of r for share of link, stage;
  if not found or exists (
    select 1 from public.legacy_jugador_cts_links_v1 other
      where other.club_team_season_player_id = v_roster_id
        and other.jugador_id <> p_jugador_id
  ) then return null; end if;
  return v_roster_id;
end
$fn$;

create function public.set_player_availability_v2(
  p_jugador_id uuid, p_cts_id uuid, p_availability_status text,
  p_suspension_matches_remaining integer default 0,
  p_confirm_cancel_cycle_id uuid default null
) returns table (
  jugador_id uuid, availability_status text, suspension_matches_remaining integer,
  suspension_cycle_id uuid, suspension_started_at timestamptz
)
language plpgsql security definer set search_path = pg_catalog
as $fn$
declare
  v_player public.jugadores%rowtype;
  v_status text := lower(btrim(coalesce(p_availability_status, '')));
  v_remaining integer := coalesce(p_suspension_matches_remaining, 0);
  v_cycle_id uuid;
  v_started_at timestamptz;
  v_roster_id uuid;
begin
  perform public.lock_availability_cts_2a4(p_cts_id);
  if v_status not in ('available', 'injured', 'suspended', 'unavailable') then
    raise exception 'Estado de disponibilidad no válido' using errcode = '22023';
  end if;
  if v_status = 'suspended' and v_remaining <= 0 then v_status := 'available'; end if;
  if v_status <> 'suspended' then v_remaining := 0; end if;

  select j.* into v_player from public.jugadores j
    join public.legacy_jugador_cts_links_v1 link on link.jugador_id = j.id
    join public.club_team_season_players r on r.id = link.club_team_season_player_id
    where j.id = p_jugador_id and r.club_team_season_id = p_cts_id for update of j;
  if found then
    v_roster_id := public.lock_availability_roster_2a4(
      p_jugador_id, p_cts_id, (statement_timestamp() at time zone 'Europe/Madrid')::date, false);
  end if;
  if v_roster_id is null then
    raise exception 'La ficha no pertenece de forma inequívoca a la plantilla activa seleccionada'
      using errcode = '42501';
  end if;

  if p_confirm_cancel_cycle_id is not null
     and p_confirm_cancel_cycle_id is distinct from v_player.suspension_cycle_id then
    raise exception 'La sanción cambió. Actualiza la ficha antes de confirmar' using errcode = 'PT409';
  end if;
  if v_status <> 'suspended' and v_player.availability_status = 'suspended'
     and p_confirm_cancel_cycle_id is distinct from v_player.suspension_cycle_id then
    raise exception 'Confirma la cancelación de la sanción vigente con la versión actual de NEXO CLUB'
      using errcode = '22023';
  end if;
  if v_status = 'suspended' then
    v_cycle_id := coalesce(v_player.suspension_cycle_id, gen_random_uuid());
    v_started_at := coalesce(v_player.suspension_started_at, clock_timestamp());
    if v_player.suspension_cycle_id is null then
      insert into public.suspension_cycle_context_2a4 (jugador_id, cycle_id, cts_id, roster_id, stage_id)
      values (p_jugador_id, v_cycle_id, p_cts_id, v_roster_id, v_player.membership_id);
    elsif not exists (
      select 1 from public.suspension_cycle_context_2a4 proof
      where proof.jugador_id = p_jugador_id and proof.cycle_id = v_cycle_id
        and proof.cts_id = p_cts_id and proof.roster_id = v_roster_id
        and proof.stage_id = v_player.membership_id
    ) then
      raise exception 'El ciclo perdió su vínculo original. Cancela el ciclo antes de abrir otro'
        using errcode = 'PT409';
    end if;
  else
    delete from public.suspension_cycle_context_2a4 proof where proof.jugador_id = p_jugador_id;
  end if;

  return query update public.jugadores j
    set availability_status = v_status, suspension_matches_remaining = v_remaining,
        suspension_cycle_id = v_cycle_id, suspension_started_at = v_started_at
    where j.id = p_jugador_id
    returning j.id, j.availability_status, j.suspension_matches_remaining,
      j.suspension_cycle_id, j.suspension_started_at;
end
$fn$;

-- Compatibilidad con pestañas anteriores al despliegue. El vínculo canónico
-- determina el único CTS posible y V2 vuelve a validar el vínculo bajo bloqueo.
create or replace function public.set_player_availability(
  p_jugador_id uuid, p_availability_status text, p_suspension_matches_remaining integer default 0
) returns table (
  jugador_id uuid, availability_status text, suspension_matches_remaining integer,
  suspension_cycle_id uuid, suspension_started_at timestamptz
)
language plpgsql security definer set search_path = pg_catalog
as $fn$
declare v_cts_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Autenticación requerida' using errcode = '42501';
  end if;
  select r.club_team_season_id into v_cts_id from public.legacy_jugador_cts_links_v1 link
    join public.club_team_season_players r on r.id = link.club_team_season_player_id
    where link.jugador_id = p_jugador_id;
  return query select v.* from public.set_player_availability_v2(
    p_jugador_id, v_cts_id, p_availability_status, p_suspension_matches_remaining, null
  ) v;
end
$fn$;

create or replace function public.consume_player_suspensions_for_match(p_partido_id uuid)
returns table (
  jugador_id uuid, matches_remaining_before integer, matches_remaining_after integer,
  suspension_cycle_id uuid
)
language plpgsql security definer set search_path = pg_catalog
as $fn$
declare
  v_cts_id uuid;
  v_season public.club_seasons%rowtype;
  v_match public.partidos%rowtype;
  v_match_start timestamptz;
  v_now timestamptz := statement_timestamp();
  -- Conserva la interpretación horaria del contrato instalado.
  v_timezone constant text := 'Europe/Madrid';
  v_player public.jugadores%rowtype;
  v_time text;
  v_inserted_id uuid;
begin
  if auth.uid() is null or public.can_write_match(p_partido_id) is not true then
    raise exception 'Partido sin permiso de escritura' using errcode = '42501';
  end if;
  select p.club_team_season_id into v_cts_id from public.partidos p where p.id = p_partido_id;
  v_season := public.lock_availability_cts_2a4(v_cts_id);
  select p.* into v_match from public.partidos p where p.id = p_partido_id for update of p;
  if not found or v_match.club_team_season_id is distinct from v_cts_id then
    raise exception 'El partido cambió de contexto' using errcode = 'PT409';
  end if;
  if public.can_write_match(p_partido_id) is not true then
    raise exception 'Partido sin permiso de escritura' using errcode = '42501';
  end if;

  -- El catálogo puede vetar una clave contradictoria. Ampliar elegibilidad a
  -- nuevas claves requiere acreditar quién administra su clasificación.
  if coalesce(v_match.competition_key, '') not in ('league', 'copa_rfef', 'playoff') then return; end if;
  perform 1 from public.competitions c where c.key = v_match.competition_key
    and (v_match.competition_id is null or c.id = v_match.competition_id)
    and (c.club_id is null or c.club_id = v_season.club_id)
    and lower(btrim(c.competition_type)) = 'official' for share of c;
  if not found then return; end if;
  if v_match.date is null or v_match.date not between v_season.starts_on and v_season.ends_on
     or exists (
       select 1 from jsonb_each_text(to_jsonb(v_match)) f(key, value)
       where f.key in ('status', 'special_status', 'exception_status')
         and lower(btrim(f.value)) in ('aplazado', 'postponed', 'suspendido', 'suspended',
           'cancelado', 'cancelled', 'canceled')
     ) then return; end if;

  v_time := btrim(coalesce(v_match.time::text, ''));
  if v_time ~ '^([01]?[0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$' then
    v_match_start := (v_match.date + v_time::time) at time zone v_timezone;
  else
    -- Sin hora fiable, no consumir el mismo día. Para comparar con el
    -- comienzo del ciclo se conserva el límite conservador de las 00:00.
    if v_match.date >= (v_now at time zone v_timezone)::date then return; end if;
    v_match_start := (v_match.date + time '00:00') at time zone v_timezone;
  end if;
  if v_match_start >= v_now or not (
    lower(btrim(coalesce(v_match.status, ''))) in ('finalizado', 'jugado', 'played', 'finished',
      'cerrado', 'closed', 'revisado', 'reviewed')
    or (nullif(btrim(v_match.home_score::text), '') is not null
        and nullif(btrim(v_match.away_score::text), '') is not null)
    or (nullif(btrim(v_match.goals_for::text), '') is not null
        and nullif(btrim(v_match.goals_against::text), '') is not null)
    or lower(coalesce(to_jsonb(v_match)->>'played', 'false')) = 'true'
    or coalesce(to_jsonb(v_match)->>'result', '') ~ '^\s*[0-9]+\s*[-:]\s*[0-9]+\s*$'
    or exists (select 1 from public.partido_eventos_gol e where e.partido_id = p_partido_id)
  ) then return; end if;

  for v_player in
    select j.* from public.jugadores j
    join public.legacy_jugador_cts_links_v1 link on link.jugador_id = j.id
    join public.club_team_season_players r on r.id = link.club_team_season_player_id
    where r.club_team_season_id = v_cts_id and r.player_id = j.global_player_id
      and r.voided_at is null
      and j.availability_status = 'suspended' and j.suspension_matches_remaining > 0
      and j.suspension_cycle_id is not null and v_match_start > j.suspension_started_at
    order by j.id for update of j
  loop
    if public.lock_availability_roster_2a4(v_player.id, v_cts_id, v_match.date, true) is null
       or exists (
         select 1 from public.jugador_suspension_consumptions h
         join public.partidos previous on previous.id = h.partido_id
         where h.jugador_id = v_player.id and h.suspension_cycle_id = v_player.suspension_cycle_id
           and (previous.club_team_season_id is distinct from v_cts_id
             or previous.date > v_match.date
             or (previous.date = v_match.date
               and case when btrim(previous.time::text) ~ '^([01]?[0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
                 then ((previous.date + btrim(previous.time::text)::time) at time zone v_timezone) > v_match_start
                 else false end))
       ) then continue; end if;

    insert into public.jugador_suspension_consumptions as history (
      jugador_id, partido_id, suspension_cycle_id, matches_remaining_before, matches_remaining_after
    ) values (
      v_player.id, p_partido_id, v_player.suspension_cycle_id,
      v_player.suspension_matches_remaining, v_player.suspension_matches_remaining - 1
    ) on conflict on constraint jugador_suspension_consumptions_unique_cycle_match do nothing
      returning history.id into v_inserted_id;
    if v_inserted_id is null then continue; end if;

    update public.jugadores j
    set suspension_matches_remaining = v_player.suspension_matches_remaining - 1,
        availability_status = case when v_player.suspension_matches_remaining = 1 then 'available' else 'suspended' end,
        suspension_cycle_id = case when v_player.suspension_matches_remaining > 1 then v_player.suspension_cycle_id end,
        suspension_started_at = case when v_player.suspension_matches_remaining > 1 then v_player.suspension_started_at end
    where j.id = v_player.id;
    if v_player.suspension_matches_remaining = 1 then
      delete from public.suspension_cycle_context_2a4 proof where proof.jugador_id = v_player.id;
    end if;
    jugador_id := v_player.id;
    matches_remaining_before := v_player.suspension_matches_remaining;
    matches_remaining_after := v_player.suspension_matches_remaining - 1;
    suspension_cycle_id := v_player.suspension_cycle_id;
    return next;
  end loop;
end
$fn$;

-- Variante con firma distinta para que clientes nuevos no llamen al consumo
-- antiguo durante la ventana anterior a la instalación.
create function public.consume_player_suspensions_for_match_v2(p_partido_id uuid)
returns table (jugador_id uuid, matches_remaining_before integer,
  matches_remaining_after integer, suspension_cycle_id uuid)
language sql security invoker set search_path = pg_catalog
as $fn$
  select * from public.consume_player_suspensions_for_match(p_partido_id);
$fn$;

-- Los permisos legacy de edición de la ficha siguen vigentes para sus otros
-- campos. La disponibilidad solo puede cambiar por las operaciones validadas.
create function public.guard_availability_columns_2a4()
returns trigger language plpgsql security invoker set search_path = pg_catalog
as $fn$
begin
  if current_user = 'postgres' then return null; end if;
  if tg_op = 'INSERT' then
    if new.availability_status = 'available' and new.suspension_matches_remaining = 0
       and new.suspension_cycle_id is null and new.suspension_started_at is null then return null; end if;
  elsif (new.availability_status, new.suspension_matches_remaining,
      new.suspension_cycle_id, new.suspension_started_at) is not distinct from
      (old.availability_status, old.suspension_matches_remaining,
      old.suspension_cycle_id, old.suspension_started_at) then return null;
  end if;
  raise exception 'Utiliza la operación autorizada de disponibilidad' using errcode = '42501';
end
$fn$;
create trigger guard_availability_columns_2a4 after insert or update on public.jugadores
  for each row execute function public.guard_availability_columns_2a4();

alter table public.jugador_suspension_consumptions enable row level security;
revoke all on public.jugador_suspension_consumptions from public, anon, authenticated;
revoke select (id, jugador_id, partido_id, suspension_cycle_id, matches_remaining_before,
  matches_remaining_after, consumed_at), insert (id, jugador_id, partido_id, suspension_cycle_id, matches_remaining_before,
  matches_remaining_after, consumed_at), update (id, jugador_id, partido_id, suspension_cycle_id,
  matches_remaining_before, matches_remaining_after, consumed_at),
  references (id, jugador_id, partido_id, suspension_cycle_id, matches_remaining_before,
  matches_remaining_after, consumed_at)
  on public.jugador_suspension_consumptions from public, anon, authenticated;
grant select on public.jugador_suspension_consumptions to authenticated;
drop policy if exists "Authenticated staff can read suspension consumptions"
  on public.jugador_suspension_consumptions;
create policy suspension_consumptions_read_match_2a4 on public.jugador_suspension_consumptions
  for select to authenticated using (public.can_read_match(partido_id));
-- También protege frente a cualquier política permisiva anterior o adicional.
create policy suspension_consumptions_scope_2a4 on public.jugador_suspension_consumptions
  as restrictive for select to public using (public.can_read_match(partido_id));

alter function public.set_player_availability_v2(uuid, uuid, text, integer, uuid) owner to postgres;
alter function public.set_player_availability(uuid, text, integer) owner to postgres;
alter function public.consume_player_suspensions_for_match(uuid) owner to postgres;
alter function public.guard_availability_columns_2a4() owner to postgres;
alter function public.invalidate_suspension_link_2a4() owner to postgres;
alter table public.suspension_cycle_context_2a4 owner to postgres;
revoke all on function public.lock_availability_cts_2a4(uuid),
  public.lock_availability_roster_2a4(uuid, uuid, date, boolean),
  public.guard_availability_columns_2a4(),
  public.set_player_availability_v2(uuid, uuid, text, integer, uuid),
  public.set_player_availability(uuid, text, integer),
  public.consume_player_suspensions_for_match(uuid),
  public.consume_player_suspensions_for_match_v2(uuid),
  public.invalidate_suspension_link_2a4() from public, anon, authenticated, service_role;
alter function public.lock_availability_cts_2a4(uuid) owner to postgres;
alter function public.lock_availability_roster_2a4(uuid, uuid, date, boolean) owner to postgres;
grant execute on function public.set_player_availability_v2(uuid, uuid, text, integer, uuid),
  public.set_player_availability(uuid, text, integer),
  public.consume_player_suspensions_for_match(uuid),
  public.consume_player_suspensions_for_match_v2(uuid) to authenticated;

commit;
