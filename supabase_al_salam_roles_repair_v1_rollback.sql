-- Explicit rollback of the five roles only. Abort on any intervening row or participation change.
begin;
set local lock_timeout='5s';
select pg_advisory_xact_lock(hashtextextended('nexo:al_salam_roles_20261223',0));
lock table public.partido_estadisticas_jugador,public.partido_convocados,public.partido_alineacion_slots,public.partido_eventos_sustitucion,public.partido_eventos_gol,public.partido_snapshots_tacticos,public.partido_snapshot_tactico_slots in share row exclusive mode;
do $$ declare n integer; begin
  if current_user<>'postgres' or auth.uid() is not null then raise exception 'Execute as postgres without application JWT'; end if;
  if (select count(*) from public.al_salam_roles_20261223_backup)<>5 then raise exception 'Incomplete repair backup'; end if;
  perform 1 from public.partidos p join public.club_team_seasons c on c.id=p.club_team_season_id join public.club_seasons s on s.id=c.season_id and s.club_id=c.club_id where p.id='c8a3e8f2-6fa1-4066-b636-afffce1f523b' and p.date=date '2026-12-23' and s.status='open' for update of p,s;
  if not found then raise exception 'Match or open season no longer available'; end if;
  if exists(select 1 from public.al_salam_roles_20261223_backup b left join public.partido_estadisticas_jugador s on s.id=b.stats_id where s.id is null or s.role is distinct from 'Fuera' or (to_jsonb(s)-'role') is distinct from (b.row_before-'role')
   or exists(select 1 from public.partido_convocados c where c.partido_id=b.partido_id and (c.jugador_id=b.jugador_id or (c.jugador_id is null and upper(btrim(c.player_name)) in (b.label,upper(btrim(b.row_before->>'player_name'))))))
   or exists(select 1 from public.partido_alineacion_slots l where l.partido_id=b.partido_id and l.scope='stats' and (l.jugador_id=b.jugador_id or (l.jugador_id is null and upper(btrim(l.player_name)) in (b.label,upper(btrim(b.row_before->>'player_name'))))))
   or exists(select 1 from public.partido_eventos_sustitucion e where e.partido_id=b.partido_id and (e.incoming_jugador_id=b.jugador_id or e.outgoing_jugador_id=b.jugador_id))
   or exists(select 1 from public.partido_eventos_gol g where g.partido_id=b.partido_id and (g.scorer_id=b.jugador_id or g.assistant_id=b.jugador_id))
   or exists(select 1 from public.partido_snapshots_tacticos t join public.partido_snapshot_tactico_slots l on l.snapshot_id=t.id where t.partido_id=b.partido_id and l.jugador_id=b.jugador_id)) then raise exception 'Repair state changed; rollback blocked'; end if;
  update public.partido_estadisticas_jugador s set role=b.original_role from public.al_salam_roles_20261223_backup b where s.id=b.stats_id and s.partido_id=b.partido_id and s.jugador_id=b.jugador_id;
  get diagnostics n=row_count; if n<>5 then raise exception 'Rollback did not restore five roles'; end if;
end $$;
drop table public.al_salam_roles_20261223_backup;
commit;
