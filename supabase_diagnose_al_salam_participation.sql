-- Read only. Al-Madina SC Sub-23 vs Al-Salam, 2026-12-23.
begin transaction read only;
with target as (select * from public.partidos where id='c8a3e8f2-6fa1-4066-b636-afffce1f523b'::uuid),
ids as (
 select jugador_id from public.partido_convocados where partido_id=(select id from target)
 union select jugador_id from public.partido_alineacion_slots where partido_id=(select id from target) and scope='stats'
 union select jugador_id from public.partido_estadisticas_jugador where partido_id=(select id from target)
 union select outgoing_jugador_id from public.partido_eventos_sustitucion where partido_id=(select id from target)
 union select incoming_jugador_id from public.partido_eventos_sustitucion where partido_id=(select id from target)
), evidence as (
 select i.jugador_id, j.name, t.date,t.status,
 exists(select 1 from public.partido_convocados c where c.partido_id=t.id and c.jugador_id=i.jugador_id) as convocado,
 exists(select 1 from public.partido_alineacion_slots l where l.partido_id=t.id and l.scope='stats' and l.jugador_id=i.jugador_id) as xi,
 s.role,s.minutes, s.yellow_count,s.red,s.injured,
 coalesce((select jsonb_agg(to_jsonb(e) order by e.minute,e.event_order) from public.partido_eventos_sustitucion e where e.partido_id=t.id and e.incoming_jugador_id=i.jugador_id),'[]') as entradas,
 coalesce((select jsonb_agg(to_jsonb(e) order by e.minute,e.event_order) from public.partido_eventos_sustitucion e where e.partido_id=t.id and e.outgoing_jugador_id=i.jugador_id),'[]') as salidas,
 exists(select 1 from public.partido_eventos_gol g where g.partido_id=t.id and g.type='Gol a favor' and not coalesce(g.is_own_goal,false) and (g.scorer_id=i.jugador_id or g.assistant_id=i.jugador_id)) as produccion,
 case when btrim(s.minutes::text)~'^[0-9]+([.][0-9]+)?$' then s.minutes::numeric>0 else false end as minutos_positivos,
 public.is_player_match_publishable(t.status,t.date::text) as publicado,
 (lower(btrim(coalesce(t.status,''))) in ('finalizado','jugado','played','finished','cerrado','closed','revisado','reviewed') or (coalesce(t.home_score::text,'')~'^[0-9]+$' and coalesce(t.away_score::text,'')~'^[0-9]+$') or (coalesce(t.goals_for::text,'')~'^[0-9]+$' and coalesce(t.goals_against::text,'')~'^[0-9]+$') or exists(select 1 from public.partido_eventos_gol g where g.partido_id=t.id and g.type in ('Gol a favor','Gol en contra'))) as jugado_acreditado
 from ids i cross join target t left join public.jugadores j on j.id=i.jugador_id left join public.partido_estadisticas_jugador s on s.partido_id=t.id and s.jugador_id=i.jugador_id where i.jugador_id is not null
)
select *, (publicado and (minutos_positivos or lower(coalesce(role,''))='titular'))::int as pj_por_rol_antiguo,
 (publicado and lower(coalesce(role,''))='titular')::int as tit_por_rol_antiguo,
 (publicado and jugado_acreditado and (xi or minutos_positivos or entradas<>'[]' or salidas<>'[]' or produccion))::int as pj_acreditado,
 (publicado and jugado_acreditado and xi)::int as tit_acreditada,
 case when lower(coalesce(role,''))='titular' and not xi then 'Rol titular fuera del XI: revisar' when xi and lower(coalesce(role,''))<>'titular' then 'XI con rol contradictorio' when not convocado and (minutos_positivos or entradas<>'[]' or salidas<>'[]' or produccion) then 'Participacion sin convocatoria: revisar' end as discrepancia
from evidence order by xi desc,convocado desc,name,jugador_id;
select 'stats' as source,to_jsonb(s) from public.partido_estadisticas_jugador s where s.partido_id='c8a3e8f2-6fa1-4066-b636-afffce1f523b' and s.jugador_id is null
union all select 'callup',to_jsonb(c) from public.partido_convocados c where c.partido_id='c8a3e8f2-6fa1-4066-b636-afffce1f523b' and c.jugador_id is null
union all select 'xi',to_jsonb(l) from public.partido_alineacion_slots l where l.partido_id='c8a3e8f2-6fa1-4066-b636-afffce1f523b' and l.scope='stats' and l.jugador_id is null;
-- Inspect the installed versions to distinguish the legacy and canonical indicators.
select p.oid::regprocedure as rpc,pg_get_functiondef(p.oid) as installed_definition
from pg_proc p where p.oid in (to_regprocedure('public.save_match_squad_lineup_atomic(uuid,text,jsonb,jsonb)'),to_regprocedure('public.get_my_player_analysis_overview(text,text)'),to_regprocedure('public.get_my_player_analysis_summary()'));
rollback;
