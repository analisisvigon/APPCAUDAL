-- Manual migration. No remote execution.
begin;
select pg_advisory_xact_lock(hashtextextended('nexo:cts_reinforcements_v1',0));
do $$ begin
 if to_regprocedure('public.sync_planned_session_roster_v1(uuid,integer)') is null or to_regprocedure('public.create_own_player_atomic_v2(uuid,uuid,jsonb,jsonb,jsonb,jsonb)') is null then raise exception 'Missing prerequisite RPC'; end if;
 if exists(select 1 from information_schema.columns where table_schema='public' and table_name='club_team_season_players' and column_name='membership_type') then raise exception 'Already installed'; end if;
end $$;
alter table public.club_team_season_players add column membership_type text not null default 'regular' check (membership_type in ('regular','first_team','academy'));
-- Preserve the exact installed sync definition for rollback.
create table public.cts_reinforcements_rollback_v1 (definition text not null);
alter table public.cts_reinforcements_rollback_v1 enable row level security;
revoke all on public.cts_reinforcements_rollback_v1 from public,anon,authenticated,service_role;
insert into public.cts_reinforcements_rollback_v1 select pg_get_functiondef('public.sync_planned_session_roster_v1(uuid,integer)'::regprocedure);
create function public.set_cts_membership_type_v1(p_cts_id uuid,p_player_id uuid,p_type text) returns void language plpgsql security definer set search_path=pg_catalog as $$
begin
 if auth.uid() is null or public.can_write_club_team_season(p_cts_id) is not true then raise exception 'CTS_WRITE_DENIED' using errcode='42501'; end if;
 if p_type is null or p_type not in ('regular','first_team','academy') then raise exception 'Invalid membership type' using errcode='22023'; end if;
 perform 1 from public.club_team_seasons c join public.club_seasons s on s.id=c.season_id and s.club_id=c.club_id where c.id=p_cts_id and s.status='open' for update of s;
 if not found then raise exception 'Closed season' using errcode='42501'; end if;
 update public.club_team_season_players set membership_type=p_type where club_team_season_id=p_cts_id and player_id=p_player_id and voided_at is null and not has_departed and left_on is null;
 if not found then raise exception 'Player outside CTS' using errcode='23514'; end if;
end $$;
create function public.create_own_player_with_membership_v1(p_club_team_season_id uuid,p_own_player_id uuid,p_player jsonb,p_positions jsonb,p_sources jsonb,p_traits jsonb,p_type text) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare result jsonb;
begin
 result:=public.create_own_player_atomic_v2(p_club_team_season_id,p_own_player_id,p_player,p_positions,p_sources,p_traits);
 perform public.set_cts_membership_type_v1(p_club_team_season_id,(result->>'globalPlayerId')::uuid,p_type);
 return result;
end $$;
create or replace function public.sync_planned_session_roster_membership_v2(
  p_session_id uuid,
  p_expected_revision integer,
  p_refuerzo uuid, p_include boolean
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
    if p_refuerzo is not null then raise exception 'Sesión realizada' using errcode='23514'; end if;
    return p_expected_revision;
  end if;
  if p_refuerzo is not null and (p_include is null or not exists (select 1 from public.club_team_season_players m where m.club_team_season_id=v_ctx.cts_id and m.player_id=p_refuerzo and m.voided_at is null and not m.has_departed and m.left_on is null and m.membership_type <> 'regular')) then
    raise exception 'Refuerzo no autorizado o no vigente' using errcode='23514';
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
          and (membership.membership_type = 'regular' or case when roster.player_id=p_refuerzo then p_include else roster.is_active_for_session and roster.source_membership_id=membership.id end)
      ),
      player_name_snapshot=profile.name,
      player_shirt_name_snapshot=nullif(pg_catalog.btrim(profile.shirt_name),''),
      position_key_snapshot=(select player_position.position_key
        from public.player_positions player_position
        where player_position.player_id=roster.player_id
          and player_position.position_type='natural' and player_position.is_primary),
      specific_position_key_snapshot=(select player_position.position_key
        from public.player_positions player_position
        where player_position.player_id=roster.player_id
          and player_position.position_type='specific' and player_position.is_primary)
  from public.players_database profile
  where roster.session_id=p_session_id and profile.id=roster.player_id;

  insert into public.planned_session_player_roster(
    session_id,player_id,source_membership_id,player_name_snapshot,
    player_shirt_name_snapshot,position_key_snapshot,
    specific_position_key_snapshot,is_active_for_session
  )
  select p_session_id,membership.player_id,membership.id,profile.name,
    nullif(pg_catalog.btrim(profile.shirt_name),''),natural_position.position_key,
    specific_position.position_key,true
  from public.club_team_season_players membership
  join public.players_database profile on profile.id=membership.player_id
  left join public.player_positions natural_position on natural_position.player_id=membership.player_id
    and natural_position.position_type='natural' and natural_position.is_primary
  left join public.player_positions specific_position on specific_position.player_id=membership.player_id
    and specific_position.position_type='specific' and specific_position.is_primary
  where membership.club_team_season_id=v_ctx.cts_id
    and membership.voided_at is null and membership.has_departed=false
    and membership.left_on is null
    and (membership.membership_type='regular' or (membership.player_id=p_refuerzo and p_include))
    and not exists (
      select 1 from public.planned_session_player_roster existing
      where existing.session_id=p_session_id
        and existing.player_id=membership.player_id
    );

  delete from public.planned_session_roster_sync_authorizations_v1 sync_token
  where sync_token.session_id=p_session_id
    and sync_token.transaction_id=pg_catalog.txid_current()
    and sync_token.actor_user_id=auth.uid();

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
    raise exception 'Revisión obsoleta' using errcode='PT409';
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
      'operation',case when p_refuerzo is null then 'roster_synced_from_cts' else 'reinforcement_selection' end,
      'reinforcement_player_id',p_refuerzo,
      'reinforcement_included',p_include,
      'players_before_hash',pg_catalog.md5((v_before->'players')::text),
      'players_after_hash',pg_catalog.md5((v_after->'players')::text),
      'active_count',v_active_count
    )
  );
  return v_revision;
end
$function$;

create or replace function public.sync_planned_session_roster_v1(p_session_id uuid,p_expected_revision integer) returns integer language sql security definer set search_path=pg_catalog as $$ select public.sync_planned_session_roster_membership_v2(p_session_id,p_expected_revision,null,null) $$;
create function public.set_planned_session_reinforcement_v1(p_session_id uuid,p_expected_revision integer,p_player_id uuid,p_include boolean) returns integer language plpgsql security definer set search_path=pg_catalog as $$ begin
 if p_player_id is null or p_include is null then raise exception 'Invalid reinforcement' using errcode='22023'; end if;
 return public.sync_planned_session_roster_membership_v2(p_session_id,p_expected_revision,p_player_id,p_include);
end $$;
revoke all on function public.sync_planned_session_roster_membership_v2(uuid,integer,uuid,boolean) from public,anon,authenticated,service_role;
revoke all on function public.set_cts_membership_type_v1(uuid,uuid,text),public.create_own_player_with_membership_v1(uuid,uuid,jsonb,jsonb,jsonb,jsonb,text),public.set_planned_session_reinforcement_v1(uuid,integer,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.set_cts_membership_type_v1(uuid,uuid,text),public.create_own_player_with_membership_v1(uuid,uuid,jsonb,jsonb,jsonb,jsonb,text),public.set_planned_session_reinforcement_v1(uuid,integer,uuid,boolean) to authenticated;
create function public.get_cts_membership_types_v1(p_cts_id uuid) returns table(player_id uuid,membership_type text) language plpgsql security definer set search_path=pg_catalog as $$ begin
 if auth.uid() is null or public.can_read_club_team_season(p_cts_id) is not true then raise exception 'CTS_READ_DENIED' using errcode='42501'; end if;
 return query select m.player_id,m.membership_type from public.club_team_season_players m where m.club_team_season_id=p_cts_id and m.voided_at is null and not m.has_departed and m.left_on is null;
end $$;
revoke all on function public.get_cts_membership_types_v1(uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_cts_membership_types_v1(uuid) to authenticated;
commit;
