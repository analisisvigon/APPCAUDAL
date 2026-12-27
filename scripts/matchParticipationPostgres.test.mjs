import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const { PGlite } = await import(pathToFileURL(process.env.ABP_PGLITE_MODULE).href);
const db = new PGlite();
const read = file => readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const [match, pending, other, cts, foreignCts, season, team, actor, a, b, c, d] = Array.from({length:12},(_,i)=>id(i+1));
const alSalam='c8a3e8f2-6fa1-4066-b636-afffce1f523b';
const club='ca0da100-0000-4000-8000-000000000001';
const extract=(file,name)=>{const source=read(file);const start=source.indexOf(`create or replace function public.${name}(`);assert.ok(start>=0);const end=source.indexOf('$function$;',start);assert.ok(end>start);return source.slice(start,end+11);};
// Actual repository bodies before the optional outside-role migration. Apply the same
// publication transformations as the installed legacy migration, keeping the complete authorization and return contracts.
const squad=extract('supabase_match_squad_lineup_atomic.sql','save_match_squad_lineup_atomic');
const overview=extract('supabase_club_core_17_player_analysis_backend.sql','get_my_player_analysis_overview')
 .replace('where match_row.player_visible','where true')
 .replace(/pg_catalog\.lower\(pg_catalog\.btrim\(coalesce\(serialized\.payload ->> 'status', ''\)\)\) in\s*\('finalizado', 'jugado', 'played', 'finished', 'cerrado', 'closed', 'revisado', 'reviewed'\)/,"public.is_player_match_publishable(serialized.payload ->> 'status', serialized.payload ->> 'date')");
const summary=extract('supabase_club_core_16_player_sports_backend_lockdown.sql','get_my_player_analysis_summary')
 .replace('from public.partido_estadisticas_jugador stats\n    where stats.jugador_id = own_jugador_id',`from public.partido_estadisticas_jugador stats
    join public.partidos match_row on match_row.id = stats.partido_id
    cross join lateral (select pg_catalog.to_jsonb(match_row) as match_json) serialized
    where public.is_player_match_publishable(match_json ->> 'status', match_json ->> 'date')
      and stats.jugador_id = own_jugador_id`)
 .replace('from public.partido_eventos_gol goal',`from public.partido_eventos_gol goal
    join public.partidos match_row on match_row.id = goal.partido_id
    cross join lateral (select pg_catalog.to_jsonb(match_row) as match_json) serialized
    where public.is_player_match_publishable(match_json ->> 'status', match_json ->> 'date')`);
const exec=sql=>db.exec(sql);
const query=async sql=>(await db.query(sql)).rows;
const selectRole=async (m,p)=>(await query(`select role from partido_estadisticas_jugador where partido_id='${m}' and jugador_id='${p}'`))[0].role;
try {
 await exec(`create role anon;create role authenticated;create role service_role;create schema auth;grant usage on schema auth to authenticated;
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 create table club_seasons(id uuid,club_id uuid,status text);create table club_team_seasons(id uuid,season_id uuid,club_id uuid,team_id uuid);
 create table club_team_season_players(id uuid primary key default gen_random_uuid(),club_team_season_id uuid,player_id uuid,voided_at timestamptz);
 create table legacy_jugador_cts_links_v1(jugador_id uuid,club_team_season_player_id uuid);
 create table player_team_memberships(id uuid primary key,player_id uuid,team_id uuid);
 create table jugadores(id uuid primary key,name text,shirt_name text,global_player_id uuid,membership_id uuid,availability_status text default 'available');
 create table partidos(id uuid primary key,club_team_season_id uuid,date date,opponent text,status text,home_score text,away_score text,goals_for text,goals_against text,stats_system text,competition_key text default 'friendly',competition_id uuid,is_home boolean default true);
 create table competitions(id uuid,club_id uuid,key text,competition_type text);
 create table partido_estadisticas_jugador(id uuid primary key default gen_random_uuid(),partido_id uuid,jugador_id uuid,player_name text,role text,minutes text,yellow boolean default false,yellow_count integer default 0,red boolean default false,injured boolean default false,rating text,replacement_name text,raw_data jsonb,unique(partido_id,player_name));
 create table partido_convocados(partido_id uuid,jugador_id uuid,player_name text,unique(partido_id,player_name));
 create table partido_alineacion_slots(partido_id uuid,jugador_id uuid,player_name text,scope text,slot integer,unique(partido_id,scope,slot));
 create table partido_eventos_sustitucion(partido_id uuid,incoming_jugador_id uuid,outgoing_jugador_id uuid);
 create table partido_eventos_gol(partido_id uuid,type text,is_own_goal bool,scorer_id uuid,assistant_id uuid,scorer text,assistant text);
 create table partido_snapshots_tacticos(id uuid,partido_id uuid);create table partido_snapshot_tactico_slots(snapshot_id uuid,jugador_id uuid,player_name_snapshot text);
 create function public.current_jugador_id() returns uuid language sql stable as $$ select nullif(current_setting('fixture.player',true),'')::uuid $$;
 create function public.is_player() returns boolean language sql stable as $$ select current_setting('fixture.role',true)='player' $$;
 create function public.current_membership() returns table(user_id uuid,club_id uuid,role text,jugador_id uuid,is_active boolean) language sql stable as $$ select auth.uid(),'${club}'::uuid,current_setting('fixture.role',true),public.current_jugador_id(),true where auth.uid() is not null $$;
 create function public.has_authorized_staff_scope() returns boolean language sql stable as $$ select auth.uid() is not null and current_setting('fixture.role',true) in ('owner','staff') $$;
 create function public.can_write_match(uuid) returns boolean language sql stable security definer as $$ select public.has_authorized_staff_scope() and exists(select 1 from public.partidos p join public.club_team_seasons c on c.id=p.club_team_season_id join public.club_seasons s on s.id=c.season_id where p.id=$1 and c.id='${cts}' and s.status='open') $$;
 grant select,insert,update,delete on all tables in schema public to authenticated;
 insert into club_seasons values('${season}','${club}','open');insert into club_team_seasons values('${cts}','${season}','${club}','${team}'),('${foreignCts}','${season}','${club}','${team}');
 insert into partidos(id,club_team_season_id,date,opponent,status) values('${match}','${cts}','2026-01-01','Test','Finalizado'),('${pending}','${cts}','2026-01-01','Pending','Previa'),('${other}','${foreignCts}','2026-01-01','Other','Finalizado'),('${alSalam}','${cts}','2026-12-23','Al-Salam','Finalizado');
 insert into jugadores(id,name,shirt_name,global_player_id) values('${a}','A','A','${a}'),('${b}','B','B','${b}'),('${c}','C','C','${c}'),('${d}','D','D','${d}');
 insert into player_team_memberships select id,global_player_id,'${team}' from jugadores;update jugadores set membership_id=id;
 insert into club_team_season_players(club_team_season_id,player_id) select '${cts}',global_player_id from jugadores;
 insert into legacy_jugador_cts_links_v1 select j.id,m.id from jugadores j join club_team_season_players m on m.player_id=j.global_player_id;
 insert into partido_estadisticas_jugador(partido_id,jugador_id,player_name,role,minutes,yellow_count) values('${match}','${a}','A','Titular','0',1),('${match}','${b}','B','Suplente','0',0),('${match}','${c}','C','Titular','90',0),('${match}','${d}','D','Suplente','0',1),('${pending}','${b}','B','Titular','0',0),('${other}','${b}','B','Titular','90',0);
 insert into partido_convocados values('${match}','${a}','A'),('${match}','${b}','B'),('${match}','${c}','C'),('${match}','${d}','D');
 insert into partido_alineacion_slots values('${match}','${c}','C','stats',0),('${pending}','${b}','B','stats',0);
 insert into partido_eventos_sustitucion values('${match}','${b}','${c}');`);
 await exec(extract('supabase_player_match_publication_gate.sql','is_player_match_publishable'));
 await exec(squad);await exec(overview);await exec(summary);
 for (const table of ['partido_estadisticas_jugador','partido_convocados','partido_alineacion_slots','partido_eventos_sustitucion','partido_eventos_gol','partido_snapshots_tacticos']) {
   await exec(`alter table ${table} enable row level security;create policy staff_scope on ${table} for all to authenticated using (public.can_write_match(partido_id)) with check (public.can_write_match(partido_id));`);
 }
 await exec(`alter table partidos enable row level security;create policy staff_scope on partidos for all to authenticated using (public.can_write_match(id)) with check (public.can_write_match(id));`);
 await exec(`revoke all on function public.save_match_squad_lineup_atomic(uuid,text,jsonb,jsonb),public.get_my_player_analysis_overview(text,text),public.get_my_player_analysis_summary() from public,anon;grant execute on function public.save_match_squad_lineup_atomic(uuid,text,jsonb,jsonb),public.get_my_player_analysis_overview(text,text),public.get_my_player_analysis_summary() to authenticated;`);
 const signatures=['save_match_squad_lineup_atomic(uuid,text,jsonb,jsonb)','get_my_player_analysis_overview(text,text)','get_my_player_analysis_summary()'];
 const metadata=async()=>query(`select oid,proacl::text,proowner,prosecdef,proconfig,provolatile,pg_get_functiondef(oid) as def from pg_proc where oid in (${signatures.map(s=>`'public.${s}'::regprocedure`).join(',')}) order by oid`);
 const before=await metadata();
 await exec(read('supabase_match_participation_roles_v1.sql'));
 assert.deepEqual((await metadata()).map(({def,...row})=>row),before.map(({def,...row})=>row));
 await exec(read('supabase_match_participation_roles_v1_verify.sql'));
 await exec(`select set_config('request.jwt.claim.sub','${actor}',false);select set_config('fixture.role','staff',false);set role authenticated;`);
 const squadRows=[{jugador_id:c,player_name:'C',role:'Titular'},{jugador_id:b,player_name:'B',role:'Suplente'},{jugador_id:d,player_name:'D',role:'Suplente'}];
 const slots=[{slot:0,jugador_id:c,player_name:'C'}];
 const save=m=>db.query('select save_match_squad_lineup_atomic($1,$2,$3,$4)',[m,'4-4-2',JSON.stringify(squadRows),JSON.stringify(slots)]);
 await save(match);assert.equal(await selectRole(match,a),'Fuera');
 assert.equal((await query(`select yellow_count from partido_estadisticas_jugador where jugador_id='${a}'`))[0].yellow_count,1);
 await assert.rejects(save(other),{code:'42501'});
 await exec("select set_config('fixture.role','owner',false)");await save(match);await exec("select set_config('fixture.role','staff',false)");
 await exec('reset role');await exec(`update club_seasons set status='closed'`);await exec('set role authenticated');await assert.rejects(save(match),{code:'42501'});await exec('reset role');await exec(`update club_seasons set status='open'`);
 await exec(`select set_config('fixture.role','player',false);select set_config('fixture.player','${b}',false);set role authenticated;`);
 const over=()=>query("select matches_played,starts,bench_entries,yellow_cards from get_my_player_analysis_overview('all','all')");
 const summ=()=>query('select matches,starts,bench_entries,yellow_cards from get_my_player_analysis_summary()');
 assert.deepEqual((await over())[0],{matches_played:1,starts:0,bench_entries:1,yellow_cards:0});
 assert.deepEqual((await summ())[0],{matches:1,starts:0,bench_entries:1,yellow_cards:'0'});
 await assert.rejects(save(match),{code:'42501'});
 assert.deepEqual(await query('select * from partido_estadisticas_jugador'),[]);
 await exec(`select set_config('fixture.player','${d}',false)`);assert.equal((await over())[0].matches_played,0);assert.equal((await over())[0].yellow_cards,1);
 await exec(`select set_config('fixture.player','${a}',false)`);assert.equal((await over())[0].matches_played,0);assert.equal((await over())[0].starts,0);
 await exec('reset role');await exec("select set_config('request.jwt.claim.sub','',false)");
 await exec(read('supabase_match_participation_roles_v1_rollback.sql'));assert.deepEqual(await metadata(),before);
 // Rehearse the independent repair with 25 stable identities and exact 990 minutes.
 const names=['KHALIFA','SUFYAN','ABDE','LUKAKU','MOEZ',...Array.from({length:20},(_,i)=>`Player ${i+1}`)];
 for (const [i,name] of names.entries()) {const pid=id(100+i),member=id(200+i);await exec(`insert into jugadores(id,name,shirt_name,global_player_id,membership_id) values('${pid}','${name}','${name}','${pid}','${pid}');insert into player_team_memberships values('${pid}','${pid}','${team}');insert into club_team_season_players values('${member}','${cts}','${pid}',null);insert into legacy_jugador_cts_links_v1 values('${pid}','${member}');insert into partido_estadisticas_jugador(partido_id,jugador_id,player_name,role,minutes) values('${alSalam}','${pid}','${name}','${i<2||i>=5&&i<16?'Titular':'Suplente'}','${i<5?0:i<14?45:i<16?90:i<23?45:45}');`);if(i>=5)await exec(`insert into partido_convocados values('${alSalam}','${pid}','${name}')`);if(i>=5&&i<16)await exec(`insert into partido_alineacion_slots values('${alSalam}','${pid}','${name}','stats',${i-5})`);}
 // 18 x45 + 2 x90 = 990.
 await exec(read('supabase_match_participation_roles_v1_preflight.sql'));
 const snapshot=await query(`select to_jsonb(s) as row from partido_estadisticas_jugador s where partido_id='${alSalam}' order by jugador_id`);
 await exec(read('supabase_al_salam_roles_repair_v1.sql'));
 await exec(read('supabase_al_salam_roles_repair_v1_verify.sql'));
 const repaired=await query(`select to_jsonb(s) as row from partido_estadisticas_jugador s where partido_id='${alSalam}' order by jugador_id`);
 assert.deepEqual(repaired,snapshot.map(({row},i)=>({row:i<5?{...row,role:'Fuera'}:row})));
 await exec(`update partido_estadisticas_jugador set yellow_count=2 where partido_id='${alSalam}' and jugador_id='${id(100)}'`);
 await assert.rejects(exec(read('supabase_al_salam_roles_repair_v1_rollback.sql')));await exec('rollback');
 await exec(`update partido_estadisticas_jugador set yellow_count=0 where partido_id='${alSalam}' and jugador_id='${id(100)}'`);
 await exec(read('supabase_al_salam_roles_repair_v1_rollback.sql'));assert.deepEqual(await query(`select to_jsonb(s) as row from partido_estadisticas_jugador s where partido_id='${alSalam}' order by jugador_id`),snapshot);
 await exec(`insert into partido_eventos_sustitucion values('${alSalam}','${id(100)}','${id(105)}')`);
 await assert.rejects(exec(read('supabase_al_salam_roles_repair_v1.sql')));await exec('rollback');assert.deepEqual(await query(`select to_jsonb(s) as row from partido_estadisticas_jugador s where partido_id='${alSalam}' order by jugador_id`),snapshot);
 console.log('PostgreSQL: repository legacy RPC bodies, ACL/OID, CTS checks, omitted player, zero-minute entry, pending, bench card, both rollbacks and Al-Salam repair OK');
} catch(error) { console.error(error.message,error.code,error.where);process.exitCode=1; }
finally {await db.close();}
