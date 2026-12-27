-- NEXO CLUB: incidencias cronologicas. Migracion local; ejecutar preflight primero.
begin;
set local lock_timeout = '5s';

-- Preserve the installed public RPC's OID, ACL and exact body for rollback.
do $preflight$
declare r record; rpc record; ddl text;
begin
  if current_user <> 'postgres' or auth.uid() is not null
    or to_regprocedure('public.can_write_match(uuid)') is null
    or to_regprocedure('public.has_authorized_staff_scope()') is null
    or to_regprocedure('public.lock_availability_cts_2a4(uuid)') is null then
    raise exception 'Se requiere postgres sin JWT y el contrato CTS de seguridad 2A';
  end if;
  select p.* into rpc from pg_proc p where p.oid=to_regprocedure('public.mutate_match_substitution_atomic(text,uuid,uuid,jsonb,integer)');
  if not found or rpc.proowner<>'postgres'::regrole or not rpc.prosecdef
    or rpc.prorettype<>'jsonb'::regtype or rpc.provolatile<>'v' or rpc.pronargdefaults<>1
    or rpc.proargnames is distinct from array['p_operation','p_partido_id','p_event_id','p_event','p_match_duration']::text[]
    or rpc.proconfig is distinct from array['search_path=pg_catalog']::text[]
    or not has_function_privilege('authenticated',rpc.oid,'EXECUTE')
    or has_function_privilege('anon',rpc.oid,'EXECUTE')
    or position('can_write_match' in rpc.prosrc)=0 then
    raise exception 'RPC de sustituciones instalada incompatible; revisar inventario antes de continuar';
  end if;
  if to_regprocedure('public.mutate_match_substitution_incidents_base_v1(text,uuid,uuid,jsonb,integer)') is not null
    or to_regprocedure('public.mutate_match_incident_atomic(uuid,uuid,jsonb,jsonb,integer)') is not null then
    raise exception 'Ya existe parte de la migracion de incidencias';
  end if;
  for r in select * from (values
    ('partido_estadisticas_jugador','id','uuid'),('partido_estadisticas_jugador','jugador_id','uuid'),('partido_estadisticas_jugador','partido_id','uuid'),
    ('partido_estadisticas_jugador','player_name','text'),('partido_estadisticas_jugador','role','text'),('partido_estadisticas_jugador','yellow','boolean'),
    ('partido_estadisticas_jugador','yellow_count','integer'),('partido_estadisticas_jugador','red','boolean'),('partido_estadisticas_jugador','injured','boolean'),
    ('partido_estadisticas_jugador','minutes','text'),('partido_estadisticas_jugador','replacement_name','text'),
    ('partido_convocados','jugador_id','uuid'),('partido_convocados','partido_id','uuid'),
    ('partido_alineacion_slots','partido_id','uuid'),('partido_alineacion_slots','jugador_id','uuid'),('partido_alineacion_slots','scope','text'),('partido_alineacion_slots','player_name','text'),
    ('partido_eventos_gol','scorer_id','uuid'),('partido_eventos_gol','assistant_id','uuid'),('partido_eventos_gol','partido_id','uuid'),
    ('partido_eventos_sustitucion','partido_id','uuid'),('partido_eventos_sustitucion','minute','integer'),('partido_eventos_sustitucion','event_order','integer'),
    ('partido_eventos_sustitucion','outgoing_jugador_id','uuid'),('partido_eventos_sustitucion','incoming_jugador_id','uuid'),
    ('partidos','id','uuid'),('partidos','date','date'),('partidos','time','text'),('partidos','status','text'),('partidos','club_team_season_id','uuid')
  ) as cols(tbl,col,datatype) loop
    if not exists(select 1 from information_schema.columns where table_schema='public' and table_name=r.tbl and column_name=r.col and data_type=r.datatype) then
      raise exception 'Contrato incompatible: %.% (%)',r.tbl,r.col,r.datatype;
    end if;
  end loop;
  if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='partido_eventos_gol' and column_name='minute' and data_type in ('text','integer','smallint','bigint','character varying')) then
    raise exception 'Tipo de minuto de gol incompatible';
  end if;
  if exists(select 1 from information_schema.columns where table_schema='public' and ((table_name='partido_estadisticas_jugador' and column_name in ('incident_minutes','incident_minutes_before_dismissal')) or (table_name='partidos' and column_name='incident_projection_duration'))) then
    raise exception 'Columnas de incidencias ya existentes';
  end if;
  ddl:=pg_get_functiondef(rpc.oid);
  if position('FUNCTION public.mutate_match_substitution_atomic(' in ddl)=0 then raise exception 'DDL RPC inesperado'; end if;
  execute replace(ddl,'FUNCTION public.mutate_match_substitution_atomic(','FUNCTION public.mutate_match_substitution_incidents_base_v1(');
end
$preflight$;
revoke all on function public.mutate_match_substitution_incidents_base_v1(text,uuid,uuid,jsonb,integer) from public,anon,authenticated,service_role;
alter function public.mutate_match_substitution_incidents_base_v1(text,uuid,uuid,jsonb,integer) owner to postgres;

lock table public.partidos, public.partido_estadisticas_jugador, public.partido_eventos_gol in access exclusive mode;
alter table public.partido_estadisticas_jugador add column incident_minutes jsonb;
alter table public.partido_estadisticas_jugador add column incident_minutes_before_dismissal jsonb;
alter table public.partido_estadisticas_jugador add constraint match_incident_minutes_object check(incident_minutes is null or jsonb_typeof(incident_minutes)='object');
alter table public.partido_estadisticas_jugador add constraint match_incident_baseline_value check(incident_minutes_before_dismissal is null or jsonb_typeof(incident_minutes_before_dismissal) in ('string','null'));
alter table public.partidos add column incident_projection_duration integer check(incident_projection_duration between 1 and 180);

-- Ordinary rating upserts and unchanged legacy totals are accepted. A stale
-- direct write cannot erase the official chronology or its minute projection.
create function public.guard_match_incident_projection_v1()
returns trigger language plpgsql set search_path=pg_catalog as $$
begin
  if current_user <> 'postgres' then
    if tg_op='INSERT' then
      if new.incident_minutes is not null or new.incident_minutes_before_dismissal is not null then
        raise exception 'Registrar incidencias mediante la RPC autorizada' using errcode='42501';
      end if;
    elsif new.incident_minutes is distinct from old.incident_minutes or new.incident_minutes_before_dismissal is distinct from old.incident_minutes_before_dismissal
      or (old.incident_minutes is not null and (
        coalesce(new.yellow,false) is distinct from coalesce(old.yellow,false)
        or coalesce(new.yellow_count,0) is distinct from coalesce(old.yellow_count,0)
        or coalesce(new.red,false) is distinct from coalesce(old.red,false)
        or coalesce(new.injured,false) is distinct from coalesce(old.injured,false)
        or (old.incident_minutes_before_dismissal is not null and new.minutes is distinct from old.minutes))) then
      raise exception 'Las incidencias cambiaron. Recarga el partido.' using errcode='PT409';
    end if;
  end if;
  return new;
end
$$;
create trigger guard_match_incident_projection_v1 before insert or update on public.partido_estadisticas_jugador for each row execute function public.guard_match_incident_projection_v1();
create function public.guard_match_incident_duration_v1() returns trigger language plpgsql set search_path=pg_catalog as $$
begin
  if current_user <> 'postgres' and ((tg_op='INSERT' and new.incident_projection_duration is not null)
    or (tg_op='UPDATE' and new.incident_projection_duration is distinct from old.incident_projection_duration)) then
    raise exception 'Duracion de proyeccion protegida' using errcode='42501';
  end if;
  return new;
end
$$;
create trigger guard_match_incident_duration_v1 before insert or update on public.partidos for each row execute function public.guard_match_incident_duration_v1();

-- Goal RPCs already lock the match. The same lock protects direct goal
-- writes from racing a dismissal and disallows later incompatible goals.
create function public.guard_goal_after_match_dismissal_v1()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
declare goal_order integer; duration integer;
begin
  if new.partido_id is null or (new.scorer_id is null and new.assistant_id is null) then return new; end if;
  if tg_op='UPDATE' and new.partido_id is not distinct from old.partido_id
    and new.minute is not distinct from old.minute and new.scorer_id is not distinct from old.scorer_id
    and new.assistant_id is not distinct from old.assistant_id then return new; end if;
  if auth.uid() is not null and public.can_write_match(new.partido_id) is not true then
    raise exception 'Partido sin permiso de escritura' using errcode='42501';
  end if;
  perform 1 from public.partidos p where p.id=new.partido_id for update;
  if not found or not exists(select 1 from public.partido_estadisticas_jugador s where s.partido_id=new.partido_id
    and s.jugador_id in (new.scorer_id,new.assistant_id)
    and (s.incident_minutes->>'yellow2' is not null or s.incident_minutes->>'red' is not null)) then return new; end if;
  if coalesce(btrim(new.minute::text),'') !~ '^[0-9]{1,3}(\+[0-9]{1,2})?$' then return new; end if;
  goal_order:=split_part(btrim(new.minute::text),'+',1)::integer*100+coalesce(nullif(split_part(btrim(new.minute::text),'+',2),''),'0')::integer;
  duration:=public.match_incident_duration_v1(new.partido_id);
  if exists(select 1 from public.partido_estadisticas_jugador s where s.partido_id=new.partido_id
    and s.jugador_id in (new.scorer_id,new.assistant_id)
    and (s.incident_minutes->>'yellow2' is not null or s.incident_minutes->>'red' is not null)
    and public.match_incident_order_v1(coalesce(s.incident_minutes->>'yellow2',s.incident_minutes->>'red'),duration)<goal_order) then
    raise exception 'Gol o asistencia posterior a una expulsion registrada' using errcode='23514';
  end if;
  return new;
end
$$;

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
  if p_value !~ '^[0-9]{1,3}(\+[0-9]{1,2})?$' then raise exception 'Minuto de incidencia no valido' using errcode='22023'; end if;
  base:=split_part(p_value,'+',1)::integer;
  added:=coalesce(nullif(split_part(p_value,'+',2),''),'0')::integer;
  if base<1 or base>p_duration or (position('+' in p_value)>0 and (added=0 or not (base=any(case
    when p_duration>105 then array[45,90,105,p_duration] when p_duration>90 then array[45,90,p_duration] else array[(p_duration+1)/2,p_duration] end)))) then
    raise exception 'Minuto fuera de los periodos del partido' using errcode='22023';
  end if;
  return base*100+added;
end
$$;

-- The staging schema has no official match duration column. Use the same
-- server evidence as Core 31 (90 and recorded minutes), with explicit stored
-- duration if present. Freeze that baseline on first timed incident so an
-- expulsion cannot reduce the match duration used when undoing it.
create function public.match_incident_duration_v1(p_match uuid) returns integer language plpgsql stable security definer set search_path=pg_catalog as $$
declare data jsonb; explicit integer; observed integer; pinned integer;
begin
  select to_jsonb(p),p.incident_projection_duration into strict data,pinned from public.partidos p where p.id=p_match;
  select max(case when value~'^[0-9]{1,3}$' then nullif(value::integer,0) end) into explicit
    from unnest(array[data->>'duration',data->>'match_duration',data->>'official_duration',data->>'minutes']) as t(value);
  if pinned is not null then
    if explicit is not null and explicit<>pinned then
      raise exception 'La duracion oficial difiere de la proyeccion registrada; revisar el partido' using errcode='PT409';
    end if;
    return pinned;
  end if;
  select max(case when btrim(s.minutes)~'^[0-9]{1,3}$' then s.minutes::integer end) into observed from public.partido_estadisticas_jugador s where s.partido_id=p_match;
  return coalesce(explicit,greatest(90,coalesce(observed,0)));
end
$$;
create trigger guard_goal_after_match_dismissal_v1 before insert or update on public.partido_eventos_gol
for each row execute function public.guard_goal_after_match_dismissal_v1();

-- Determine this player's actual field interval using canonical identities and
-- events. Legacy simple changes are read only; never materialize them here.
create function public.match_incident_participation_v1(p_match uuid,p_player uuid,p_duration integer)
returns table(entered integer,exited integer) language plpgsql stable security definer set search_path=pg_catalog as $$
declare s record; legacy record; names integer; incoming uuid; legacy_minute integer; initial_ids uuid[]; resolved uuid;
begin
  initial_ids:=array[]::uuid[];
  for s in select l.jugador_id,l.player_name from public.partido_alineacion_slots l where l.partido_id=p_match and l.scope='stats' loop
    resolved:=s.jugador_id;
    if resolved is null then
      select count(distinct t.jugador_id),min(t.jugador_id::text)::uuid into names,resolved from public.partido_estadisticas_jugador t
      where t.partido_id=p_match and t.jugador_id is not null and lower(regexp_replace(btrim(t.player_name),'[[:space:]]+',' ','g'))=lower(regexp_replace(btrim(s.player_name),'[[:space:]]+',' ','g'));
      if names<>1 then raise exception 'Identidad del XI no resuelta' using errcode='23514'; end if;
    end if;
    if resolved=any(initial_ids) then raise exception 'XI con jugadores duplicados' using errcode='23514'; end if;
    initial_ids:=array_append(initial_ids,resolved);
  end loop;
  entered:=case when p_player=any(initial_ids) then 0 else null end;
  exited:=null;
  if exists(select 1 from public.partido_eventos_sustitucion e where e.partido_id=p_match) then
    if (select count(*) from public.partido_eventos_sustitucion e where e.partido_id=p_match and e.incoming_jugador_id=p_player)>1
      or (select count(*) from public.partido_eventos_sustitucion e where e.partido_id=p_match and e.outgoing_jugador_id=p_player)>1 then
      raise exception 'Secuencia de cambios ambigua' using errcode='23514';
    end if;
    select min(e.minute) into legacy_minute from public.partido_eventos_sustitucion e where e.partido_id=p_match and e.incoming_jugador_id=p_player;
    if legacy_minute is not null then
      if entered is not null then raise exception 'Entrada incompatible con el XI' using errcode='23514'; end if;
      entered:=legacy_minute;
    end if;
    select min(e.minute) into exited from public.partido_eventos_sustitucion e where e.partido_id=p_match and e.outgoing_jugador_id=p_player;
  else
    for legacy in select t.* from public.partido_estadisticas_jugador t where t.partido_id=p_match and nullif(btrim(t.replacement_name),'') is not null loop
      if legacy.jugador_id is null or not (legacy.jugador_id=any(initial_ids)) or coalesce(btrim(legacy.minutes),'') !~ '^[0-9]{1,3}$' then
        raise exception 'Cambio historico ambiguo; revisar antes de registrar una expulsion' using errcode='23514';
      end if;
      legacy_minute:=legacy.minutes::integer;
      if legacy_minute>p_duration then raise exception 'Cambio historico fuera de duracion' using errcode='23514'; end if;
      select count(distinct t.jugador_id),min(t.jugador_id::text)::uuid into names,incoming from public.partido_estadisticas_jugador t
      where t.partido_id=p_match and t.jugador_id is not null and lower(regexp_replace(btrim(t.player_name),'[[:space:]]+',' ','g'))=lower(regexp_replace(btrim(legacy.replacement_name),'[[:space:]]+',' ','g'));
      if names<>1 or incoming=any(initial_ids) then raise exception 'Entrada historica ambigua' using errcode='23514'; end if;
      if legacy.jugador_id=p_player then exited:=legacy_minute; end if;
      if incoming=p_player then
        if entered is not null then raise exception 'Entrada historica duplicada' using errcode='23514'; end if;
        entered:=legacy_minute;
      end if;
    end loop;
  end if;
  if entered is not null and (cardinality(initial_ids)<>11 or entered<0 or entered>p_duration or (exited is not null and (exited<entered or exited>p_duration)))
    or entered is null and exited is not null then raise exception 'Intervalo de participacion no verificable' using errcode='23514'; end if;
  return next;
end
$$;

-- Only this player's minutes are touched. Preserve original text, including
-- blank/NULL, until a real substitution operation supplies a new baseline.
create function public.sync_match_dismissal_v1(p_match uuid,p_player uuid,p_duration integer,p_rebased boolean default false)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare s public.partido_estadisticas_jugador%rowtype; point integer; dismissed integer; participation record; baseline jsonb; target integer;
begin
  select * into strict s from public.partido_estadisticas_jugador t where t.partido_id=p_match and t.jugador_id=p_player for update;
  point:=public.match_incident_order_v1(coalesce(s.incident_minutes->>'yellow2',s.incident_minutes->>'red'),p_duration);
  dismissed:=point/100;
  baseline:=s.incident_minutes_before_dismissal;
  if p_rebased then baseline:=null; end if;
  if dismissed is not null then
    select * into participation from public.match_incident_participation_v1(p_match,p_player,p_duration);
    if participation.entered>dismissed or participation.exited>dismissed then
      raise exception 'La expulsion contradice una sustitucion posterior' using errcode='23514';
    end if;
    if exists(select 1 from public.partido_eventos_gol g where g.partido_id=p_match and (g.scorer_id=p_player or g.assistant_id=p_player)
      and case when btrim(g.minute::text)~'^[0-9]{1,3}(\+[0-9]{1,2})?$' then split_part(btrim(g.minute::text),'+',1)::integer*100+coalesce(nullif(split_part(btrim(g.minute::text),'+',2),''),'0')::integer>point else false end) then
      raise exception 'La expulsion contradice un gol o asistencia posterior' using errcode='23514';
    end if;
    if participation.entered is null and (s.role='Titular' or case when btrim(s.minutes)~'^[0-9]{1,3}$' then s.minutes::integer>0 else false end) then
      raise exception 'No se puede identificar la entrada al campo de este jugador' using errcode='23514';
    end if;
    -- All substitutions at the same nominal minute precede dismissals (the
    -- existing substitution model has no added-time field).
    if participation.entered is not null and participation.exited is null then
      baseline:=coalesce(baseline,to_jsonb(s.minutes),'null'::jsonb);
      target:=dismissed-participation.entered;
      if baseline#>>'{}' ~ '^[0-9]{1,3}$' and (baseline#>>'{}')::integer<target then
        raise exception 'Los minutos previos contradicen la expulsion; revisar la participacion' using errcode='23514';
      end if;
      update public.partido_estadisticas_jugador set minutes=target::text,incident_minutes_before_dismissal=baseline where id=s.id;
      return;
    end if;
  end if;
  if baseline is not null then
    update public.partido_estadisticas_jugador set minutes=baseline#>>'{}',incident_minutes_before_dismissal=null where id=s.id;
  elsif s.incident_minutes_before_dismissal is not null then
    update public.partido_estadisticas_jugador set incident_minutes_before_dismissal=null where id=s.id;
  end if;
end
$$;

create function public.mutate_match_incident_atomic(p_partido_id uuid,p_jugador_id uuid,p_expected jsonb,p_incidents jsonb,p_match_duration integer)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare scope_id uuid; m public.partidos%rowtype; s public.partido_estadisticas_jugador%rowtype; current_incidents jsonb; item record; first_order integer; dismissal_order integer; duration integer; yellow_value integer;
begin
  if public.has_authorized_staff_scope() is not true or public.can_write_match(p_partido_id) is not true then raise exception 'Partido sin permiso de escritura' using errcode='42501'; end if;
  select p.club_team_season_id into scope_id from public.partidos p where p.id=p_partido_id;
  perform public.lock_availability_cts_2a4(scope_id);
  select * into m from public.partidos p where p.id=p_partido_id and p.club_team_season_id=scope_id for update;
  if not found or public.can_write_match(p_partido_id) is not true then raise exception 'Partido sin permiso de escritura' using errcode='42501'; end if;
  if m.date is null or m.date>current_date or (m.date=current_date and case when btrim(m.time)~'^([01]?[0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$' then m.time::time>localtime else false end)
    or exists(select 1 from unnest(array[m.status,to_jsonb(m)->>'special_status',to_jsonb(m)->>'exception_status']) t(value)
      where lower(btrim(value)) in ('aplazado','suspendido','cancelado','postponed','suspended','cancelled','canceled')) then
    raise exception 'Este partido no admite incidencias por fecha o estado' using errcode='23514';
  end if;
  if jsonb_typeof(p_incidents) is distinct from 'object' or jsonb_typeof(p_expected) is distinct from 'object' then raise exception 'Incidencias no validas' using errcode='22023'; end if;
  duration:=public.match_incident_duration_v1(p_partido_id);
  if duration not between 1 and 180 or p_match_duration is distinct from duration then raise exception 'La duracion ha cambiado. Recarga el partido.' using errcode='PT409'; end if;
  select * into strict s from public.partido_estadisticas_jugador t where t.partido_id=p_partido_id and t.jugador_id=p_jugador_id for update;
  if not exists(select 1 from public.partido_convocados c where c.partido_id=p_partido_id and c.jugador_id=p_jugador_id)
    and not exists(select 1 from public.partido_alineacion_slots l where l.partido_id=p_partido_id and l.scope='stats' and l.jugador_id=p_jugador_id) then
    raise exception 'El jugador no pertenece a la convocatoria identificada' using errcode='23514';
  end if;
  if coalesce(s.yellow_count,0)>2 or (s.incident_minutes is null and coalesce(s.yellow_count,0)>=2 and s.red) then raise exception 'Registro historico ambiguo; revisar antes de editar' using errcode='23514'; end if;
  current_incidents:=coalesce(s.incident_minutes,public.match_incidents_legacy_v1(coalesce(s.yellow_count,case when s.yellow then 1 else 0 end),s.red,s.injured));
  if current_incidents is distinct from p_expected then raise exception 'Las incidencias cambiaron. Recarga el partido.' using errcode='PT409'; end if;
  if p_incidents=current_incidents then return current_incidents; end if;
  if ((p_incidents?'yellow2') and not (p_incidents?'yellow1')) or ((p_incidents?'yellow2') and (p_incidents?'red')) then raise exception 'Secuencia de tarjetas no valida' using errcode='23514'; end if;
  for item in select key,value from jsonb_each(p_incidents) loop
    if item.key not in ('yellow1','yellow2','red','injury') or jsonb_typeof(item.value) not in ('string','null') or
      (item.value='null'::jsonb and not (current_incidents?item.key and current_incidents->item.key='null'::jsonb)) then raise exception 'Incidencia no valida' using errcode='22023'; end if;
    perform public.match_incident_order_v1(p_incidents->>item.key,duration);
  end loop;
  first_order:=public.match_incident_order_v1(p_incidents->>'yellow1',duration);
  dismissal_order:=public.match_incident_order_v1(coalesce(p_incidents->>'yellow2',p_incidents->>'red'),duration);
  if first_order>dismissal_order then raise exception 'La primera amarilla debe ser anterior a la expulsion' using errcode='23514'; end if;
  yellow_value:=(p_incidents?'yellow1')::integer+(p_incidents?'yellow2')::integer;
  update public.partido_estadisticas_jugador set incident_minutes=p_incidents,
    yellow_count=case when current_incidents->'yellow1' is distinct from p_incidents->'yellow1' or current_incidents->'yellow2' is distinct from p_incidents->'yellow2' then yellow_value else s.yellow_count end,
    yellow=case when current_incidents->'yellow1' is distinct from p_incidents->'yellow1' or current_incidents->'yellow2' is distinct from p_incidents->'yellow2' then yellow_value>0 else s.yellow end,
    red=case when current_incidents->'red' is distinct from p_incidents->'red' or current_incidents->'yellow2' is distinct from p_incidents->'yellow2' then (p_incidents?'red' or p_incidents?'yellow2') else s.red end,
    injured=case when current_incidents->'injury' is distinct from p_incidents->'injury' then p_incidents?'injury' else s.injured end
    where id=s.id;
  if dismissal_order is not null or s.incident_minutes_before_dismissal is not null then perform public.sync_match_dismissal_v1(p_partido_id,p_jugador_id,duration); end if;
  if exists(select 1 from public.partido_estadisticas_jugador t cross join lateral jsonb_each(coalesce(t.incident_minutes,'{}'::jsonb)) entry where t.partido_id=p_partido_id and jsonb_typeof(entry.value)='string') then
    update public.partidos set incident_projection_duration=duration where id=p_partido_id and incident_projection_duration is distinct from duration;
  else
    update public.partidos set incident_projection_duration=null where id=p_partido_id and incident_projection_duration is not null;
  end if;
  return p_incidents;
end
$$;

-- Public OID, arguments, defaults, grants and security definer are retained.
-- The captured implementation runs unmodified, including its CTS checks.
create or replace function public.mutate_match_substitution_atomic(p_operation text,p_partido_id uuid,p_event_id uuid,p_event jsonb,p_match_duration integer default null)
returns jsonb language plpgsql volatile security definer set search_path=pg_catalog as $$
declare scope_id uuid; duration integer; pinned integer; result jsonb; r record; projected jsonb;
begin
  if public.has_authorized_staff_scope() is not true or public.can_write_match(p_partido_id) is not true then raise exception 'Partido sin permiso de escritura' using errcode='42501'; end if;
  select p.club_team_season_id into scope_id from public.partidos p where p.id=p_partido_id;
  perform public.lock_availability_cts_2a4(scope_id);
  select p.incident_projection_duration into pinned from public.partidos p where p.id=p_partido_id and p.club_team_season_id=scope_id for update;
  if not found or public.can_write_match(p_partido_id) is not true then raise exception 'Partido sin permiso de escritura' using errcode='42501'; end if;
  if pinned is null then
    -- Preserve the Core 31 default (including versions whose fallback calls
    -- the SQL special form GREATEST with an invalid schema qualification).
    if p_match_duration is null then
      select greatest(90,coalesce(max(case when btrim(s.minutes)~'^[0-9]{1,3}$' then s.minutes::integer end),90))
        into p_match_duration from public.partido_estadisticas_jugador s where s.partido_id=p_partido_id;
    end if;
    return public.mutate_match_substitution_incidents_base_v1(p_operation,p_partido_id,p_event_id,p_event,p_match_duration);
  end if;
  duration:=public.match_incident_duration_v1(p_partido_id);
  if p_match_duration is not null and p_match_duration<>duration then raise exception 'La duracion ha cambiado. Recarga el partido.' using errcode='PT409'; end if;
  result:=public.mutate_match_substitution_incidents_base_v1(p_operation,p_partido_id,p_event_id,p_event,duration);
  for r in select s.jugador_id from public.partido_estadisticas_jugador s where s.partido_id=p_partido_id and s.jugador_id is not null
    and (s.incident_minutes->>'yellow2' is not null or s.incident_minutes->>'red' is not null or s.incident_minutes_before_dismissal is not null) loop
    perform public.sync_match_dismissal_v1(p_partido_id,r.jugador_id,duration,true);
  end loop;
  -- Keep the exact existing result structure, updating only projected minutes.
  select coalesce(jsonb_agg(case when s.id is null then item.value else jsonb_set(item.value,'{minutes}',to_jsonb(s.minutes::integer)) end order by item.ordinality),'[]'::jsonb)
    into projected from jsonb_array_elements(result->'minutes') with ordinality item(value,ordinality)
    left join public.partido_estadisticas_jugador s on s.partido_id=p_partido_id and s.jugador_id::text=item.value->>'jugador_id';
  return jsonb_set(result,'{minutes}',projected);
end
$$;

revoke all on function public.guard_match_incident_projection_v1(),public.guard_match_incident_duration_v1(),public.guard_goal_after_match_dismissal_v1(),
 public.match_incidents_legacy_v1(integer,boolean,boolean),public.match_incident_order_v1(text,integer),
 public.match_incident_duration_v1(uuid),public.match_incident_participation_v1(uuid,uuid,integer),public.sync_match_dismissal_v1(uuid,uuid,integer,boolean),
 public.mutate_match_incident_atomic(uuid,uuid,jsonb,jsonb,integer) from public,anon,authenticated,service_role;
grant execute on function public.mutate_match_incident_atomic(uuid,uuid,jsonb,jsonb,integer) to authenticated;
commit;
