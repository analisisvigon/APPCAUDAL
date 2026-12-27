-- Manual migration. No historical data updates at installation.
begin;
do $patch$
declare p record; source text; definition text; anchor text := '  select count(*)' || chr(10) || '  into called_count';
 correction text := $sql$
  -- Explicitly reconcile displaced players by stable identity. Preserve every other field.
  update public.partido_estadisticas_jugador stats
  set role='Fuera'
  from jsonb_to_recordset(p_squad) as desired(jugador_id uuid,player_name text,role text)
  where stats.partido_id=p_partido_id and stats.jugador_id=desired.jugador_id
    and desired.role='Fuera' and lower(coalesce(stats.role,'')) in ('titular','suplente');

$sql$;
begin
 select * into strict p from pg_proc where oid='public.save_match_squad_lineup_atomic(uuid,text,jsonb,jsonb)'::regprocedure;
 if p.prosecdef or strpos(p.prosrc,'Explicitly reconcile displaced players')>0 or strpos(p.prosrc,anchor)=0 or strpos(p.prosrc,'where item.role in (''Titular'', ''Suplente'')')=0 then raise exception 'Unexpected squad RPC contract'; end if;
 source:=replace(p.prosrc,anchor,correction||anchor);
 definition:=replace(pg_get_functiondef(p.oid),p.prosrc,source);
 execute definition;
end $patch$;
do $patch$
declare p record; source text; definition text; signature text; match_alias text; entry_expression text;
begin
 foreach signature in array array['public.get_my_player_analysis_overview(text,text)','public.get_my_player_analysis_summary()'] loop
  select * into strict p from pg_proc where oid=signature::regprocedure;
  if not p.prosecdef or strpos(p.prosrc,'as has_participation_event')>0 or strpos(p.prosrc,'canonical_participation')=0 or strpos(p.prosrc,'public.is_player_match_publishable(')=0 then raise exception 'Canonical player RPC prerequisite missing: %',signature; end if;
  source:=p.prosrc;
  match_alias:=case when signature like '%overview%' then 'scoped' else 'published' end;
  entry_expression:=format('(exists (select 1 from public.partido_eventos_sustitucion e where e.partido_id=%1$s.id and (e.incoming_jugador_id=own_jugador_id or e.outgoing_jugador_id=own_jugador_id)) or exists (select 1 from public.partido_eventos_gol g where g.partido_id=%1$s.id and g.type=''Gol a favor'' and not coalesce(g.is_own_goal,false) and (g.scorer_id=own_jugador_id or g.assistant_id=own_jugador_id)))',match_alias);
  -- Publication by date alone does not establish that a match was played.
  source:=replace(source,') canonical_participation',') canonical_participation where exists (select 1 from public.partidos m where m.id='||match_alias||'.id and (lower(btrim(coalesce(m.status,''''))) in (''finalizado'',''jugado'',''played'',''finished'',''cerrado'',''closed'',''revisado'',''reviewed'') or (coalesce(m.home_score::text,'''')~''^[0-9]+$'' and coalesce(m.away_score::text,'''')~''^[0-9]+$'') or (coalesce(m.goals_for::text,'''')~''^[0-9]+$'' and coalesce(m.goals_against::text,'''')~''^[0-9]+$'') or exists(select 1 from public.partido_eventos_gol g where g.partido_id=m.id and g.type in (''Gol a favor'',''Gol en contra''))))');
  if signature like '%overview%' then
   source:=replace(source,'stats.partido_id,','scoped.id as partido_id, '||entry_expression||' as has_participation_event,');
   source:=replace(source,'where own_row.played_minutes > 0','where (own_row.played_minutes > 0 or own_row.has_participation_event)');
  else
   source:=replace(source,'published.id as partido_id,','published.id as partido_id, '||entry_expression||' as has_participation_event,');
   source:=replace(source,'where own_row.is_starter or own_row.is_called' || chr(10) || '      )::bigint as matches','where own_row.is_starter or own_row.played_minutes > 0 or own_row.has_participation_event' || chr(10) || '      )::bigint as matches');
   source:=replace(source,'and own_row.played_minutes > 0::numeric','and (own_row.played_minutes > 0::numeric or own_row.has_participation_event)');
  end if;
  if strpos(source,'as has_participation_event')=0 or source=p.prosrc then raise exception 'Unknown participation RPC shape: %',signature; end if;
  definition:=replace(pg_get_functiondef(p.oid),p.prosrc,source); execute definition;
 end loop;
end $patch$;
commit;
