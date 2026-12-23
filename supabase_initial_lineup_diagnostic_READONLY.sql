-- Consulta de diagnóstico. No corrige ni elimina registros.
begin transaction read only;
-- Sustituir este UUID por el CTS que se quiere revisar. Sin contexto no se devuelven filas.
set local nexo.diagnostic_cts = '00000000-0000-0000-0000-000000000000';
with slots as (
  select partido_id, scope, slot, player_name, jugador_id,
    coalesce(jugador_id::text, 'legacy:' || lower(btrim(player_name))) as identity
  from public.partido_alineacion_slots
  where scope in ('stats','pre_caudal') and (jugador_id is not null or nullif(btrim(player_name),'') is not null)
    and partido_id in (select id from public.partidos where club_team_season_id=current_setting('nexo.diagnostic_cts')::uuid)
)
select partido_id, scope, identity, array_agg(slot order by slot) as slots, count(*) as appearances
from slots group by partido_id,scope,identity having count(*)>1
order by partido_id,scope,identity;

select partido_id,scope,slot,count(*) as appearances
from public.partido_alineacion_slots
where scope in ('stats','pre_caudal')
  and partido_id in (select id from public.partidos where club_team_season_id=current_setting('nexo.diagnostic_cts')::uuid)
group by partido_id,scope,slot having count(*)>1;

select partido_id,coalesce(jugador_id::text,'legacy:'||lower(btrim(player_name))) as identity,count(*) as appearances
from public.partido_convocados
where partido_id in (select id from public.partidos where club_team_season_id=current_setting('nexo.diagnostic_cts')::uuid)
group by partido_id,coalesce(jugador_id::text,'legacy:'||lower(btrim(player_name)))
having count(*)>1;

-- Una diferencia puede corresponder a datos históricos; se revisa manualmente.
select s.partido_id,s.slot,s.jugador_id,s.player_name,e.role as stored_role
from public.partido_alineacion_slots s
join public.partido_estadisticas_jugador e on e.partido_id=s.partido_id
  and (e.jugador_id=s.jugador_id or (e.jugador_id is null and s.jugador_id is null and lower(btrim(e.player_name))=lower(btrim(s.player_name))))
where s.scope='stats' and e.role is distinct from 'Titular'
  and s.partido_id in (select id from public.partidos where club_team_season_id=current_setting('nexo.diagnostic_cts')::uuid);
rollback;
