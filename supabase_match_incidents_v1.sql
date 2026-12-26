-- Local migration. Run preflight first. No remote execution performed.
begin;

do $preflight$
declare required record;
begin
  if auth.uid() is not null or to_regprocedure('public.can_write_match(uuid)') is null
    or to_regprocedure('public.has_authorized_staff_scope()') is null
    or to_regprocedure('public.lock_availability_cts_2a4(uuid)') is null
    or to_regprocedure('public.mutate_match_substitution_atomic_internal_2a(text,uuid,uuid,jsonb,integer)') is null
    or to_regclass('public.partido_eventos_sustitucion') is null
    or to_regclass('public.partido_estadisticas_jugador') is null then
    raise exception 'Se requiere el contrato de sustituciones Core 31 y seguridad CTS 2A';
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public'
    and table_name='partido_estadisticas_jugador' and column_name='incident_minutes') then
    raise exception 'incident_minutes ya existe; revisar antes de migrar';
  end if;
  for required in select * from (values
    ('partido_estadisticas_jugador','jugador_id'),('partido_estadisticas_jugador','partido_id'),
    ('partido_estadisticas_jugador','yellow'),('partido_estadisticas_jugador','yellow_count'),
    ('partido_estadisticas_jugador','red'),('partido_estadisticas_jugador','injured'),
    ('partido_estadisticas_jugador','minutes'),('partido_estadisticas_jugador','replacement_name'),
    ('partido_convocados','jugador_id'),('partido_convocados','partido_id'),
    ('partido_eventos_gol','scorer_id'),('partido_eventos_gol','assistant_id'),
    ('partido_eventos_gol','partido_id'),('partido_eventos_gol','minute'),
    ('partidos','date'),('partidos','time'),('partidos','status'),('partidos','club_team_season_id')
  ) as cols(tbl,col) loop
    if not exists(select 1 from information_schema.columns where table_schema='public'
      and table_name=required.tbl and column_name=required.col) then
      raise exception 'Falta el contrato %.%', required.tbl, required.col;
    end if;
  end loop;
end
$preflight$;

alter table public.partido_estadisticas_jugador add column incident_minutes jsonb;
alter table public.partido_estadisticas_jugador add constraint match_incident_minutes_object
  check (incident_minutes is null or jsonb_typeof(incident_minutes)='object');

-- Legacy rating and other stats upserts must not overwrite projections from
-- another staff member's newer incident transaction.
create function public.guard_match_incident_projection_v1()
returns trigger language plpgsql set search_path=pg_catalog as $$
begin
  if current_user <> 'postgres' then
    if tg_op='INSERT' then
      if new.incident_minutes is not null then
        raise exception 'Registrar incidencias mediante la RPC autorizada' using errcode='42501';
      end if;
    elsif new.incident_minutes is distinct from old.incident_minutes or
      (old.incident_minutes is not null and
        (coalesce(new.yellow,false) is distinct from coalesce(old.yellow,false)
          or coalesce(new.yellow_count,0) is distinct from coalesce(old.yellow_count,0)
          or coalesce(new.red,false) is distinct from coalesce(old.red,false)
          or coalesce(new.injured,false) is distinct from coalesce(old.injured,false)
          or ((old.incident_minutes->>'red' is not null or old.incident_minutes->>'yellow2' is not null)
            and new.minutes is distinct from old.minutes))) then
      raise exception 'Las incidencias cambiaron. Recarga el partido y usa el editor de incidencias.' using errcode='40001';
    end if;
  end if;
  return new;
end
$$;
create trigger guard_match_incident_projection_v1 before insert or update on public.partido_estadisticas_jugador
for each row execute function public.guard_match_incident_projection_v1();

-- A null JSON field preserves the complete historical aggregate. A null value
-- inside the object represents a recorded incident with an unknown minute.
create function public.match_incidents_legacy_v1(p_yellow integer,p_red boolean,p_injury boolean)
returns jsonb language sql immutable set search_path=pg_catalog as $$
  select case when p_yellow >= 1 then '{"yellow1":null}'::jsonb else '{}'::jsonb end
    || case when p_yellow >= 2 then '{"yellow2":null}'::jsonb else '{}'::jsonb end
    || case when p_red and p_yellow < 2 then '{"red":null}'::jsonb else '{}'::jsonb end
    || case when p_injury then '{"injury":null}'::jsonb else '{}'::jsonb end
$$;

create function public.match_incident_order_v1(p_value text,p_duration integer)
returns integer language plpgsql immutable set search_path=pg_catalog as $$
declare base integer; added integer;
begin
  if p_value is null then return null; end if;
  if p_value !~ '^[0-9]{1,3}(\+[0-9]{1,2})?$' then
    raise exception 'Minuto de incidencia no válido' using errcode='22023';
  end if;
  base := split_part(p_value,'+',1)::integer;
  added := coalesce(nullif(split_part(p_value,'+',2),''),'0')::integer;
  if base < 1 or base > p_duration or (position('+' in p_value)>0 and
    (added=0 or not (base = any(case when p_duration>105 then array[45,90,105,p_duration]
       when p_duration>90 then array[45,90,p_duration]
       else array[(p_duration+1)/2,p_duration] end)))) then
    raise exception 'Minuto fuera de los periodos del partido' using errcode='22023';
  end if;
  return base*100+added;
end
$$;

-- Reuse the canonical substitutions to determine entry and exit. Substitutions
-- at the same ordinary minute precede dismissals at that minute. Added time
-- is retained in the incident label; played minutes use the existing capped
-- nominal match duration.
create function public.sync_match_dismissals_v1(p_match uuid,p_duration integer,p_restore uuid default null)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare player_row record; dismissal integer; entered integer; exited integer; target integer;
begin
  for player_row in
    select s.jugador_id,s.incident_minutes,s.role,s.minutes from public.partido_estadisticas_jugador s
    where s.partido_id=p_match and s.jugador_id is not null
      and (s.incident_minutes->>'yellow2' is not null or s.incident_minutes->>'red' is not null or s.jugador_id=p_restore)
  loop
    dismissal := public.match_incident_order_v1(coalesce(player_row.incident_minutes->>'yellow2',player_row.incident_minutes->>'red'),p_duration)/100;
    if not exists(select 1 from public.partido_eventos_sustitucion e where e.partido_id=p_match)
       and exists(select 1 from public.partido_estadisticas_jugador s where s.partido_id=p_match and nullif(btrim(s.replacement_name),'') is not null) then
      raise exception 'La secuencia histórica de cambios debe verificarse y materializarse antes de registrar una expulsión';
    end if;
    select min(e.minute) into entered from public.partido_eventos_sustitucion e where e.partido_id=p_match and e.incoming_jugador_id=player_row.jugador_id;
    if exists(select 1 from public.partido_alineacion_slots l where l.partido_id=p_match and l.scope='stats' and l.jugador_id=player_row.jugador_id) then entered:=0; end if;
    select min(e.minute) into exited from public.partido_eventos_sustitucion e where e.partido_id=p_match and e.outgoing_jugador_id=player_row.jugador_id;
    if dismissal is not null and (entered>dismissal or exited>dismissal) then
      raise exception 'La expulsión contradice una sustitución posterior; revisa la secuencia de cambios' using errcode='23514';
    end if;
    if entered is null then
      if dismissal is not null and (player_row.role='Titular' or
        case when btrim(player_row.minutes::text)~'^[0-9]+$' then player_row.minutes::integer>0 else false end) then
        raise exception 'No se puede identificar la entrada al campo de este jugador; revisa la alineación y cambios';
      end if;
      continue;
    end if;
    target := greatest(0,least(p_duration,coalesce(exited,p_duration),coalesce(dismissal,p_duration))-entered);
    update public.partido_estadisticas_jugador s set minutes=target::text
      where s.partido_id=p_match and s.jugador_id=player_row.jugador_id;
  end loop;
end
$$;

create function public.mutate_match_incident_atomic(
  p_partido_id uuid,p_jugador_id uuid,p_expected jsonb,p_incidents jsonb,p_match_duration integer
) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  scope_id uuid; match_data jsonb; stats_row public.partido_estadisticas_jugador%rowtype;
  current_incidents jsonb; item record; first_order integer; dismissal_order integer;
  yellow_count_value integer; restore_player uuid; official_duration integer; observed_duration integer;
begin
  if public.has_authorized_staff_scope() is not true or public.can_write_match(p_partido_id) is not true then
    raise exception 'Partido sin permiso de escritura' using errcode='42501';
  end if;
  select p.club_team_season_id into scope_id from public.partidos p where p.id=p_partido_id;
  perform public.lock_availability_cts_2a4(scope_id);
  select to_jsonb(p) into match_data from public.partidos p where p.id=p_partido_id and p.club_team_season_id=scope_id for update of p;
  if not found or public.can_write_match(p_partido_id) is not true then
    raise exception 'Partido sin permiso de escritura' using errcode='42501';
  end if;
  if nullif(match_data->>'date','') is null or
     (match_data->>'date')::date > current_date or
     ((match_data->>'date')::date=current_date and nullif(match_data->>'time','') is not null and (match_data->>'time')::time>localtime)
     or lower(coalesce(match_data->>'status','')) in ('aplazado','suspendido','cancelado','postponed','suspended','cancelled') then
    raise exception 'Este partido no admite incidencias por fecha o estado' using errcode='23514';
  end if;
  if p_match_duration is null or p_match_duration not between 1 and 180
    or jsonb_typeof(p_incidents) is distinct from 'object' then
    raise exception 'Duración o incidencias no válidas' using errcode='22023';
  end if;
  select max(value::integer) into official_duration from unnest(array[
    match_data->>'duration',match_data->>'match_duration',match_data->>'official_duration',match_data->>'minutes'
  ]) value where value~'^[0-9]{1,3}$' and value::integer>0;
  select max(case when btrim(s.minutes::text)~'^[0-9]{1,3}$' then s.minutes::integer end) into observed_duration
    from public.partido_estadisticas_jugador s where s.partido_id=p_partido_id;
  if p_match_duration <> greatest(coalesce(official_duration,90),case when observed_duration>90 then observed_duration else 0 end) then
    raise exception 'La duración del partido ha cambiado. Recarga antes de registrar la incidencia';
  end if;
  select * into strict stats_row from public.partido_estadisticas_jugador s
    where s.partido_id=p_partido_id and s.jugador_id=p_jugador_id for update;
  if not exists (select 1 from public.partido_convocados c where c.partido_id=p_partido_id and c.jugador_id=p_jugador_id)
     and not exists (select 1 from public.partido_alineacion_slots l where l.partido_id=p_partido_id and l.scope='stats' and l.jugador_id=p_jugador_id) then
    raise exception 'El jugador no pertenece a la convocatoria identificada de este partido';
  end if;
  if coalesce(stats_row.yellow_count,0)>2 then
    raise exception 'Registro histórico con más de dos amarillas. Revisar antes de editar.';
  end if;
  current_incidents := coalesce(stats_row.incident_minutes,public.match_incidents_legacy_v1(
    coalesce(stats_row.yellow_count,case when stats_row.yellow then 1 else 0 end),stats_row.red,stats_row.injured));
  if current_incidents is distinct from p_expected then
    raise exception 'Las incidencias cambiaron. Recarga el partido antes de editar.' using errcode='40001';
  end if;
  if ((p_incidents?'yellow2') and not (p_incidents?'yellow1')) or ((p_incidents?'yellow2') and (p_incidents?'red')) then
    raise exception 'Secuencia de tarjetas no válida' using errcode='23514';
  end if;
  for item in select key,value from jsonb_each(p_incidents) loop
    if item.key not in ('yellow1','yellow2','red','injury') or jsonb_typeof(item.value) not in ('string','null')
      or (item.value='null'::jsonb and not (current_incidents?item.key and current_incidents->item.key='null'::jsonb)) then
      raise exception 'Incidencia no válida' using errcode='22023';
    end if;
    perform public.match_incident_order_v1(p_incidents->>item.key,p_match_duration);
  end loop;
  first_order:=public.match_incident_order_v1(p_incidents->>'yellow1',p_match_duration);
  dismissal_order:=public.match_incident_order_v1(coalesce(p_incidents->>'yellow2',p_incidents->>'red'),p_match_duration);
  if first_order>dismissal_order then raise exception 'La primera amarilla debe ser anterior a la expulsión'; end if;
  if dismissal_order is not null and exists (
    select 1 from public.partido_eventos_gol g where g.partido_id=p_partido_id
      and (g.scorer_id::text=p_jugador_id::text or g.assistant_id::text=p_jugador_id::text)
      and case when g.minute::text ~ '^[0-9]{1,3}(\+[0-9]{1,2})?$'
        then split_part(g.minute::text,'+',1)::integer*100 + coalesce(nullif(split_part(g.minute::text,'+',2),''),'0')::integer > dismissal_order
        else false end
  ) then raise exception 'La expulsión contradice un gol o asistencia posterior; revisa ese evento'; end if;
  yellow_count_value := (p_incidents?'yellow1')::integer+(p_incidents?'yellow2')::integer;
  if current_incidents->>'red' is not null or current_incidents->>'yellow2' is not null then restore_player:=p_jugador_id; end if;
  update public.partido_estadisticas_jugador s set incident_minutes=p_incidents,
    yellow_count=yellow_count_value,yellow=yellow_count_value>0,
    red=case when current_incidents->'red' is distinct from p_incidents->'red'
      or current_incidents->'yellow2' is distinct from p_incidents->'yellow2'
      then (p_incidents?'red' or p_incidents?'yellow2') else stats_row.red end,
    injured=p_incidents?'injury'
    where s.partido_id=p_partido_id and s.jugador_id=p_jugador_id;
  if dismissal_order is not null or restore_player is not null then
    perform public.sync_match_dismissals_v1(p_partido_id,p_match_duration,restore_player);
  end if;
  return p_incidents;
end
$$;

-- Extend the existing CTS wrapper, leaving the substitution implementation intact.
create or replace function public.mutate_match_substitution_atomic(
  p_operation text,p_partido_id uuid,p_event_id uuid,p_event jsonb,p_match_duration integer default null
) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare scope_id uuid; result jsonb;
begin
  if public.has_authorized_staff_scope() is not true or public.can_write_match(p_partido_id) is not true then
    raise exception 'Partido sin permiso de escritura' using errcode='42501';
  end if;
  select p.club_team_season_id into scope_id from public.partidos p where p.id=p_partido_id;
  perform public.lock_availability_cts_2a4(scope_id);
  perform 1 from public.partidos p where p.id=p_partido_id and p.club_team_season_id=scope_id for update of p;
  if not found or public.can_write_match(p_partido_id) is not true then
    raise exception 'Partido sin permiso de escritura' using errcode='42501';
  end if;
  result:=public.mutate_match_substitution_atomic_internal_2a(p_operation,p_partido_id,p_event_id,p_event,p_match_duration);
  perform public.sync_match_dismissals_v1(p_partido_id,(result->>'duration')::integer);
  return jsonb_set(result,'{minutes}',coalesce((select jsonb_agg(jsonb_build_object(
    'jugador_id',s.jugador_id,'player_name',s.player_name,'minutes',s.minutes::integer,'replacement_name',s.replacement_name)
    order by s.player_name,s.jugador_id) from public.partido_estadisticas_jugador s where s.partido_id=p_partido_id and s.jugador_id is not null),'[]'::jsonb));
end
$$;

revoke all on function public.match_incidents_legacy_v1(integer,boolean,boolean),
  public.match_incident_order_v1(text,integer),public.sync_match_dismissals_v1(uuid,integer,uuid),
  public.guard_match_incident_projection_v1(),
  public.mutate_match_incident_atomic(uuid,uuid,jsonb,jsonb,integer) from public,anon,authenticated,service_role;
alter function public.mutate_match_incident_atomic(uuid,uuid,jsonb,jsonb,integer) owner to postgres;
alter function public.sync_match_dismissals_v1(uuid,integer,uuid) owner to postgres;
grant execute on function public.mutate_match_incident_atomic(uuid,uuid,jsonb,jsonb,integer) to authenticated;
commit;
