-- Instalar después del inventario. Transacción sin UPDATE/DELETE de sesiones.
begin;
lock table public.planned_training_sessions in share row exclusive mode;
do $pre$
declare v_body text;
begin
  if (select btrim(replace(prosrc,E'\r',''),E' \t\n\r') from pg_catalog.pg_proc
      where oid=to_regprocedure('public.save_planned_session_mc_v4(uuid,integer,integer)'))
      is distinct from $rpc$declare v_cts uuid; v_club uuid; v_status text;
  v_s public.planned_training_sessions%rowtype; v_actor uuid;
  v_before text; v_after text; v_revision integer;
begin
  if auth.uid() is null or p_session_id is null or p_expected_revision is null or
     (p_mc_number is not null and (p_mc_number<1 or p_mc_number>9999)) then
    raise exception 'Asignación MC no autorizada o inválida' using errcode='42501';
  end if;
  select s.club_team_season_id into v_cts from public.planned_training_sessions s
    where s.id=p_session_id;
  if v_cts is null or public.can_write_club_team_season(v_cts) is not true then
    raise exception 'Sesión no autorizada' using errcode='42501';
  end if;
  select cts.club_id,se.status into v_club,v_status
  from public.club_team_seasons cts
  join public.club_seasons se on se.id=cts.season_id and se.club_id=cts.club_id
  where cts.id=v_cts for update of se;
  if not found or v_status<>'open' or
     public.can_write_club_team_season(v_cts) is not true then
    raise exception 'Temporada cerrada o acceso revocado' using errcode='42501';
  end if;
  select * into v_s from public.planned_training_sessions s
    where s.id=p_session_id for update;
  if not found or v_s.revision<>p_expected_revision then
    raise exception 'Revisión obsoleta' using errcode='40001';
  end if;
  select m.id into v_actor from public.club_memberships m
    where m.club_id=v_club and m.user_id=auth.uid() and m.is_active
      and m.role in ('owner','admin','staff')
    order by m.id limit 1 for share of m;
  if v_actor is null then
    raise exception 'Membresía no autorizada' using errcode='42501';
  end if;
  if exists(select 1 from public.club_memberships m
      where m.id=v_actor and m.role='staff') then
    perform 1 from public.club_team_season_permissions p
      where p.club_id=v_club and p.membership_id=v_actor
        and p.club_team_season_id=v_cts for share of p;
    if not found then raise exception 'Asignación revocada' using errcode='42501'; end if;
  end if;
  if v_s.mc_number is not distinct from p_mc_number then return v_s.revision; end if;
  v_before:=pg_catalog.md5(pg_catalog.jsonb_build_object(
    'session',public.planned_session_state(p_session_id),'mc_number',v_s.mc_number)::text);
  update public.planned_training_sessions
    set mc_number=p_mc_number,revision=revision+1
    where id=p_session_id returning revision into v_revision;
  v_after:=pg_catalog.md5(pg_catalog.jsonb_build_object(
    'session',public.planned_session_state(p_session_id),'mc_number',p_mc_number)::text);
  insert into public.planned_session_audit_events
    (session_id,revision,actor_membership_id,event_type,changed_sections,
     before_hash,after_hash,metadata)
  values (p_session_id,v_revision,v_actor,
    case when v_s.planning_state='confirmed' then 'confirmed_saved' else 'draft_saved' end,
    array['microcycle'],v_before,v_after,
    pg_catalog.jsonb_build_object('previous_mc',v_s.mc_number,'next_mc',p_mc_number));
  return v_revision;
end$rpc$ then
    raise exception 'RPC MC instalada distinta de la revisión autorizada. Revisar inventario.';
  end if;
  select prosrc into v_body from pg_catalog.pg_proc
    where oid=to_regprocedure('public.guard_planned_session_mc_v4()');
  if btrim(replace(v_body,E'\r',''),E' \t\n\r') is distinct from $old$declare v_monday date;
begin
  if tg_op='DELETE' then return old; end if;
  if new.mc_number is null then return new; end if;
  if new.mc_number<1 or new.mc_number>9999 then
    raise exception 'Número MC fuera de rango' using errcode='23514';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'nexo-mc-v4:'||new.club_team_season_id::text,0));
  v_monday:=pg_catalog.date_trunc('week',new.session_date::timestamp)::date;
  if exists(select 1 from public.planned_training_sessions other
      where other.club_team_season_id=new.club_team_season_id and other.id<>new.id
        and other.mc_number is not null
        and other.session_date between v_monday and v_monday+6
        and other.mc_number<>new.mc_number) then
    raise exception 'La semana ya tiene otro número MC' using errcode='23514';
  end if;
  if exists(select 1 from public.planned_training_sessions other
      where other.club_team_season_id=new.club_team_season_id and other.id<>new.id
        and other.mc_number=new.mc_number
        and other.session_date not between v_monday and v_monday+6) then
    raise exception 'El número MC pertenece a otra semana' using errcode='23505';
  end if;
  return new;
end$old$
     and btrim(replace(v_body,E'\r',''),E' \t\n\r') is distinct from $new$begin
  if tg_op='DELETE' then return old; end if;
  if new.mc_number is not null and (new.mc_number<1 or new.mc_number>9999) then
    raise exception 'Número MC fuera de rango' using errcode='23514';
  end if;
  return new;
end$new$ then
    raise exception 'Guard MC distinto del V4 revisado. Revisar inventario antes de continuar.';
  end if;
  if not exists(select 1 from pg_catalog.pg_trigger
    where tgrelid='public.planned_training_sessions'::regclass and tgname='planned_sessions_mc_v4_guard'
      and tgfoid=to_regprocedure('public.guard_planned_session_mc_v4()') and tgtype=23
      and tgenabled='O' and not tgisinternal
      and strpos(pg_get_triggerdef(oid),'UPDATE OF session_date, mc_number')>0) then
    raise exception 'Trigger MC no compatible';
  end if;
  if to_regprocedure('public.save_planned_session_mc_v4(uuid,integer,integer)') is null
     or not exists(select 1 from pg_catalog.pg_constraint where conrelid='public.planned_training_sessions'::regclass
       and conname='planned_sessions_mc_v4_check' and contype='c' and convalidated) then
    raise exception 'Falta RPC o CHECK MC V4';
  end if;
end $pre$;
create temporary table nexo_mc_manual_before on commit drop as
select pg_catalog.pg_get_functiondef('public.save_planned_session_mc_v4(uuid,integer,integer)'::regprocedure) as rpc,
       (select jsonb_agg(jsonb_build_array(id,mc_number,revision) order by id)
        from public.planned_training_sessions) as assignments;
create or replace function public.guard_planned_session_mc_v4()
returns trigger language plpgsql security definer set search_path=pg_catalog as $fn$
begin
  if tg_op='DELETE' then return old; end if;
  if new.mc_number is not null and (new.mc_number<1 or new.mc_number>9999) then
    raise exception 'Número MC fuera de rango' using errcode='23514';
  end if;
  return new;
end
$fn$;
-- CREATE OR REPLACE mantiene propietario, OID y ACL. Se conserva el trigger.
do $post$
begin
  if exists(select 1 from nexo_mc_manual_before b
    where b.rpc is distinct from pg_catalog.pg_get_functiondef('public.save_planned_session_mc_v4(uuid,integer,integer)'::regprocedure)
       or b.assignments is distinct from (select jsonb_agg(jsonb_build_array(id,mc_number,revision) order by id)
          from public.planned_training_sessions)) then
    raise exception 'Cambios inesperados en RPC o asignaciones; rollback';
  end if;
  if (select btrim(replace(prosrc,E'\r',''),E' \t\n\r') from pg_catalog.pg_proc
      where oid='public.guard_planned_session_mc_v4()'::regprocedure) is distinct from $expected$begin
  if tg_op='DELETE' then return old; end if;
  if new.mc_number is not null and (new.mc_number<1 or new.mc_number>9999) then
    raise exception 'Número MC fuera de rango' using errcode='23514';
  end if;
  return new;
end$expected$ then
    raise exception 'Contrato MC manual incorrecto';
  end if;
end $post$;
commit;

