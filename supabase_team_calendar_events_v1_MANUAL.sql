-- NEXO CLUB · Agenda CTS. Ejecutar únicamente tras revisar el preflight.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
declare helper text;
begin
  foreach helper in array array['can_read_club_team_season','can_write_club_team_season'] loop
    if not exists (
      select 1 from pg_proc p where p.oid = to_regprocedure('public.' || helper || '(uuid)')
        and p.prorettype = 'boolean'::regtype and not p.proretset
        and p.prosecdef and p.provolatile = 's'
        and p.proargnames[1] = 'target_club_team_season_id'
        and has_function_privilege('authenticated', p.oid, 'EXECUTE')
        and not has_function_privilege('anon', p.oid, 'EXECUTE')
    ) then raise exception 'Contrato CTS incompatible: %', helper; end if;
  end loop;
  if to_regclass('public.club_team_season_permissions') is null then
    raise exception 'Falta el contrato de permisos CTS';
  end if;
end $$;

create table public.team_calendar_events (
  id uuid primary key default gen_random_uuid(),
  club_team_season_id uuid not null references public.club_team_seasons(id) on delete restrict,
  type text not null check (type in ('rest','travel','camp','meal','video','meeting','gym','other')),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  start_date date not null,
  end_date date not null check (end_date >= start_date),
  start_time time,
  end_time time,
  all_day boolean not null default false,
  location text check (char_length(location) <= 300),
  notes text check (char_length(notes) <= 4000),
  created_by_membership_id uuid not null references public.club_memberships(id) on delete restrict,
  updated_by_membership_id uuid not null references public.club_memberships(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revision integer not null default 1 check (revision > 0),
  check (not all_day or (start_time is null and end_time is null)),
  check (end_date > start_date or end_time is null or start_time is null or end_time >= start_time)
);
create index team_calendar_events_cts_dates_idx on public.team_calendar_events(club_team_season_id,start_date,end_date);
alter table public.team_calendar_events enable row level security;
revoke all on public.team_calendar_events from public, anon, authenticated;
grant select on public.team_calendar_events to authenticated;
create policy team_calendar_events_read on public.team_calendar_events for select to authenticated
  using (public.can_read_club_team_season(club_team_season_id) is true and exists (
    select 1 from public.club_team_seasons c join public.club_memberships m on m.club_id=c.club_id
    where c.id=club_team_season_id and m.user_id=auth.uid() and m.is_active
      and m.role in ('owner','admin','staff')
  ));

-- Bloquea el contexto, temporada y autorización del actor durante la mutación.
create function public.lock_team_calendar_scope_v1(p_cts_id uuid)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare v_club uuid; v_actor uuid; v_role text;
begin
  select c.club_id into v_club
  from public.club_team_seasons c join public.club_seasons s on (s.id,s.club_id)=(c.season_id,c.club_id)
  where c.id=p_cts_id and s.status='open' for share of c,s;
  if not found or public.can_write_club_team_season(p_cts_id) is not true then
    raise exception 'Temporada sin permisos de escritura' using errcode='42501';
  end if;
  select m.id,m.role into v_actor,v_role from public.club_memberships m
  where m.club_id=v_club and m.user_id=auth.uid() and m.is_active and m.role in ('owner','admin','staff')
  order by m.id limit 1 for share;
  if not found then raise exception 'Membresía no autorizada' using errcode='42501'; end if;
  if v_role='staff' then
    perform 1 from public.club_team_season_permissions p
      where p.membership_id=v_actor and p.club_team_season_id=p_cts_id and p.club_id=v_club for share;
    if not found then raise exception 'Permiso revocado' using errcode='42501'; end if;
  end if;
  -- La instalación de corte de archivo puede añadir este contrato operativo.
  if to_regclass('public.operational_cts_v1') is not null then
    execute 'select 1 from public.operational_cts_v1 where club_team_season_id=$1 for share' using p_cts_id;
  end if;
  if public.can_write_club_team_season(p_cts_id) is not true then
    raise exception 'Permiso revocado' using errcode='42501';
  end if;
  return v_actor;
end $$;

create function public.save_team_calendar_event_v1(p_cts_id uuid,p_id uuid,p_expected_revision integer,p_event jsonb)
returns public.team_calendar_events language plpgsql security definer set search_path=pg_catalog as $$
declare
  actor uuid; result public.team_calendar_events; payload public.team_calendar_events;
  season_start date; season_end date;
begin
  actor := public.lock_team_calendar_scope_v1(p_cts_id);
  if p_id is null or p_expected_revision is null or p_expected_revision<0 or jsonb_typeof(p_event) is distinct from 'object' then
    raise exception 'Solicitud inválida' using errcode='22023';
  end if;
  payload := jsonb_populate_record(null::public.team_calendar_events,p_event);
  select s.starts_on,s.ends_on into season_start,season_end from public.club_team_seasons c
    join public.club_seasons s on (s.id,s.club_id)=(c.season_id,c.club_id) where c.id=p_cts_id;
  if payload.start_date is null or payload.end_date is null or payload.start_date<season_start or payload.end_date>season_end then
    raise exception 'Fechas fuera de temporada' using errcode='22023';
  end if;
  if p_expected_revision=0 then
    insert into public.team_calendar_events(id,club_team_season_id,type,title,start_date,end_date,start_time,end_time,all_day,
      location,notes,created_by_membership_id,updated_by_membership_id)
    values(p_id,p_cts_id,payload.type,payload.title,payload.start_date,payload.end_date,payload.start_time,payload.end_time,
      payload.all_day,payload.location,payload.notes,actor,actor)
    on conflict(id) do nothing returning * into result;
  else
    update public.team_calendar_events e set type=payload.type,title=payload.title,start_date=payload.start_date,
      end_date=payload.end_date,start_time=payload.start_time,end_time=payload.end_time,all_day=payload.all_day,
      location=payload.location,notes=payload.notes,updated_by_membership_id=actor,updated_at=now(),revision=e.revision+1
      where e.id=p_id and e.club_team_season_id=p_cts_id and e.revision=p_expected_revision returning * into result;
  end if;
  if result.id is null then raise exception 'El evento ha cambiado o no está disponible' using errcode='PT409'; end if;
  return result;
end $$;

create function public.delete_team_calendar_event_v1(p_cts_id uuid,p_id uuid,p_expected_revision integer)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare deleted uuid;
begin
  perform public.lock_team_calendar_scope_v1(p_cts_id);
  delete from public.team_calendar_events e where e.id=p_id and e.club_team_season_id=p_cts_id
    and e.revision=p_expected_revision returning e.id into deleted;
  if deleted is null then raise exception 'El evento ha cambiado o no está disponible' using errcode='PT409'; end if;
  return deleted;
end $$;

alter function public.lock_team_calendar_scope_v1(uuid) owner to postgres;
alter function public.save_team_calendar_event_v1(uuid,uuid,integer,jsonb) owner to postgres;
alter function public.delete_team_calendar_event_v1(uuid,uuid,integer) owner to postgres;
revoke all on function public.lock_team_calendar_scope_v1(uuid),
  public.save_team_calendar_event_v1(uuid,uuid,integer,jsonb),
  public.delete_team_calendar_event_v1(uuid,uuid,integer) from public, anon, authenticated;
grant execute on function public.save_team_calendar_event_v1(uuid,uuid,integer,jsonb),
  public.delete_team_calendar_event_v1(uuid,uuid,integer) to authenticated;
commit;
