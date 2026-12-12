-- NEXO CLUB · Objetivos de entrenamiento V1, fase 1.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $preflight$
begin
  if current_setting('server_encoding') <> 'UTF8'
     or to_regclass('public.training_task_library_links') is null
     or to_regprocedure('public.training_task_team_authorized(uuid,text)') is null
     or to_regprocedure('public.can_write_club_team_season(uuid)') is null then
    raise exception 'Instala y verifica primero la biblioteca por equipo y la autorización CTS.';
  end if;
end
$preflight$;

create or replace function public.training_objective_name_key_v1(p_name text)
returns text language sql immutable strict set search_path = pg_catalog as $$
  select btrim(regexp_replace(
    regexp_replace(lower(normalize(p_name, NFD)), U&'[\0300-\036F]', '', 'g'),
    '[[:space:]' || U&'\00A0' || ']+', ' ', 'g'));
$$;

create table if not exists public.training_objective_families (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.club_teams(id) on delete restrict,
  name text not null check (char_length(name) <= 120),
  name_key text generated always as (public.training_objective_name_key_v1(name)) stored not null check (name_key <> ''),
  description text check (char_length(description) <= 2000),
  sort_order integer not null default 1000 check (sort_order >= 0),
  archived_at timestamptz,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revision integer not null default 1 check (revision > 0),
  seed_key text,
  unique (id, team_id), unique (team_id, name_key), unique (team_id, seed_key)
);

create table if not exists public.training_objectives (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.club_teams(id) on delete restrict,
  family_id uuid not null,
  name text not null check (char_length(name) <= 120),
  name_key text generated always as (public.training_objective_name_key_v1(name)) stored not null check (name_key <> ''),
  description text check (char_length(description) <= 2000),
  sort_order integer not null default 1000 check (sort_order >= 0),
  archived_at timestamptz,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revision integer not null default 1 check (revision > 0),
  seed_key text,
  foreign key (family_id, team_id) references public.training_objective_families(id, team_id) on delete restrict,
  unique (id, team_id), unique (team_id, name_key), unique (team_id, seed_key)
);
create index if not exists training_objectives_family_team_v1_idx on public.training_objectives(family_id, team_id);

create or replace function public.can_read_training_objectives_v1(p_team_id uuid)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select public.training_task_team_authorized(p_team_id, 'read') is true and exists (
    select 1 from public.club_teams t join public.club_memberships m on m.club_id = t.club_id
    where t.id = p_team_id and m.user_id = auth.uid() and m.is_active and m.role in ('owner', 'staff')
  );
$$;

-- Misma secuencia de autorización que las mutaciones con CTS. Las filas
-- bloqueadas mantienen vigente la autorización hasta el final de la transacción.
create or replace function public.lock_training_objective_scope_v1(p_cts_id uuid, p_owner_only boolean)
returns uuid language plpgsql security definer set search_path = pg_catalog as $$
declare v_team uuid; v_club uuid; v_actor uuid; v_role text;
begin
  select c.team_id, c.club_id into v_team, v_club
  from public.club_team_seasons c
  join public.club_seasons s on (s.id, s.club_id) = (c.season_id, c.club_id)
  join public.club_teams t on (t.id, t.club_id) = (c.team_id, c.club_id)
  where c.id = p_cts_id and s.status = 'open' and s.is_active and t.is_active
  for share of s, c, t;
  if not found or public.can_write_club_team_season(p_cts_id) is not true then
    raise exception 'Selecciona un equipo con una temporada abierta y autorizada.' using errcode = '42501';
  end if;

  select m.id, m.role into v_actor, v_role from public.club_memberships m
  where m.club_id = v_club and m.user_id = auth.uid() and m.is_active
    and (m.role = 'owner' or (not p_owner_only and m.role = 'staff'))
  order by m.id limit 1 for share;
  if not found then raise exception 'La acción requiere una membresía autorizada.' using errcode = '42501'; end if;

  if v_role = 'staff' then
    perform 1 from public.club_team_season_permissions p
    where (p.membership_id, p.club_team_season_id, p.club_id) = (v_actor, p_cts_id, v_club) for share;
    if not found then raise exception 'Ya no tienes acceso a este equipo y temporada.' using errcode = '42501'; end if;
  end if;
  if public.can_write_club_team_season(p_cts_id) is not true then
    raise exception 'Ya no tienes acceso de escritura a este equipo y temporada.' using errcode = '42501';
  end if;
  return v_team;
end;
$$;

create or replace function public.save_training_objective_v1(
  p_cts_id uuid, p_kind text, p_id uuid, p_expected_revision integer,
  p_name text, p_description text, p_sort_order integer, p_family_id uuid, p_archived boolean
)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  v_team uuid;
  v_name text := btrim(p_name);
  v_description text := nullif(btrim(p_description), '');
  v_family public.training_objective_families%rowtype;
  v_objective public.training_objectives%rowtype;
  v_parent_archived timestamptz;
begin
  if p_kind is null or p_kind not in ('family', 'objective')
     or v_name is null or public.training_objective_name_key_v1(v_name) = '' or char_length(v_name) > 120
     or char_length(v_description) > 2000 or p_sort_order is null or p_sort_order < 0 or p_archived is null
     or (p_id is null and (p_expected_revision is not null or p_archived or p_sort_order <> 1000))
     or (p_id is not null and (p_expected_revision is null or p_expected_revision < 1))
     or ((p_kind = 'family') <> (p_family_id is null)) then
    raise exception 'Revisa el nombre, la familia y el orden del catálogo.' using errcode = '22023';
  end if;
  v_team := public.lock_training_objective_scope_v1(p_cts_id, p_id is not null);

  if p_kind = 'family' then
    if p_id is null then
      insert into public.training_objective_families (team_id, name, description, created_by)
      values (v_team, v_name, v_description, auth.uid()) returning * into v_family;
    else
      select * into v_family from public.training_objective_families
      where id = p_id and team_id = v_team and revision = p_expected_revision for no key update;
      if not found then raise exception 'La familia cambió. Actualiza el catálogo.' using errcode = 'PT409'; end if;
      if p_archived and exists (select 1 from public.training_objectives
        where family_id = p_id and team_id = v_team and archived_at is null) then
        raise exception 'Retira o archiva los objetivos activos antes de archivar la familia.' using errcode = '22023';
      end if;
      update public.training_objective_families set name = v_name, description = v_description, sort_order = p_sort_order,
        archived_at = case when p_archived then coalesce(archived_at, clock_timestamp()) end,
        updated_at = clock_timestamp(), revision = revision + 1
      where id = p_id and team_id = v_team returning * into v_family;
    end if;
    return to_jsonb(v_family);
  end if;

  -- FOR SHARE se serializa con el archivado de la familia.
  select archived_at into v_parent_archived from public.training_objective_families
  where id = p_family_id and team_id = v_team for share;
  if not found or ((p_id is null or not p_archived) and v_parent_archived is not null) then
    raise exception 'Selecciona una familia activa del equipo.' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.training_objectives (team_id, family_id, name, description, created_by)
    values (v_team, p_family_id, v_name, v_description, auth.uid()) returning * into v_objective;
  else
    update public.training_objectives set family_id = p_family_id, name = v_name, description = v_description,
      sort_order = p_sort_order, archived_at = case when p_archived then coalesce(archived_at, clock_timestamp()) end,
      updated_at = clock_timestamp(), revision = revision + 1
    where id = p_id and team_id = v_team and revision = p_expected_revision returning * into v_objective;
    if not found then raise exception 'El objetivo cambió. Actualiza el catálogo.' using errcode = 'PT409'; end if;
  end if;
  return to_jsonb(v_objective);
end;
$$;

-- Catálogo metodológico del club. Los códigos de origen permanecen aunque se
-- editen nombres, familias u orden. Una colisión con un nombre propio se conserva.
create or replace function public.seed_training_objectives_v1(p_cts_id uuid)
returns boolean language plpgsql security definer set search_path = pg_catalog as $$
declare
  v_team uuid := public.lock_training_objective_scope_v1(p_cts_id, true);
  v_family record;
  v_family_id uuid;
  v_archived timestamptz;
begin
  for v_family in select * from (values
    ('attack', 10, 'Ataque organizado', array['Amplitud','Profundidad','Apoyos','Desmarques de apoyo','Desmarques de ruptura','Movilidad','Cambios de orientación','Fijación de rivales','Tercer hombre','Superioridades numéricas','Superioridades posicionales','Ocupación de espacios','Creación de espacios','Aprovechamiento de espacios','Progresión','Conservación del balón','Juego entre líneas','Salida de balón','Llegada al área','Ocupación del área','Finalización','Vigilancias ofensivas']),
    ('defense', 20, 'Defensa organizada', array['Coberturas','Permutas','Basculaciones','Temporización defensiva','Marcaje individual','Marcaje zonal','Presión colectiva','Orientación de la presión','Saltos de presión','Vigilancias defensivas','Compactación del bloque','Protección del carril central','Reducción de espacios','Control de la profundidad','Defensa del área','Defensa de centros laterales','Defensa del segundo palo','Control de desmarques','Ayudas defensivas']),
    ('attack-transition', 30, 'Transición ofensiva', array['Contraataque','Primer pase tras recuperación','Progresión rápida','Ataque de espacios libres','Incorporación de jugadores','Conservación tras recuperación','Finalización rápida']),
    ('defense-transition', 40, 'Transición defensiva', array['Presión tras pérdida','Repliegue','Reorganización defensiva','Protección del carril central tras pérdida','Temporización tras pérdida','Control del contraataque rival']),
    ('technical', 50, 'Técnica individual', array['Pase','Control','Control orientado','Conducción','Regate','Tiro','Centro lateral','Remate','Juego aéreo','Entrada','Interceptación','Despeje','Perfil corporal','Escaneo previo','Protección del balón','Duelos ofensivos','Duelos defensivos']),
    ('attack-set-piece', 60, 'ABP ofensivas', array['Córner ofensivo','Falta lateral ofensiva','Falta frontal ofensiva','Saque de banda ofensivo','Bloqueos','Arrastres','Segundas jugadas ofensivas','Movimientos de remate']),
    ('defense-set-piece', 70, 'ABP defensivas', array['Córner defensivo','Falta lateral defensiva','Falta frontal defensiva','Saque de banda defensivo','Marcaje en ABP','Defensa zonal en ABP','Rechaces','Segundas jugadas defensivas']),
    ('keepers', 80, 'Porteros', array['Blocaje','Desvíos','Colocación','Juego aéreo del portero','Uno contra uno','Salidas','Juego con los pies','Distribución del balón','Coordinación con línea defensiva']),
    ('physical', 90, 'Preparación física', array['Fuerza','Resistencia','Velocidad','Aceleración','Deceleración','Sprint','Cambios de dirección','Agilidad','Coordinación','Movilidad articular','Prevención de lesiones','Recuperación']),
    ('cognitive', 100, 'Cognitivos y psicológicos', array['Toma de decisiones','Percepción','Anticipación','Concentración','Velocidad de decisión','Gestión emocional','Competitividad']),
    ('collective', 110, 'Colectivos y sociales', array['Comunicación','Cooperación','Coordinación colectiva','Liderazgo','Responsabilidad colectiva','Cohesión grupal'])
  ) as seed(key, rank, name, objectives) order by rank
  loop
    insert into public.training_objective_families (team_id, name, sort_order, created_by, seed_key)
    values (v_team, v_family.name, v_family.rank, auth.uid(), v_family.key) on conflict do nothing;
    select id, archived_at into v_family_id, v_archived from public.training_objective_families
    where team_id = v_team and (seed_key = v_family.key or name_key = public.training_objective_name_key_v1(v_family.name))
    order by (seed_key is not distinct from v_family.key) desc limit 1 for share;
    if not found or v_archived is not null then continue; end if;
    insert into public.training_objectives (team_id, family_id, name, sort_order, created_by, seed_key)
    select v_team, v_family_id, item.name, item.rank::integer * 10, auth.uid(), v_family.key || ':' || item.rank
    from unnest(v_family.objectives) with ordinality as item(name, rank)
    on conflict do nothing;
  end loop;
  return true;
end;
$$;

alter table public.training_objective_families enable row level security;
alter table public.training_objectives enable row level security;
drop policy if exists training_objective_families_read_v1 on public.training_objective_families;
create policy training_objective_families_read_v1 on public.training_objective_families for select to authenticated
  using (public.can_read_training_objectives_v1(team_id));
drop policy if exists training_objectives_read_v1 on public.training_objectives;
create policy training_objectives_read_v1 on public.training_objectives for select to authenticated
  using (public.can_read_training_objectives_v1(team_id));

alter table public.training_objective_families owner to postgres;
alter table public.training_objectives owner to postgres;
alter function public.training_objective_name_key_v1(text) owner to postgres;
alter function public.can_read_training_objectives_v1(uuid) owner to postgres;
alter function public.lock_training_objective_scope_v1(uuid,boolean) owner to postgres;
alter function public.save_training_objective_v1(uuid,text,uuid,integer,text,text,integer,uuid,boolean) owner to postgres;
alter function public.seed_training_objectives_v1(uuid) owner to postgres;

revoke all on public.training_objective_families, public.training_objectives from public, anon, authenticated, service_role;
grant select on public.training_objective_families, public.training_objectives to authenticated;
revoke all on function public.training_objective_name_key_v1(text), public.can_read_training_objectives_v1(uuid),
  public.lock_training_objective_scope_v1(uuid,boolean),
  public.save_training_objective_v1(uuid,text,uuid,integer,text,text,integer,uuid,boolean),
  public.seed_training_objectives_v1(uuid) from public, anon, authenticated, service_role;
grant execute on function public.can_read_training_objectives_v1(uuid),
  public.save_training_objective_v1(uuid,text,uuid,integer,text,text,integer,uuid,boolean),
  public.seed_training_objectives_v1(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
