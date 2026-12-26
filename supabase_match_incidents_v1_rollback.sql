-- Roll back only before recording dated incidents. Preserve all data otherwise.
begin;
do $$
begin
  if exists(select 1 from public.partido_estadisticas_jugador where incident_minutes is not null) then
    raise exception 'Existen incidencias registradas. Exportar y reconciliar sus minutos y agregados antes de revertir.';
  end if;
end
$$;
create or replace function public.mutate_match_substitution_atomic(
  p_operation text, p_partido_id uuid, p_event_id uuid, p_event jsonb, p_match_duration integer default null
) returns jsonb language plpgsql security definer set search_path = pg_catalog
as $fn$
declare scope_id uuid;
begin
  if public.has_authorized_staff_scope() is not true or public.can_write_match(p_partido_id) is not true then
    raise exception 'Partido sin permiso de escritura' using errcode = '42501';
  end if;
  select p.club_team_season_id into scope_id from public.partidos p where p.id = p_partido_id;
  perform public.lock_availability_cts_2a4(scope_id);
  perform 1 from public.partidos p where p.id = p_partido_id and p.club_team_season_id = scope_id for update of p;
  if not found or public.can_write_match(p_partido_id) is not true then
    raise exception 'Partido sin permiso de escritura' using errcode = '42501';
  end if;
  return public.mutate_match_substitution_atomic_internal_2a(
    p_operation,p_partido_id,p_event_id,p_event,p_match_duration);
end
$fn$;
drop function public.mutate_match_incident_atomic(uuid,uuid,jsonb,jsonb,integer);
drop function public.sync_match_dismissals_v1(uuid,integer,uuid);
drop function public.match_incident_order_v1(text,integer);
drop function public.match_incidents_legacy_v1(integer,boolean,boolean);
drop trigger guard_match_incident_projection_v1 on public.partido_estadisticas_jugador;
drop function public.guard_match_incident_projection_v1();
alter table public.partido_estadisticas_jugador drop column incident_minutes;
commit;
