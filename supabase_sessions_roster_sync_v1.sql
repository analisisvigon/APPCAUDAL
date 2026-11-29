begin;

select pg_catalog.pg_advisory_xact_lock(
  pg_catalog.hashtextextended('nexo:sessions_roster_sync_v1', 0)
);

do $preflight$
declare
  v_guard text;
  v_realization text;
begin
  if to_regclass('public.planned_session_player_roster') is null
     or to_regclass('public.planned_session_player_availability') is null
     or to_regclass('public.planned_session_realizations') is null
     or to_regprocedure('public.planned_session_04b_lock(uuid,integer)') is null
     or to_regprocedure('public.planned_session_04b_state(uuid)') is null
     or to_regprocedure('public.planned_session_delete_ready_v1()') is null
     or to_regprocedure('public.planned_session_guests_ready_v1()') is null
     or to_regprocedure('public.confirm_planned_training_session_realized_v1(uuid,integer,boolean)') is null then
    raise exception 'Sincronización Plantilla/Sesiones: falta el contrato instalado de Sesiones';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='players_database' and column_name='shirt_name'
  ) then
    raise exception 'Sincronización Plantilla/Sesiones: falta players_database.shirt_name';
  end if;
  if public.planned_session_delete_contract_v1() is not true then
    raise exception 'Sincronización Plantilla/Sesiones: el contrato de eliminación previo no es válido';
  end if;
  select pg_catalog.pg_get_functiondef('public.guard_planned_session_player_roster()'::regprocedure)
    into v_guard;
  select pg_catalog.pg_get_functiondef(
    'public.confirm_planned_training_session_realized_v1(uuid,integer,boolean)'::regprocedure
  ) into v_realization;
  if v_guard !~ 'planned_session_delete_authorized_v1'
     or v_guard !~ 'La instantánea de plantilla es inmutable'
     or v_realization !~ 'planned_session_realized_guest_snapshots_v1'
     or v_realization !~ 'planned_session_guests_ready_v1' then
    raise exception 'Sincronización Plantilla/Sesiones: guards o realización instalados desconocidos';
  end if;
end
$preflight$;

alter table public.planned_session_player_roster
  add column if not exists player_shirt_name_snapshot text,
  add column if not exists specific_position_key_snapshot text,
  add column if not exists is_active_for_session boolean;

update public.planned_session_player_roster
set is_active_for_session=true
where is_active_for_session is null;

alter table public.planned_session_player_roster
  alter column is_active_for_session set default true,
  alter column is_active_for_session set not null;

alter table public.planned_session_player_roster
  drop constraint if exists planned_session_roster_shirt_name_check,
  add constraint planned_session_roster_shirt_name_check
    check (player_shirt_name_snapshot is null
      or (nullif(pg_catalog.btrim(player_shirt_name_snapshot),'') is not null
        and pg_catalog.char_length(player_shirt_name_snapshot)<=300)) not valid,
  drop constraint if exists planned_session_roster_specific_position_check,
  add constraint planned_session_roster_specific_position_check
    check (specific_position_key_snapshot is null or specific_position_key_snapshot in (
      'goalkeeper','sweeper_keeper','right_back','left_back','right_wing_back','left_wing_back',
      'centre_back','right_centre_back','left_centre_back','libero','holding_midfield',
      'defensive_midfield','central_midfield','right_central_midfield','left_central_midfield',
      'attacking_midfield','right_midfield','left_midfield','right_winger','left_winger',
      'second_striker','centre_forward','mobile_forward','target_forward'
    )) not valid;

alter table public.planned_session_player_roster
  validate constraint planned_session_roster_shirt_name_check;
alter table public.planned_session_player_roster
  validate constraint planned_session_roster_specific_position_check;

comment on column public.planned_session_player_roster.player_shirt_name_snapshot is
  'Nombre de camiseta conservado para la presentación histórica de la sesión.';
comment on column public.planned_session_player_roster.specific_position_key_snapshot is
  'Posición específica conservada para la distribución histórica por demarcaciones.';
comment on column public.planned_session_player_roster.is_active_for_session is
  'Marca derivada de la pertenencia CTS para sesiones actuales/futuras no realizadas; nunca elimina historial.';

create table if not exists public.planned_session_roster_sync_authorizations_v1 (
  session_id uuid not null,
  transaction_id bigint not null,
  actor_user_id uuid not null,
  created_at timestamptz not null default pg_catalog.now(),
  primary key(session_id,transaction_id)
);
alter table public.planned_session_roster_sync_authorizations_v1 enable row level security;
revoke all on table public.planned_session_roster_sync_authorizations_v1
  from public,anon,authenticated,service_role;

create or replace function public.planned_session_roster_sync_authorized_v1(p_session_id uuid)
returns boolean
language sql stable security definer set search_path=pg_catalog
as $function$
  select auth.uid() is not null and exists (
    select 1
    from public.planned_session_roster_sync_authorizations_v1 authorization
    where authorization.session_id=p_session_id
      and authorization.transaction_id=pg_catalog.txid_current()
      and authorization.actor_user_id=auth.uid()
  );
$function$;
alter function public.planned_session_roster_sync_authorized_v1(uuid) owner to postgres;
revoke all on function public.planned_session_roster_sync_authorized_v1(uuid)
  from public,anon,authenticated,service_role;

create or replace function public.planned_session_04b_state(p_session_id uuid)
returns jsonb language sql volatile security definer set search_path=pg_catalog as $function$
  select pg_catalog.jsonb_build_object(
    'session',public.planned_session_state(p_session_id),
    'players',coalesce((select pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object('player_id',r.player_id,
        'source_membership_id',r.source_membership_id,
        'name',r.player_name_snapshot,'shirt_name',r.player_shirt_name_snapshot,
        'position',r.position_key_snapshot,
        'specific_position',r.specific_position_key_snapshot,
        'active',r.is_active_for_session,
        'status',coalesce(a.status,'available'),'observation',a.observation)
      order by r.player_id)
      from public.planned_session_player_roster r
      left join public.planned_session_player_availability a
        on a.session_id=r.session_id and a.player_id=r.player_id
      where r.session_id=p_session_id),'[]'::jsonb));
$function$;
alter function public.planned_session_04b_state(uuid) owner to postgres;
revoke all on function public.planned_session_04b_state(uuid)
  from public,anon,authenticated,service_role;

create or replace function public.guard_planned_session_player_roster()
returns trigger language plpgsql security definer set search_path=pg_catalog as $function$
declare
  v_session_id uuid;
  v_sync boolean;
  v_cts uuid;
  v_status text;
  v_session_date date;
  v_cancelled_at timestamptz;
  v_retired_at timestamptz;
  v_joined_on date;
  v_left_on date;
  v_departed boolean;
  v_voided_at timestamptz;
  v_name text;
  v_shirt_name text;
  v_position text;
  v_specific_position text;
  v_primary_count integer;
  v_specific_count integer;
begin
  if tg_op='DELETE' and public.planned_session_delete_authorized_v1(old.session_id) then
    return old;
  end if;
  v_session_id:=case when tg_op='DELETE' then old.session_id else new.session_id end;
  v_sync:=public.planned_session_roster_sync_authorized_v1(v_session_id);
  if tg_op='UPDATE' then
    if not v_sync then
      raise exception 'La instantánea de plantilla es inmutable' using errcode='42501';
    end if;
    if new.session_id is distinct from old.session_id
       or new.player_id is distinct from old.player_id
       or new.created_at is distinct from old.created_at then
      raise exception 'Identidad de plantilla de sesión inmutable' using errcode='42501';
    end if;
  elsif tg_op<>'INSERT' then
    raise exception 'La instantánea de plantilla es inmutable' using errcode='42501';
  end if;

  select session.club_team_season_id,season.status,session.session_date,
         session.cancelled_at,session.retired_at
    into v_cts,v_status,v_session_date,v_cancelled_at,v_retired_at
  from public.planned_training_sessions session
  join public.club_team_seasons cts on cts.id=session.club_team_season_id
  join public.club_seasons season on season.id=cts.season_id and season.club_id=cts.club_id
  where session.id=v_session_id for update of season;
  if not found or v_status<>'open' or auth.uid() is null
     or public.can_write_club_team_season(v_cts) is not true then
    raise exception 'Plantilla de sesión no autorizada' using errcode='42501';
  end if;
  if v_sync and (v_session_date<current_date or v_cancelled_at is not null
      or v_retired_at is not null or exists (
        select 1 from public.planned_session_realizations realization
        where realization.session_id=v_session_id
      )) then
    raise exception 'La plantilla histórica de esta sesión no se puede sincronizar' using errcode='23514';
  end if;

  select membership.joined_on,membership.left_on,membership.has_departed,membership.voided_at
    into v_joined_on,v_left_on,v_departed,v_voided_at
  from public.club_team_season_players membership
  where membership.id=new.source_membership_id
    and membership.club_team_season_id=v_cts
    and membership.player_id=new.player_id
  for share of membership;
  if not found then
    raise exception 'Pertenencia canónica no corresponde a esta sesión y jugador'
      using errcode='23514';
  end if;
  if v_sync and new.is_active_for_session
     and (v_voided_at is not null or v_departed or v_left_on is not null) then
    raise exception 'Jugador no activo en la plantilla CTS' using errcode='23514';
  end if;
  if not v_sync and (v_voided_at is not null
      or (v_joined_on is not null and v_session_date<v_joined_on)
      or (v_left_on is not null and v_session_date>=v_left_on)) then
    raise exception 'Pertenencia fuera del intervalo conocido de la sesión'
      using errcode='23514';
  end if;

  select profile.name,nullif(pg_catalog.btrim(profile.shirt_name),'')
    into v_name,v_shirt_name
  from public.players_database profile where profile.id=new.player_id;
  if nullif(pg_catalog.btrim(v_name),'') is null then
    raise exception 'Nombre canónico de jugador vacío' using errcode='23514';
  end if;
  select count(*),min(position.position_key)
    into v_primary_count,v_position
  from public.player_positions position
  where position.player_id=new.player_id
    and position.position_type='natural' and position.is_primary;
  select count(*),min(position.position_key)
    into v_specific_count,v_specific_position
  from public.player_positions position
  where position.player_id=new.player_id
    and position.position_type='specific' and position.is_primary;
  if v_primary_count>1 or v_specific_count>1 then
    raise exception 'Posición principal ambigua' using errcode='23514';
  end if;
  new.player_name_snapshot:=v_name;
  new.player_shirt_name_snapshot:=v_shirt_name;
  new.position_key_snapshot:=v_position;
  new.specific_position_key_snapshot:=v_specific_position;
  if tg_op='INSERT' then
    new.created_at:=pg_catalog.now();
    new.is_active_for_session:=true;
  end if;
  return new;
end
$function$;
alter function public.guard_planned_session_player_roster() owner to postgres;
revoke all on function public.guard_planned_session_player_roster()
  from public,anon,authenticated,service_role;

create or replace function public.sync_planned_session_roster_v1(
  p_session_id uuid,
  p_expected_revision integer
)
returns integer
language plpgsql security definer set search_path=pg_catalog
as $function$
declare
  v_ctx record;
  v_cancelled_at timestamptz;
  v_retired_at timestamptz;
  v_before jsonb;
  v_after jsonb;
  v_before_03a jsonb;
  v_after_03a jsonb;
  v_revision integer;
  v_active_count integer;
begin
  if p_session_id is null or p_expected_revision is null or p_expected_revision<1 then
    raise exception 'Sesión o revisión no válida' using errcode='22023';
  end if;
  select * into v_ctx
  from public.planned_session_04b_lock(p_session_id,p_expected_revision);
  select session.cancelled_at,session.retired_at
    into v_cancelled_at,v_retired_at
  from public.planned_training_sessions session
  where session.id=p_session_id and session.club_team_season_id=v_ctx.cts_id;
  if v_ctx.session_date<current_date or v_cancelled_at is not null or v_retired_at is not null then
    raise exception 'Solo se sincronizan sesiones actuales o futuras activas' using errcode='23514';
  end if;
  if exists (
    select 1 from public.planned_session_realizations realization
    where realization.session_id=p_session_id
  ) then
    return p_expected_revision;
  end if;
  if exists (
    select membership.player_id
    from public.club_team_season_players membership
    where membership.club_team_season_id=v_ctx.cts_id
      and membership.voided_at is null and membership.has_departed=false
      and membership.left_on is null
    group by membership.player_id having count(*)<>1
  ) then
    raise exception 'Pertenencias activas duplicadas en la plantilla CTS' using errcode='23514';
  end if;

  v_before_03a:=public.planned_session_state(p_session_id);
  v_before:=public.planned_session_04b_state(p_session_id);
  insert into public.planned_session_roster_sync_authorizations_v1(
    session_id,transaction_id,actor_user_id
  ) values (p_session_id,pg_catalog.txid_current(),auth.uid());

  update public.planned_session_player_roster roster
  set source_membership_id=coalesce((
        select membership.id
        from public.club_team_season_players membership
        where membership.club_team_season_id=v_ctx.cts_id
          and membership.player_id=roster.player_id
          and membership.voided_at is null and membership.has_departed=false
          and membership.left_on is null
      ),roster.source_membership_id),
      is_active_for_session=exists (
        select 1 from public.club_team_season_players membership
        where membership.club_team_season_id=v_ctx.cts_id
          and membership.player_id=roster.player_id
          and membership.voided_at is null and membership.has_departed=false
          and membership.left_on is null
      ),
      player_name_snapshot=profile.name,
      player_shirt_name_snapshot=nullif(pg_catalog.btrim(profile.shirt_name),''),
      position_key_snapshot=(select position.position_key
        from public.player_positions position
        where position.player_id=roster.player_id
          and position.position_type='natural' and position.is_primary),
      specific_position_key_snapshot=(select position.position_key
        from public.player_positions position
        where position.player_id=roster.player_id
          and position.position_type='specific' and position.is_primary)
  from public.players_database profile
  where roster.session_id=p_session_id and profile.id=roster.player_id;

  insert into public.planned_session_player_roster(
    session_id,player_id,source_membership_id,player_name_snapshot,
    player_shirt_name_snapshot,position_key_snapshot,
    specific_position_key_snapshot,is_active_for_session
  )
  select p_session_id,membership.player_id,membership.id,profile.name,
    nullif(pg_catalog.btrim(profile.shirt_name),''),natural.position_key,
    specific.position_key,true
  from public.club_team_season_players membership
  join public.players_database profile on profile.id=membership.player_id
  left join public.player_positions natural on natural.player_id=membership.player_id
    and natural.position_type='natural' and natural.is_primary
  left join public.player_positions specific on specific.player_id=membership.player_id
    and specific.position_type='specific' and specific.is_primary
  where membership.club_team_season_id=v_ctx.cts_id
    and membership.voided_at is null and membership.has_departed=false
    and membership.left_on is null
    and not exists (
      select 1 from public.planned_session_player_roster existing
      where existing.session_id=p_session_id
        and existing.player_id=membership.player_id
    );

  delete from public.planned_session_roster_sync_authorizations_v1 authorization
  where authorization.session_id=p_session_id
    and authorization.transaction_id=pg_catalog.txid_current()
    and authorization.actor_user_id=auth.uid();

  v_after:=public.planned_session_04b_state(p_session_id);
  if v_after is not distinct from v_before then return p_expected_revision; end if;
  select count(*)::integer into v_active_count
  from public.planned_session_player_roster roster
  where roster.session_id=p_session_id and roster.is_active_for_session;
  update public.planned_training_sessions
    set revision=revision+1
    where id=p_session_id and revision=p_expected_revision
    returning revision into v_revision;
  if v_revision is null then
    raise exception 'Revisión obsoleta' using errcode='40001';
  end if;
  v_after_03a:=public.planned_session_state(p_session_id);
  insert into public.planned_session_audit_events(
    session_id,revision,actor_membership_id,event_type,changed_sections,
    before_hash,after_hash,metadata
  ) values (
    p_session_id,v_revision,v_ctx.actor_id,
    case when v_ctx.planning_state='draft' then 'draft_saved' else 'confirmed_saved' end,
    array['players'],pg_catalog.md5(v_before_03a::text),pg_catalog.md5(v_after_03a::text),
    pg_catalog.jsonb_build_object(
      'operation','roster_synced_from_cts',
      'players_before_hash',pg_catalog.md5((v_before->'players')::text),
      'players_after_hash',pg_catalog.md5((v_after->'players')::text),
      'active_count',v_active_count
    )
  );
  return v_revision;
end
$function$;
alter function public.sync_planned_session_roster_v1(uuid,integer) owner to postgres;
revoke all on function public.sync_planned_session_roster_v1(uuid,integer)
  from public,anon,authenticated,service_role;
grant execute on function public.sync_planned_session_roster_v1(uuid,integer)
  to authenticated;

create or replace function public.confirm_planned_training_session_realized_v1(
  p_session_id uuid,p_expected_revision integer,p_review_acknowledged boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $function$
declare
  v_ctx record;
  v_session_date date;
  v_planning_state text;
  v_cancelled_at timestamptz;
  v_retired_at timestamptz;
  v_roster_count integer;
  v_default_count integer;
  v_guest_count integer;
  v_status_hash text;
  v_guest_hash text;
  v_realized_at timestamptz;
begin
  if p_review_acknowledged is not true then
    raise exception 'Revisa la lista completa y confirma su revision conjunta'
      using errcode='22023';
  end if;
  if public.planned_session_guests_ready_v1() is not true then
    raise exception 'El backend de invitados o la estructura de realizacion no esta instalado'
      using errcode='55000';
  end if;
  select * into v_ctx from public.planned_session_04b_lock(
    p_session_id,p_expected_revision);
  select s.session_date,s.planning_state,s.cancelled_at,s.retired_at
    into v_session_date,v_planning_state,v_cancelled_at,v_retired_at
  from public.planned_training_sessions s
  where s.id=p_session_id and s.club_team_season_id=v_ctx.cts_id;
  if not found or v_planning_state<>'confirmed' then
    raise exception 'Solo se puede marcar como realizada una sesion confirmada'
      using errcode='23514';
  end if;
  if v_session_date>current_date then
    raise exception 'No se puede marcar como realizada una sesion futura' using errcode='23514';
  end if;
  if v_cancelled_at is not null or v_retired_at is not null then
    raise exception 'Una sesion anulada o retirada no se puede marcar como realizada'
      using errcode='23514';
  end if;
  if exists(select 1 from public.planned_session_realizations r
      where r.session_id=p_session_id) then
    select r.realized_at into v_realized_at
    from public.planned_session_realizations r where r.session_id=p_session_id;
    select count(*)::integer into v_guest_count
    from public.planned_session_realized_guest_snapshots_v1 g
    where g.session_id=p_session_id;
    return pg_catalog.jsonb_build_object('session_id',p_session_id,'already_realized',true,
      'realized_at',v_realized_at,'guest_count',v_guest_count);
  end if;

  select count(*)::integer,
    count(*) filter (where a.session_id is null)::integer,
    pg_catalog.md5(coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'player_id',r.player_id,'status',coalesce(a.status,'available'),
      'source',case when a.session_id is null then 'default' else 'explicit' end)
      order by r.player_id),'[]'::jsonb)::text)
  into v_roster_count,v_default_count,v_status_hash
  from public.planned_session_player_roster r
  left join public.planned_session_player_availability a
    on a.session_id=r.session_id and a.player_id=r.player_id
  where r.session_id=p_session_id and r.is_active_for_session;
  if v_roster_count=0 then
    raise exception 'Sin jugadores activos en la plantilla de la sesión' using errcode='23514';
  end if;

  select count(*)::integer,
    pg_catalog.md5(coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'guest_id',g.id,'name',g.player_name,'origin_team',g.origin_team,
      'position_group',g.position_group,'status',g.status)
      order by g.id),'[]'::jsonb)::text)
  into v_guest_count,v_guest_hash
  from public.planned_session_guests_v1 g
  where g.session_id=p_session_id;

  insert into public.planned_session_realizations(
    session_id,realized_by_membership_id,roster_count,default_available_count
  ) values (p_session_id,v_ctx.actor_id,v_roster_count,v_default_count)
  returning realized_at into v_realized_at;
  insert into public.planned_session_realized_player_statuses(
    session_id,player_id,status,status_source
  )
  select r.session_id,r.player_id,coalesce(a.status,'available'),
    case when a.session_id is null then 'default' else 'explicit' end
  from public.planned_session_player_roster r
  left join public.planned_session_player_availability a
    on a.session_id=r.session_id and a.player_id=r.player_id
  where r.session_id=p_session_id and r.is_active_for_session;
  insert into public.planned_session_realized_guest_snapshots_v1(
    session_id,guest_id,player_name,origin_team,position_group,status
  )
  select p_session_id,g.id,g.player_name,g.origin_team,g.position_group,g.status
  from public.planned_session_guests_v1 g where g.session_id=p_session_id;
  insert into public.planned_session_realization_audit(
    session_id,actor_membership_id,event_type,metadata
  ) values (p_session_id,v_ctx.actor_id,'session_confirmed',
    pg_catalog.jsonb_build_object('roster_count',v_roster_count,
      'default_available_count',v_default_count,'initial_status_hash',v_status_hash,
      'guest_count',v_guest_count,'guest_hash',v_guest_hash,
      'review_acknowledged',true));
  return pg_catalog.jsonb_build_object('session_id',p_session_id,'already_realized',false,
    'realized_at',v_realized_at,'roster_count',v_roster_count,
    'default_available_count',v_default_count,'guest_count',v_guest_count);
end
$function$;
alter function public.confirm_planned_training_session_realized_v1(uuid,integer,boolean)
  owner to postgres;
revoke all on function public.confirm_planned_training_session_realized_v1(uuid,integer,boolean)
  from public,anon,authenticated,service_role;
grant execute on function public.confirm_planned_training_session_realized_v1(uuid,integer,boolean)
  to authenticated,service_role;

create or replace function public.planned_session_roster_sync_ready_v1()
returns boolean
language sql stable security definer set search_path=pg_catalog
as $function$
  select auth.uid() is not null
    and to_regprocedure('public.sync_planned_session_roster_v1(uuid,integer)') is not null
    and (select count(*)=3 from information_schema.columns
      where table_schema='public' and table_name='planned_session_player_roster'
        and column_name in ('player_shirt_name_snapshot','specific_position_key_snapshot','is_active_for_session'))
    and (select pg_catalog.pg_get_functiondef(
      'public.guard_planned_session_player_roster()'::regprocedure
    ) ~ 'planned_session_delete_authorized_v1'
      and pg_catalog.pg_get_functiondef(
      'public.guard_planned_session_player_roster()'::regprocedure
    ) ~ 'planned_session_roster_sync_authorized_v1')
    and (select pg_catalog.pg_get_functiondef(
      'public.confirm_planned_training_session_realized_v1(uuid,integer,boolean)'::regprocedure
    ) ~ 'is_active_for_session')
    and public.planned_session_delete_ready_v1()
    and public.planned_session_guests_ready_v1()
    and not pg_catalog.has_table_privilege('authenticated',
      'public.planned_session_roster_sync_authorizations_v1','SELECT,INSERT,UPDATE,DELETE')
    and not pg_catalog.has_function_privilege('anon',
      'public.sync_planned_session_roster_v1(uuid,integer)','EXECUTE')
    and pg_catalog.has_function_privilege('authenticated',
      'public.sync_planned_session_roster_v1(uuid,integer)','EXECUTE');
$function$;
alter function public.planned_session_roster_sync_ready_v1() owner to postgres;
revoke all on function public.planned_session_roster_sync_ready_v1()
  from public,anon,authenticated,service_role;
grant execute on function public.planned_session_roster_sync_ready_v1()
  to authenticated;

do $postflight$
declare
  v_delete_ready text;
  v_guests_ready text;
begin
  select pg_catalog.pg_get_functiondef('public.planned_session_delete_ready_v1()'::regprocedure)
    into v_delete_ready;
  select pg_catalog.pg_get_functiondef('public.planned_session_guests_ready_v1()'::regprocedure)
    into v_guests_ready;
  if v_delete_ready !~ 'planned_session_delete_contract_v1'
     or v_delete_ready !~ 'planned_session_delete_authorized_v1'
     or v_guests_ready !~ 'planned_session_realized_guest_snapshots_v1' then
    raise exception 'Sincronización Plantilla/Sesiones: se alteró un contrato previo';
  end if;
  if public.planned_session_delete_contract_v1() is not true then
    raise exception 'Sincronización Plantilla/Sesiones: el contrato de eliminación dejó de ser válido';
  end if;
  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conrelid='public.planned_session_player_roster'::regclass
      and conname in ('planned_session_roster_shirt_name_check',
        'planned_session_roster_specific_position_check')
      and convalidated
    having count(*)=2
  ) then
    raise exception 'Sincronización Plantilla/Sesiones: constraints no validados';
  end if;
end
$postflight$;

notify pgrst, 'reload schema';
commit;
