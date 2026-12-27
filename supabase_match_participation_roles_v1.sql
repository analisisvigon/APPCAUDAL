-- Manual. Patches the installed legacy PLAYER RPCs in place. No data backfill.
begin;
set local lock_timeout='5s';
select pg_advisory_xact_lock(hashtextextended('nexo:match_participation_roles_v1',0));
do $preflight$
declare r record;
begin
  if current_user <> 'postgres' or auth.uid() is not null then raise exception 'Install as postgres without application JWT'; end if;
  for r in select * from (values
    ('partidos','id','uuid'),('partidos','club_team_season_id','uuid'),('partidos','status','text'),
    ('legacy_jugador_cts_links_v1','jugador_id','uuid'),('legacy_jugador_cts_links_v1','club_team_season_player_id','uuid'),
    ('club_team_season_players','id','uuid'),('club_team_season_players','club_team_season_id','uuid'),('club_team_season_players','player_id','uuid'),('club_team_season_players','voided_at','timestamp with time zone'),
    ('jugadores','id','uuid'),('jugadores','global_player_id','uuid'),('jugadores','membership_id','uuid'),
    ('player_team_memberships','id','uuid'),('player_team_memberships','player_id','uuid'),('player_team_memberships','team_id','uuid'),
    ('club_team_seasons','id','uuid'),('club_team_seasons','team_id','uuid'),
    ('partidos','home_score','text'),('partidos','away_score','text'),('partidos','goals_for','text'),('partidos','goals_against','text'),
    ('partido_estadisticas_jugador','partido_id','uuid'),('partido_estadisticas_jugador','jugador_id','uuid'),('partido_estadisticas_jugador','player_name','text'),
    ('partido_estadisticas_jugador','role','text'),('partido_estadisticas_jugador','minutes','text'),('partido_estadisticas_jugador','replacement_name','text'),
    ('partido_estadisticas_jugador','yellow','boolean'),('partido_estadisticas_jugador','yellow_count','integer'),('partido_estadisticas_jugador','red','boolean'),
    ('partido_convocados','partido_id','uuid'),('partido_convocados','jugador_id','uuid'),('partido_convocados','player_name','text'),
    ('partido_alineacion_slots','partido_id','uuid'),('partido_alineacion_slots','jugador_id','uuid'),('partido_alineacion_slots','scope','text'),('partido_alineacion_slots','player_name','text'),
    ('partido_eventos_sustitucion','partido_id','uuid'),('partido_eventos_sustitucion','incoming_jugador_id','uuid'),('partido_eventos_sustitucion','outgoing_jugador_id','uuid'),
    ('partido_snapshots_tacticos','id','uuid'),('partido_snapshots_tacticos','partido_id','uuid'),('partido_snapshot_tactico_slots','snapshot_id','uuid'),('partido_snapshot_tactico_slots','jugador_id','uuid'),('partido_snapshot_tactico_slots','player_name_snapshot','text'),
    ('partido_eventos_gol','scorer','text'),('partido_eventos_gol','assistant','text'),('partido_eventos_gol','partido_id','uuid'),('partido_eventos_gol','scorer_id','uuid'),('partido_eventos_gol','assistant_id','uuid'),('partido_eventos_gol','type','text'),('partido_eventos_gol','is_own_goal','boolean')
  ) c(tbl,col,typ) loop
    if not exists(select 1 from information_schema.columns where table_schema='public' and table_name=r.tbl and column_name=r.col and data_type=r.typ) then
      raise exception 'Unexpected or missing column %.% (%)',r.tbl,r.col,r.typ;
    end if;
  end loop;
  if to_regprocedure('public.can_write_match(uuid)') is null or to_regprocedure('public.has_authorized_staff_scope()') is null then raise exception 'Missing CTS permission contract'; end if;
end $preflight$;

create table public.match_participation_roles_v1_rpc_backup (
  signature text primary key, original_definition text not null, installed_digest text not null,
  owner_oid oid not null, acl aclitem[], security_definer boolean not null, settings text[], volatility "char" not null
);
alter table public.match_participation_roles_v1_rpc_backup enable row level security;
revoke all on public.match_participation_roles_v1_rpc_backup from public,anon,authenticated,service_role;

do $patch$
declare
  p pg_proc%rowtype; original text; source text; definition text; signature text;
  a integer; b integer; body text; before_body text; after_body text;
  starter constant text := $sql$exists(select 1 from public.partido_alineacion_slots l where l.partido_id=stats.partido_id and l.scope='stats' and l.jugador_id=stats.jugador_id)$sql$;
  called constant text := $sql$exists(select 1 from public.partido_convocados c where c.partido_id=stats.partido_id and c.jugador_id=stats.jugador_id)$sql$;
  real_event constant text := $sql$(exists(select 1 from public.partido_eventos_sustitucion e where e.partido_id=stats.partido_id and (e.incoming_jugador_id=stats.jugador_id or e.outgoing_jugador_id=stats.jugador_id)) or exists(select 1 from public.partido_eventos_gol g where g.partido_id=stats.partido_id and g.type='Gol a favor' and not coalesce(g.is_own_goal,false) and (g.scorer_id=stats.jugador_id or g.assistant_id=stats.jugador_id)))$sql$;
  positive constant text := $sql$(case when btrim(stats.minutes::text)~'^[0-9]+([.][0-9]+)?$' then stats.minutes::numeric>0 else false end)$sql$;
  played_match constant text := $sql$exists(select 1 from public.partidos m where m.id=stats.partido_id and (lower(btrim(coalesce(m.status,''))) in ('finalizado','jugado','played','finished','cerrado','closed','revisado','reviewed') or (coalesce(m.home_score::text,'')~'^[0-9]+$' and coalesce(m.away_score::text,'')~'^[0-9]+$') or (coalesce(m.goals_for::text,'')~'^[0-9]+$' and coalesce(m.goals_against::text,'')~'^[0-9]+$') or exists(select 1 from public.partido_eventos_gol g where g.partido_id=m.id and g.type in ('Gol a favor','Gol en contra'))))$sql$;
  own_cts constant text := $sql$exists(select 1 from public.partidos m join public.legacy_jugador_cts_links_v1 binding on binding.jugador_id=stats.jugador_id join public.club_team_season_players roster on roster.id=binding.club_team_season_player_id and roster.club_team_season_id=m.club_team_season_id and roster.voided_at is null join public.jugadores ficha on ficha.id=binding.jugador_id and ficha.global_player_id=roster.player_id join public.player_team_memberships stage on stage.id=ficha.membership_id and stage.player_id=ficha.global_player_id join public.club_team_seasons cts on cts.id=roster.club_team_season_id and cts.team_id=stage.team_id where m.id=stats.partido_id)$sql$;
  anchor constant text := E'  select count(*)\n  into called_count';
  correction constant text := $sql$
  -- Reconcile rows omitted entirely from the final squad, by UUID only.
  -- Real participation and ambiguous legacy substitution evidence require review.
  update public.partido_estadisticas_jugador stats set role='Fuera'
  where stats.partido_id=p_partido_id and stats.jugador_id is not null
    and lower(btrim(coalesce(stats.role,''))) in ('titular','suplente')
    and (nullif(btrim(stats.minutes),'') is null or btrim(stats.minutes)~'^0+([.]0+)?$')
    and nullif(btrim(stats.replacement_name),'') is null
    and not exists(select 1 from public.partido_convocados c where c.partido_id=p_partido_id and (c.jugador_id=stats.jugador_id or (c.jugador_id is null and lower(btrim(c.player_name))=lower(btrim(stats.player_name)))))
    and not exists(select 1 from public.partido_alineacion_slots l where l.partido_id=p_partido_id and l.scope='stats' and (l.jugador_id=stats.jugador_id or (l.jugador_id is null and lower(btrim(l.player_name))=lower(btrim(stats.player_name)))))
    and not exists(select 1 from public.partido_eventos_sustitucion e where e.partido_id=p_partido_id and (e.incoming_jugador_id=stats.jugador_id or e.outgoing_jugador_id=stats.jugador_id))
    and not exists(select 1 from public.partido_eventos_gol g where g.partido_id=p_partido_id and (g.scorer_id=stats.jugador_id or g.assistant_id=stats.jugador_id or (g.scorer_id is null and lower(btrim(g.scorer))=lower(btrim(stats.player_name))) or (g.assistant_id is null and lower(btrim(g.assistant))=lower(btrim(stats.player_name)))))
    and not exists(select 1 from public.partido_snapshots_tacticos t join public.partido_snapshot_tactico_slots l on l.snapshot_id=t.id where t.partido_id=p_partido_id and (l.jugador_id=stats.jugador_id or (l.jugador_id is null and lower(btrim(l.player_name_snapshot))=lower(btrim(stats.player_name)))))
    and not exists(select 1 from public.partido_estadisticas_jugador other where other.partido_id=p_partido_id and lower(btrim(other.replacement_name))=lower(btrim(stats.player_name)));
$sql$;
  participated text;
begin
  participated:='('||starter||' or '||positive||' or '||real_event||')';
  foreach signature in array array['public.save_match_squad_lineup_atomic(uuid,text,jsonb,jsonb)','public.get_my_player_analysis_overview(text,text)','public.get_my_player_analysis_summary()'] loop
    select * into strict p from pg_proc where oid=signature::regprocedure;
    if p.proowner<>'postgres'::regrole or p.prolang<>(select oid from pg_language where lanname='plpgsql')
       or has_function_privilege('anon',p.oid,'EXECUTE') or not has_function_privilege('authenticated',p.oid,'EXECUTE') then
      raise exception 'Unexpected owner/language/ACL: %',signature;
    end if;
    original:=pg_get_functiondef(p.oid); source:=replace(p.prosrc, chr(13)||chr(10), chr(10));
    if signature like '%save_match%' then
      if p.prosecdef or strpos(source,anchor)=0 or strpos(source,'delete from public.partido_convocados existing')=0
         or strpos(source,'where item.role in (''Titular'', ''Suplente'')')=0 then raise exception 'Unexpected squad RPC contract'; end if;
      -- Existing invoker + RLS remains authoritative. Verify write before any mutation.
      if strpos(source,'  if auth.uid() is null then')=0 then raise exception 'Unexpected squad authentication anchor'; end if;
      source:=replace(source,'  if auth.uid() is null then',E'  if public.has_authorized_staff_scope() is not true or public.can_write_match(p_partido_id) is not true then\n    raise exception ''Match write denied'' using errcode=''42501'';\n  end if;\n  if auth.uid() is null then');
      source:=replace(source,anchor,E'  if public.can_write_match(p_partido_id) is not true then raise exception ''Match write denied'' using errcode=''42501''; end if;\n'||correction||E'\n'||anchor);
    else
      if not p.prosecdef or p.provolatile<>'s' or p.proconfig is distinct from array['search_path=pg_catalog']::text[]
         or strpos(source,'public.current_membership()')=0 or strpos(source,'public.current_jugador_id()')=0
         or strpos(source,'public.is_player()')=0 or strpos(source,'public.is_player_match_publishable(')=0 then
        raise exception 'Unexpected PLAYER security or publication contract: %',signature;
      end if;
      if signature like '%overview%' then
        a:=strpos(source,'  ), own_rows as ('); b:=strpos(source,'  ), production as (');
        if a=0 or b<=a then raise exception 'Unknown overview CTE boundaries'; end if;
        body:=substr(source,a,b-a);
        if strpos(body,'from public.partido_estadisticas_jugador stats')=0 or strpos(body,'join scoped_matches scoped on scoped.id = stats.partido_id')=0
          or strpos(body,'where stats.jugador_id = own_jugador_id')=0 or strpos(body,'as normalized_role')=0
          or strpos(body,'own_row.normalized_role')=0 or strpos(body,'own_row.played_minutes')=0 then raise exception 'Unknown legacy overview shape'; end if;
        -- Keep the exact existing scoped join and predicates, discipline expressions and projection.
        body:=replace(body,'stats.partido_id,','stats.partido_id, '||starter||' as is_starter, '||called||' as is_called, '||participated||' as has_participation,');
        body:=replace(body,'where stats.jugador_id = own_jugador_id','where stats.jugador_id = own_jugador_id and '||played_match||' and '||own_cts);
        body:=regexp_replace(body,$rx$pg_catalog\.count\(\*\)::integer as match_records$rx$,'pg_catalog.count(distinct own_row.partido_id) filter (where own_row.is_called or own_row.has_participation)::integer as match_records');
        body:=regexp_replace(body,$rx$pg_catalog\.count\(\*\) filter \(where own_row\.played_minutes > 0 or own_row\.normalized_role = 'titular'\)$rx$,'pg_catalog.count(distinct own_row.partido_id) filter (where own_row.has_participation)');
        body:=regexp_replace(body,$rx$pg_catalog\.count\(\*\) filter \(where own_row\.normalized_role = 'titular'\)$rx$,'pg_catalog.count(distinct own_row.partido_id) filter (where own_row.is_starter)');
        body:=regexp_replace(body,$rx$pg_catalog\.count\(\*\) filter \(where own_row\.played_minutes > 0 and own_row\.normalized_role <> 'titular'\)$rx$,'pg_catalog.count(distinct own_row.partido_id) filter (where own_row.has_participation and not own_row.is_starter)');
        body:=replace(body,'(pg_catalog.count(*) * 90)','(pg_catalog.count(distinct own_row.partido_id) filter (where own_row.is_called or own_row.has_participation) * 90)');
        if strpos(body,'where own_row.has_participation)::integer as matches_played')=0 or strpos(body,'where own_row.is_starter)::integer as starts')=0
          or strpos(body,'where own_row.has_participation and not own_row.is_starter)::integer as bench_entries')=0
          or strpos(body,'where own_row.is_called or own_row.has_participation)::integer as match_records')=0 then raise exception 'Overview aggregate anchors did not match'; end if;
        source:=substr(source,1,a-1)||body||substr(source,b);
      else
        a:=strpos(source,'  with own_stats as ('); b:=strpos(source,'  goal_stats as (');
        if a=0 or b<=a then raise exception 'Unknown summary CTE boundaries'; end if;
        body:=substr(source,a,b-a);
        if strpos(body,'from public.partido_estadisticas_jugador stats')=0 or strpos(body,'join public.partidos match_row on match_row.id = stats.partido_id')=0
          or strpos(body,'public.is_player_match_publishable(')=0 or strpos(body,'stats.jugador_id = own_jugador_id')=0
          or strpos(body,'pg_catalog.count(distinct stats.partido_id)::bigint as matches')=0 then raise exception 'Unknown legacy summary shape'; end if;
        body:=replace(body,'pg_catalog.count(distinct stats.partido_id)::bigint as matches','pg_catalog.count(distinct stats.partido_id) filter (where '||participated||')::bigint as matches');
        body:=regexp_replace(body,$rx$pg_catalog\.count\(\*\) filter \([[:space:]]*where pg_catalog\.lower\(coalesce\(stats\.role, ''\)\) = 'titular'[[:space:]]*\)::bigint as starts$rx$,'pg_catalog.count(distinct stats.partido_id) filter (where '||starter||')::bigint as starts');
        body:=regexp_replace(body,$rx$pg_catalog\.count\(\*\) filter \([[:space:]]*where pg_catalog\.lower\(coalesce\(stats\.role, ''\)\) <> 'titular'[[:space:]]*and case[[:space:][:print:]]*?end > 0::numeric[[:space:]]*\)::bigint as bench_entries$rx$,'pg_catalog.count(distinct stats.partido_id) filter (where not '||starter||' and '||participated||')::bigint as bench_entries');
        body:=replace(body,'stats.jugador_id = own_jugador_id','stats.jugador_id = own_jugador_id and '||played_match||' and '||own_cts);
        if strpos(body,'filter (where '||starter||')::bigint as starts')=0 or strpos(body,'filter (where not '||starter||' and '||participated||')::bigint as bench_entries')=0 then raise exception 'Summary aggregate anchors did not match'; end if;
        source:=substr(source,1,a-1)||body||substr(source,b);
      end if;
    end if;
    if source=p.prosrc then raise exception 'No change: %',signature; end if;
    definition:=replace(original,p.prosrc,source);
    execute definition;
    insert into public.match_participation_roles_v1_rpc_backup values(signature,original,md5(pg_get_functiondef(p.oid)),p.proowner,p.proacl,p.prosecdef,p.proconfig,p.provolatile);
    if not exists(select 1 from pg_proc q where q.oid=p.oid and q.proowner=p.proowner and q.proacl is not distinct from p.proacl and q.prosecdef=p.prosecdef and q.proconfig is not distinct from p.proconfig and q.provolatile=p.provolatile) then raise exception 'RPC metadata changed: %',signature; end if;
  end loop;
end $patch$;
commit;

