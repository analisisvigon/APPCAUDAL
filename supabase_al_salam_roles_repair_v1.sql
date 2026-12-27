-- Manual correction limited to the five trainer-confirmed identities.
-- Run independently of the RPC migration. No automatic repair of other matches.
begin;
set local lock_timeout='5s';
select pg_advisory_xact_lock(hashtextextended('nexo:al_salam_roles_20261223',0));
-- Block concurrent writes while checking the evidence and applying the five updates.
lock table public.partido_estadisticas_jugador,public.partido_convocados,public.partido_alineacion_slots,public.partido_eventos_sustitucion,public.partido_eventos_gol,public.partido_snapshots_tacticos,public.partido_snapshot_tactico_slots in share row exclusive mode;
create table public.al_salam_roles_20261223_backup (
  stats_id uuid primary key, jugador_id uuid not null unique, label text not null unique,
  partido_id uuid not null, original_role text not null, row_before jsonb not null,
  repaired_at timestamptz not null default now()
);
alter table public.al_salam_roles_20261223_backup enable row level security;
revoke all on public.al_salam_roles_20261223_backup from public,anon,authenticated,service_role;
do $repair$
declare
  target constant uuid:='c8a3e8f2-6fa1-4066-b636-afffce1f523b';
  cts_id uuid; r record; n integer; candidate public.partido_estadisticas_jugador%rowtype;
  total_minutes numeric; count_played integer; aliases text[];
begin
  if current_user<>'postgres' or auth.uid() is not null then raise exception 'Execute as postgres without application JWT'; end if;
  select p.club_team_season_id into strict cts_id from public.partidos p
  where p.id=target and p.date=date '2026-12-23' and regexp_replace(lower(p.opponent),'[^a-z0-9]','','g')='alsalam' for update;
  if cts_id is null or not exists(select 1 from public.club_team_seasons c join public.club_seasons s on s.id=c.season_id and s.club_id=c.club_id where c.id=cts_id and s.status='open') then raise exception 'Match CTS missing or season closed'; end if;
  perform 1 from public.club_team_seasons c join public.club_seasons s on s.id=c.season_id and s.club_id=c.club_id where c.id=cts_id and s.status='open' for update of s;
  if not found then raise exception 'Season closed'; end if;
  if (select count(*) from public.partido_convocados where partido_id=target)<>20
     or (select count(distinct jugador_id) from public.partido_convocados where partido_id=target)<>20
     or (select count(*) from public.partido_alineacion_slots where partido_id=target and scope='stats')<>11
     or (select count(distinct jugador_id) from public.partido_alineacion_slots where partido_id=target and scope='stats')<>11 then raise exception 'Expected 20 unique callups and 11 unique starters'; end if;
  if exists(select 1 from public.partido_alineacion_slots l where l.partido_id=target and l.scope='stats' and not exists(select 1 from public.partido_convocados c where c.partido_id=target and c.jugador_id=l.jugador_id)) then raise exception 'XI outside callup'; end if;
  if exists(select 1 from public.partido_convocados c where c.partido_id=target and (
    (select count(*) from public.partido_estadisticas_jugador s where s.partido_id=target and s.jugador_id=c.jugador_id)<>1
    or not exists(select 1 from public.partido_estadisticas_jugador s where s.partido_id=target and s.jugador_id=c.jugador_id and lower(btrim(s.role))=case when exists(select 1 from public.partido_alineacion_slots l where l.partido_id=target and l.scope='stats' and l.jugador_id=c.jugador_id) then 'titular' else 'suplente' end))) then raise exception 'Unexpected statistics for the confirmed 20 players'; end if;
  if exists(select 1 from public.partido_estadisticas_jugador s where s.partido_id=target and nullif(btrim(s.minutes),'') is not null and btrim(s.minutes)!~'^[0-9]+([.][0-9]+)?$') then raise exception 'Unexpected minutes format'; end if;
  select coalesce(sum(case when btrim(minutes)~'^[0-9]+([.][0-9]+)?$' then minutes::numeric else 0 end),0) into total_minutes from public.partido_estadisticas_jugador where partido_id=target;
  if total_minutes<>990 then raise exception 'Expected 990 minutes, found %',total_minutes; end if;
  if exists(select 1 from public.partido_estadisticas_jugador s where s.partido_id=target and (case when btrim(s.minutes)~'^[0-9]+([.][0-9]+)?$' then s.minutes::numeric>0 else false end) and not exists(select 1 from public.partido_convocados c where c.partido_id=target and c.jugador_id=s.jugador_id))
     or exists(select 1 from public.partido_eventos_sustitucion e where e.partido_id=target and (not exists(select 1 from public.partido_convocados c where c.partido_id=target and c.jugador_id=e.incoming_jugador_id) or not exists(select 1 from public.partido_convocados c where c.partido_id=target and c.jugador_id=e.outgoing_jugador_id))) then raise exception 'Unexpected participation outside the 20 confirmed callups'; end if;
  select count(*) into count_played from public.partido_convocados c where c.partido_id=target and (
    exists(select 1 from public.partido_alineacion_slots l where l.partido_id=target and l.scope='stats' and l.jugador_id=c.jugador_id)
    or exists(select 1 from public.partido_estadisticas_jugador s where s.partido_id=target and s.jugador_id=c.jugador_id and case when btrim(s.minutes)~'^[0-9]+([.][0-9]+)?$' then s.minutes::numeric>0 else false end)
    or exists(select 1 from public.partido_eventos_sustitucion e where e.partido_id=target and (e.incoming_jugador_id=c.jugador_id or e.outgoing_jugador_id=c.jugador_id))
    or exists(select 1 from public.partido_eventos_gol g where g.partido_id=target and g.type='Gol a favor' and not coalesce(g.is_own_goal,false) and (g.scorer_id=c.jugador_id or g.assistant_id=c.jugador_id)));
  if count_played<>20 then raise exception 'Expected 11 starters and 9 participating substitutes'; end if;
  for r in select * from (values ('KHALIFA','Titular'),('SUFYAN','Titular'),('ABDE','Suplente'),('LUKAKU','Suplente'),('MOEZ','Suplente')) v(label,expected_role) loop
    -- Names are lookup keys only. Require a unique identified row and a matching CTS membership.
    select count(*) into n from public.partido_estadisticas_jugador s join public.jugadores j on j.id=s.jugador_id
    where s.partido_id=target and r.label in (upper(btrim(s.player_name)),upper(btrim(j.name)),upper(btrim(j.shirt_name)));
    if n<>1 then raise exception 'Ambiguous or missing identity: % (%)',r.label,n; end if;
    select s.* into strict candidate from public.partido_estadisticas_jugador s join public.jugadores j on j.id=s.jugador_id
    where s.partido_id=target and r.label in (upper(btrim(s.player_name)),upper(btrim(j.name)),upper(btrim(j.shirt_name))) for update of s;
    select array[r.label,upper(btrim(candidate.player_name)),upper(btrim(j.name)),upper(btrim(j.shirt_name))] into aliases from public.jugadores j where j.id=candidate.jugador_id;
    if (select count(*) from public.partido_estadisticas_jugador s where s.partido_id=target and s.jugador_id=candidate.jugador_id)<>1
      or lower(btrim(candidate.role)) is distinct from lower(r.expected_role) or coalesce(btrim(candidate.minutes),'')!~'^0+([.]0+)?$'
      or not exists(select 1 from public.legacy_jugador_cts_links_v1 l join public.club_team_season_players m on m.id=l.club_team_season_player_id join public.jugadores j on j.id=l.jugador_id and j.global_player_id=m.player_id join public.player_team_memberships stage on stage.id=j.membership_id and stage.player_id=j.global_player_id join public.club_team_seasons cts on cts.id=m.club_team_season_id and cts.team_id=stage.team_id where l.jugador_id=candidate.jugador_id and m.club_team_season_id=cts_id and m.voided_at is null)
    then raise exception 'Identity, role, minutes or CTS mismatch: %',r.label; end if;
    if exists(select 1 from public.legacy_jugador_cts_links_v1 l join public.club_team_season_players m on m.id=l.club_team_season_player_id join public.jugadores j on j.id=l.jugador_id and j.global_player_id=m.player_id where m.club_team_season_id=cts_id and m.voided_at is null and j.id<>candidate.jugador_id and r.label in (upper(btrim(j.name)),upper(btrim(j.shirt_name)))) then raise exception 'Ambiguous CTS player label: %',r.label; end if;
    if exists(select 1 from public.partido_convocados c where c.partido_id=target and (c.jugador_id=candidate.jugador_id or (c.jugador_id is null and upper(btrim(c.player_name)) = any(aliases))))
      or exists(select 1 from public.partido_alineacion_slots l where l.partido_id=target and l.scope='stats' and (l.jugador_id=candidate.jugador_id or (l.jugador_id is null and upper(btrim(l.player_name)) = any(aliases))))
      or exists(select 1 from public.partido_eventos_sustitucion e where e.partido_id=target and (e.incoming_jugador_id=candidate.jugador_id or e.outgoing_jugador_id=candidate.jugador_id))
      or exists(select 1 from public.partido_eventos_gol g where g.partido_id=target and (g.scorer_id=candidate.jugador_id or g.assistant_id=candidate.jugador_id or (g.scorer_id is null and upper(btrim(g.scorer)) = any(aliases)) or (g.assistant_id is null and upper(btrim(g.assistant)) = any(aliases))))
      or exists(select 1 from public.partido_snapshots_tacticos t join public.partido_snapshot_tactico_slots l on l.snapshot_id=t.id where t.partido_id=target and (l.jugador_id=candidate.jugador_id or (l.jugador_id is null and upper(btrim(l.player_name_snapshot)) = any(aliases))))
      or nullif(btrim(candidate.replacement_name),'') is not null
      or exists(select 1 from public.partido_estadisticas_jugador s where s.partido_id=target and upper(btrim(s.replacement_name)) = any(aliases))
    then raise exception 'Participation evidence or ambiguous legacy event: %',r.label; end if;
    insert into public.al_salam_roles_20261223_backup(stats_id,jugador_id,label,partido_id,original_role,row_before) values(candidate.id,candidate.jugador_id,r.label,target,candidate.role,to_jsonb(candidate));
  end loop;
  update public.partido_estadisticas_jugador s set role='Fuera'
  from public.al_salam_roles_20261223_backup b where s.id=b.stats_id and s.partido_id=b.partido_id and s.jugador_id=b.jugador_id and to_jsonb(s)=b.row_before;
  get diagnostics n=row_count;
  if n<>5 or exists(select 1 from public.al_salam_roles_20261223_backup b join public.partido_estadisticas_jugador s on s.id=b.stats_id where s.role is distinct from 'Fuera' or (to_jsonb(s)-'role') is distinct from (b.row_before-'role')) then raise exception 'Repair postcondition failed'; end if;
end $repair$;
select label,jugador_id,original_role,'Fuera' as corrected_role from public.al_salam_roles_20261223_backup order by label;
commit;
