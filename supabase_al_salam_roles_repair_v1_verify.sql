-- Run after the specific repair. Read only.
begin transaction read only;
select b.label,b.jugador_id,b.original_role,s.role,s.minutes,(to_jsonb(s)-'role')=(b.row_before-'role') as other_fields_preserved
from public.al_salam_roles_20261223_backup b left join public.partido_estadisticas_jugador s on s.id=b.stats_id order by b.label;
select count(s.id)=5 and count(*)=5 as five_rows, bool_and(coalesce(s.role='Fuera' and (to_jsonb(s)-'role')=(b.row_before-'role'),false)) as repair_verified
from public.al_salam_roles_20261223_backup b left join public.partido_estadisticas_jugador s on s.id=b.stats_id;
select (select count(distinct jugador_id) from public.partido_convocados where partido_id='c8a3e8f2-6fa1-4066-b636-afffce1f523b') as callups,
 (select count(distinct jugador_id) from public.partido_alineacion_slots where partido_id='c8a3e8f2-6fa1-4066-b636-afffce1f523b' and scope='stats') as starters,
 (select sum(case when btrim(minutes)~'^[0-9]+([.][0-9]+)?$' then minutes::numeric else 0 end) from public.partido_estadisticas_jugador where partido_id='c8a3e8f2-6fa1-4066-b636-afffce1f523b') as total_minutes;
select b.label, not exists(select 1 from public.partido_convocados c where c.partido_id=b.partido_id and c.jugador_id=b.jugador_id) as outside_callup,
 not exists(select 1 from public.partido_alineacion_slots l where l.partido_id=b.partido_id and l.scope='stats' and l.jugador_id=b.jugador_id) as outside_xi,
 not exists(select 1 from public.partido_eventos_sustitucion e where e.partido_id=b.partido_id and (e.incoming_jugador_id=b.jugador_id or e.outgoing_jugador_id=b.jugador_id)) as no_substitution
from public.al_salam_roles_20261223_backup b order by b.label;
select count(*) filter (where l.jugador_id is not null) as actual_starters,
 count(*) filter (where l.jugador_id is null and (case when btrim(s.minutes)~'^[0-9]+([.][0-9]+)?$' then s.minutes::numeric>0 else false end or exists(select 1 from public.partido_eventos_sustitucion e where e.partido_id=c.partido_id and (e.incoming_jugador_id=c.jugador_id or e.outgoing_jugador_id=c.jugador_id)) or exists(select 1 from public.partido_eventos_gol g where g.partido_id=c.partido_id and g.type='Gol a favor' and not coalesce(g.is_own_goal,false) and (g.scorer_id=c.jugador_id or g.assistant_id=c.jugador_id)))) as actual_bench_entries
from public.partido_convocados c left join public.partido_alineacion_slots l on l.partido_id=c.partido_id and l.jugador_id=c.jugador_id and l.scope='stats'
left join public.partido_estadisticas_jugador s on s.partido_id=c.partido_id and s.jugador_id=c.jugador_id
where c.partido_id='c8a3e8f2-6fa1-4066-b636-afffce1f523b';
rollback;
