-- Safe rollback before recording incidents. Refuses to discard any chronology
-- or projection baseline; rollback with live data requires reconciliation.
begin;
set local lock_timeout='5s';
lock table public.partidos,public.partido_estadisticas_jugador,public.partido_eventos_gol in access exclusive mode;
do $$
declare ddl text;
begin
  if current_user<>'postgres' or auth.uid() is not null then raise exception 'Ejecutar como postgres sin JWT'; end if;
  if exists(select 1 from public.partido_estadisticas_jugador s where incident_minutes_before_dismissal is not null
    or (incident_minutes is not null and incident_minutes is distinct from public.match_incidents_legacy_v1(
      coalesce(s.yellow_count,case when s.yellow then 1 else 0 end),s.red,s.injured)))
    or exists(select 1 from public.partidos where incident_projection_duration is not null) then
    raise exception 'Existen incidencias o proyecciones registradas. No se descartan datos; reconciliar antes de revertir.' using errcode='PT409';
  end if;
  ddl:=pg_get_functiondef('public.mutate_match_substitution_incidents_base_v1(text,uuid,uuid,jsonb,integer)'::regprocedure);
  if position('FUNCTION public.mutate_match_substitution_incidents_base_v1(' in ddl)=0 then raise exception 'No se encuentra la RPC original'; end if;
  execute replace(ddl,'FUNCTION public.mutate_match_substitution_incidents_base_v1(','FUNCTION public.mutate_match_substitution_atomic(');
end
$$;
drop function public.mutate_match_incident_atomic(uuid,uuid,jsonb,jsonb,integer);
drop function public.sync_match_dismissal_v1(uuid,uuid,integer,boolean);
drop trigger guard_goal_after_match_dismissal_v1 on public.partido_eventos_gol;
drop function public.guard_goal_after_match_dismissal_v1();
drop function public.match_incident_participation_v1(uuid,uuid,integer);
drop function public.match_incident_duration_v1(uuid);
drop function public.match_incident_order_v1(text,integer);
drop function public.match_incidents_legacy_v1(integer,boolean,boolean);
drop function public.mutate_match_substitution_incidents_base_v1(text,uuid,uuid,jsonb,integer);
drop trigger guard_match_incident_projection_v1 on public.partido_estadisticas_jugador;
drop function public.guard_match_incident_projection_v1();
drop trigger guard_match_incident_duration_v1 on public.partidos;
drop function public.guard_match_incident_duration_v1();
alter table public.partido_estadisticas_jugador drop column incident_minutes, drop column incident_minutes_before_dismissal;
alter table public.partidos drop column incident_projection_duration;
commit;
