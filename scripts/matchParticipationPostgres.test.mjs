import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const { PGlite } = await import(pathToFileURL(process.env.ABP_PGLITE_MODULE).href);
const db = new PGlite();
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const [match,a,b,c] = [1,2,3,4].map(id);
try {
 await db.exec(`create table partido_estadisticas_jugador(partido_id uuid,jugador_id uuid,role text,minutes text,yellow_count integer);
 create table partidos(id uuid,status text,home_score text,away_score text,goals_for text,goals_against text);
 insert into partidos values('${match}','Finalizado',null,null,null,null);
 create table partido_convocados(partido_id uuid,jugador_id uuid);
 create table partido_eventos_sustitucion(partido_id uuid,incoming_jugador_id uuid,outgoing_jugador_id uuid);
 create table partido_eventos_gol(partido_id uuid,type text,is_own_goal bool,scorer_id uuid,assistant_id uuid);
 create function is_player_match_publishable(text,text) returns boolean language sql as $$ select true $$;
 create function save_match_squad_lineup_atomic(p_partido_id uuid,p_stats_system text,p_squad jsonb,p_slots jsonb) returns jsonb language plpgsql security invoker as $$
 declare called_count integer; begin
 update partido_estadisticas_jugador s set role=item.role from jsonb_to_recordset(p_squad) item(jugador_id uuid,player_name text,role text) where item.role in ('Titular', 'Suplente') and s.jugador_id=item.jugador_id and s.partido_id=p_partido_id;
  select count(*)
  into called_count from partido_convocados where partido_id=p_partido_id;
 return jsonb_build_object('called_count',called_count); end $$;
 create function get_my_player_analysis_overview(text,text) returns integer language plpgsql security definer as $$ declare own_jugador_id uuid:='${b}'; result integer; begin
 with scoped_matches as (select '${match}'::uuid id where public.is_player_match_publishable('Finalizado','2026-12-23')), own_rows as (
 select stats.partido_id, 0 as played_minutes,'suplente'::text as normalized_role from scoped_matches scoped left join partido_estadisticas_jugador stats on stats.partido_id=scoped.id and stats.jugador_id=own_jugador_id cross join lateral (select true as is_called) canonical_participation)
 select count(*) filter (where own_row.played_minutes > 0 or own_row.normalized_role = 'titular') into result from own_rows own_row; return result; end $$;
 create function get_my_player_analysis_summary() returns bigint language plpgsql security definer as $$ declare own_jugador_id uuid:='${b}'; result bigint; begin
 with published_matches as (select '${match}'::uuid id where public.is_player_match_publishable('Finalizado','2026-12-23')), canonical_rows as (select published.id as partido_id, false as is_starter,true as is_called,0::numeric as played_minutes from published_matches published cross join lateral (select true as is_called) canonical_participation), own_stats as (select count(*) filter (
        where own_row.is_starter or own_row.is_called
      )::bigint as matches from canonical_rows own_row) select matches into result from own_stats; return result; end $$;
 insert into partido_estadisticas_jugador values('${match}','${a}','Titular','0',1),('${match}','${b}','Suplente','0',0),('${match}','${c}','Suplente','0',0);
 insert into partido_eventos_sustitucion values('${match}','${b}','${c}');`);
 await db.exec(readFileSync('supabase_match_participation_roles_v1.sql','utf8'));
 await db.query('select save_match_squad_lineup_atomic($1,$2,$3,$4)',[match,'4-4-2',JSON.stringify([{jugador_id:a,player_name:'A',role:'Fuera'}]),'[]']);
 const row=(await db.query('select role,minutes,yellow_count from partido_estadisticas_jugador where jugador_id=$1',[a])).rows[0];
 assert.deepEqual(row,{role:'Fuera',minutes:'0',yellow_count:1});
 assert.equal((await db.query("select get_my_player_analysis_overview('season','all') as n")).rows[0].n,1);
 assert.equal((await db.query('select get_my_player_analysis_summary() as n')).rows[0].n,1);
 await db.exec("update partidos set status='Previa'");
 assert.equal((await db.query("select get_my_player_analysis_overview('season','all') as n")).rows[0].n,0);
 assert.equal((await db.query('select get_my_player_analysis_summary() as n')).rows[0].n,0);
 console.log('PostgreSQL synthetic RPC patch, pending match exclusion and zero-minute entry OK');
} catch(error) { console.error(error.message,error.code,error.where); process.exitCode=1; }
finally { await db.close(); }
