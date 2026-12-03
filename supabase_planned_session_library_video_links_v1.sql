-- Session-local video override for Library snapshots. No new table or column.
begin;
select pg_advisory_xact_lock(hashtextextended('nexo:planned-session-library-video-links:v1', 0));

do $$
begin
  if to_regclass('public.planned_training_sessions') is null
     or to_regclass('public.planned_session_items') is null
     or to_regclass('public.planned_session_realizations') is null
     or to_regprocedure('public.can_write_club_team_season(uuid)') is null then
    raise exception 'Falta el contrato instalado de Sesiones requerido por los enlaces de Biblioteca';
  end if;
end $$;

create or replace function public.planned_session_library_video_links_ready_v1()
returns boolean language sql stable security definer set search_path=pg_catalog as $$
select true
$$;

create or replace function public.save_planned_session_library_video_links_v1(
  p_cts_id uuid, p_session_id uuid, p_expected_revision integer, p_changes jsonb)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare
  v_change jsonb; v_item public.planned_session_items%rowtype; v_working jsonb;
  v_value text; v_expected_value text; v_expected_present boolean;
  v_current_present boolean; v_current_value text; v_club uuid; v_status text;
  v_actor uuid; v_role text; v_revision integer;
begin
  if auth.uid() is null or p_cts_id is null or p_session_id is null or
     p_expected_revision is null or p_expected_revision < 1 or
     jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes) > 100 then
    raise exception 'Contrato de enlaces de sesión inválido' using errcode='22023';
  end if;
  if public.can_write_club_team_season(p_cts_id) is not true then
    raise exception 'Edición no autorizada' using errcode='42501';
  end if;

  -- Same season -> session lock order used by ordinary session saves.
  select s.status,c.club_id into v_status,v_club
  from public.club_seasons s join public.club_team_seasons c
    on c.season_id=s.id and c.club_id=s.club_id
  where c.id=p_cts_id for update of s;
  if v_status is distinct from 'open' or public.can_write_club_team_season(p_cts_id) is not true then
    raise exception 'Permiso revocado o temporada cerrada' using errcode='42501';
  end if;
  select revision into v_revision from public.planned_training_sessions
    where id=p_session_id and club_team_season_id=p_cts_id for update;
  if not found then raise exception 'Sesión no autorizada' using errcode='42501'; end if;
  if v_revision is distinct from p_expected_revision then
    raise exception 'Revisión obsoleta; recarga antes de reintentar' using errcode='40001';
  end if;
  if exists(select 1 from public.planned_session_realizations where session_id=p_session_id) then
    raise exception 'Una sesión realizada conserva su snapshot histórico' using errcode='42501';
  end if;

  select m.id,m.role into v_actor,v_role from public.club_memberships m
    where m.club_id=v_club and m.user_id=auth.uid() and m.is_active
      and m.role in ('owner','admin','staff') order by m.id limit 1 for share of m;
  if not found then raise exception 'Membresía revocada' using errcode='42501'; end if;
  if v_role='staff' then
    perform 1 from public.club_team_season_permissions p
      where p.membership_id=v_actor and p.club_id=v_club and p.club_team_season_id=p_cts_id
      for share of p;
    if not found then raise exception 'Asignación CTS revocada' using errcode='42501'; end if;
  end if;
  if public.can_write_club_team_season(p_cts_id) is not true then
    raise exception 'Permiso revocado' using errcode='42501';
  end if;
  if (select count(*) from jsonb_array_elements(p_changes)) is distinct from
     (select count(distinct value->>'item_id') from jsonb_array_elements(p_changes)) then
    raise exception 'Actividad repetida en los cambios de enlaces' using errcode='22023';
  end if;

  for v_change in select value from jsonb_array_elements(p_changes) loop
    if jsonb_typeof(v_change) is distinct from 'object' or
       not (v_change ?& array['item_id','expected_present','expected_value','value']) or
       v_change-array['item_id','expected_present','expected_value','value']::text[] <> '{}'::jsonb or
       jsonb_typeof(v_change->'expected_present') is distinct from 'boolean' or
       jsonb_typeof(v_change->'expected_value') not in ('string','null') or
       jsonb_typeof(v_change->'value') not in ('string','null') then
      raise exception 'Cambio de enlace inválido' using errcode='22023';
    end if;
    v_expected_present := (v_change->>'expected_present')::boolean;
    v_expected_value := v_change->>'expected_value';
    v_value := v_change->>'value';
    if v_value is not null and (char_length(v_value)>2048 or
       v_value !~ '^https://[^[:space:]<>"'']+$') then
      raise exception 'El enlace debe ser una URL HTTPS válida' using errcode='23514';
    end if;
    select * into strict v_item from public.planned_session_items
      where id=(v_change->>'item_id')::uuid and session_id=p_session_id for update;
    if v_item.kind is distinct from 'library_task' or
       jsonb_typeof(v_item.task_snapshot->'working') is distinct from 'object' then
      raise exception 'La actividad no es una copia válida de Biblioteca' using errcode='23514';
    end if;
    v_working := v_item.task_snapshot->'working';
    v_current_present := v_working ? 'video_url';
    v_current_value := v_working->>'video_url';
    -- An already-applied value makes network retries idempotent.
    if v_current_present and v_current_value is not distinct from v_value then continue; end if;
    if v_current_present is distinct from v_expected_present or
       v_current_value is distinct from v_expected_value then
      raise exception 'Enlace modificado por otro usuario; recarga antes de reintentar' using errcode='40001';
    end if;
    update public.planned_session_items set task_snapshot=jsonb_set(task_snapshot,'{working}',
      jsonb_set(v_working,'{video_url}',coalesce(to_jsonb(v_value),'null'::jsonb),true),false)
      where id=v_item.id and session_id=p_session_id;
  end loop;
end $$;

alter function public.planned_session_library_video_links_ready_v1() owner to postgres;
alter function public.save_planned_session_library_video_links_v1(uuid,uuid,integer,jsonb) owner to postgres;
revoke all on function public.planned_session_library_video_links_ready_v1(),
  public.save_planned_session_library_video_links_v1(uuid,uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function public.planned_session_library_video_links_ready_v1(),
  public.save_planned_session_library_video_links_v1(uuid,uuid,integer,jsonb) to authenticated;
commit;
