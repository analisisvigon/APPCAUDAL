import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// Optional local-only dependency (no changes to package.json or lockfile):
// npm install --prefix local-exports/incident-pg --no-package-lock --ignore-scripts @electric-sql/pglite@0.6.4
const { PGlite } = await import(process.env.PGLITE_MODULE || '../local-exports/incident-pg/node_modules/@electric-sql/pglite/dist/index.js');
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const db=await PGlite.create();
const run=sql=>db.exec(sql);
const query=async(sql,params=[]) => (await db.query(sql,params)).rows;
const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const expectedError=async(fn,code)=>{try{await fn();assert.fail('Expected '+code);}catch(e){assert.equal(e.code,code,e.message);}};
const fixture=read('scripts/security2a4.fixture.sql');
const base=read('supabase_multiclub_04c_staging_legacy_base.sql');
const core=read('supabase_club_core_31_canonical_substitutions.sql');
const security=read('supabase_security_hardening_2a_close.sql');
const lock=read('supabase_security_hardening_2a4.sql');
const capturedRpc=read('staging/metadata/04c/RPC_sustituciones_original.csv');
const capturedDefinitions=[...capturedRpc.matchAll(/"CREATE OR REPLACE FUNCTION public\.[\s\S]*?\$function\$\r?\n"/g)]
  .map(match=>match[0].slice(1,-1).replaceAll('""','"')+';');
assert.equal(capturedDefinitions.length,2);
const directCaptured=process.argv.includes('--captured-rpc');
const slice=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
const table=name=>{const start=base.indexOf('create table public."'+name+'" (');assert.ok(start>=0);return base.slice(start,base.indexOf('\n);',start)+3).split('\n').filter(line=>!line.includes(' FOREIGN KEY ')).join('\n').replace(/,\s*\n\);/,'\n);');};
try {
 console.log((await query('select version()'))[0].version);
 // Reuse the repository's CTS fixture and actual staged table definitions.
 await run(slice(fixture,'create role anon;','\\ir ../supabase_player_availability.sql'));
 await run('alter table public.jugadores add column name text; drop table public.partidos; drop table public.partido_eventos_gol;');
 await run(table('partidos'));await run(table('partido_estadisticas_jugador'));await run(table('partido_alineacion_slots'));
 await run(`create table public.partido_convocados(id uuid primary key default gen_random_uuid(),partido_id uuid,jugador_id uuid,player_name text,unique(partido_id,player_name));
 create table public.partido_eventos_gol(id uuid primary key default gen_random_uuid(),partido_id uuid,scorer_id uuid,assistant_id uuid,minute text);
 create function public.is_app_staff() returns boolean language sql stable as $$ select auth.uid() is not null $$;
 create function public.has_authorized_staff_scope() returns boolean language sql stable as $$ select exists(select 1 from public.club_memberships m where m.user_id=auth.uid() and m.is_active and m.role in ('owner','admin','staff')) $$;
 create function public.set_club_core_updated_at() returns trigger language plpgsql as $$ begin new.updated_at=now();return new;end $$;`);
 await run(slice(lock,'create function public.lock_availability_cts_2a4(', '-- Comparte la acreditaci'));
 await run(core);
 // The October catalog export contains both actual installed RPC bodies.
 for(const definition of capturedDefinitions)await run(definition);
 if(!directCaptured)await run(slice(security,'alter function public.mutate_match_substitution_atomic(text,uuid,uuid,jsonb,integer)','-- Mantiene el contrato JSON'));
 console.log(directCaptured?'RPC: captured production catalog definition':'RPC: captured production definition with repository CTS 2A wrapper');
 await run(slice(read('supabase_match_system_events.sql'),'create table if not exists public.partido_eventos_sistema','create index'));
 await run(slice(read('supabase_tactical_snapshots.sql'),'create table if not exists public.partido_snapshots_tacticos','create unique index'));
 await run('revoke all on function public.mutate_match_substitution_atomic(text,uuid,uuid,jsonb,integer) from public,anon;grant execute on function public.mutate_match_substitution_atomic(text,uuid,uuid,jsonb,integer) to authenticated,service_role;');
 await run(`alter table public.partido_estadisticas_jugador enable row level security; grant select,insert,update,delete on public.partido_estadisticas_jugador to authenticated;
 create policy fixture_stats on public.partido_estadisticas_jugador to authenticated using(public.can_read_match(partido_id)) with check(public.can_write_match(partido_id));
 alter table public.partido_eventos_gol enable row level security; grant select,insert,update on public.partido_eventos_gol to authenticated;
 create policy fixture_goals on public.partido_eventos_gol to authenticated using(public.can_read_match(partido_id)) with check(public.can_write_match(partido_id));
 insert into public.club_seasons values ('${id(1)}','${id(2)}','open',current_date-30,current_date+30),('${id(11)}','${id(2)}','closed',current_date-30,current_date+30);
 insert into public.club_team_seasons values ('${id(3)}','${id(1)}','${id(2)}','${id(4)}'),('${id(5)}','${id(1)}','${id(2)}','${id(6)}'),('${id(12)}','${id(11)}','${id(2)}','${id(4)}');
 insert into public.club_memberships values ('${id(7)}','${id(2)}','${id(8)}',true,'staff'),('${id(9)}','${id(2)}','${id(10)}',true,'owner');
 insert into public.club_team_season_permissions values ('${id(7)}','${id(2)}','${id(3)}');`);
 for(let i=101;i<=121;i++)await query('insert into public.jugadores(id,name) values($1,$2)',[id(i),'P'+i]);
 for(const [m,cts,day] of [[20,3,-2],[21,3,-2],[22,5,-2],[23,12,-2],[24,3,2],[25,3,-2]]){
   await query('insert into public.partidos(id,club_team_season_id,date,time,status) values($1,$2,current_date+$3::integer,\'12:00\',\'Previa\')',[id(m),id(cts),day]);
   for(let i=101;i<=121;i++){
     await query('insert into public.partido_convocados(partido_id,jugador_id,player_name) values($1,$2,$3)',[id(m),id(i),'P'+i]);
     await query('insert into public.partido_estadisticas_jugador(partido_id,jugador_id,player_name,role,minutes,yellow_count,yellow) values($1,$2,$3,$4,$5,$6,$7)',[id(m),id(i),'P'+i,i<=111?'Titular':'Suplente',i===101?'':i<=111?(m===25?'120':'90'):'0',i===103?1:0,i===103]);
     if(i<=111)await query('insert into public.partido_alineacion_slots(partido_id,scope,slot,jugador_id,player_name) values($1,\'stats\',$2,$3,$4)',[id(m),i-101,id(i),'P'+i]);
   }
 }
 await query('update public.partido_estadisticas_jugador set minutes=\'60\',replacement_name=\'P112\' where partido_id=$1 and jugador_id=$2',[id(21),id(101)]);
 await query('update public.partido_estadisticas_jugador set minutes=\'30\' where partido_id=$1 and jugador_id=$2',[id(21),id(112)]);
 await query('insert into public.partido_eventos_sistema(partido_id,minute,to_system) values($1,\'45+1\',\'4-3-3\')',[id(20)]);
 await query("insert into public.partido_snapshots_tacticos(id,partido_id,minute,system) values($1,$2,46,'4-3-3')",[id(900),id(20)]);
 await query("insert into public.partido_snapshot_tactico_slots(snapshot_id,slot,jugador_id,player_name_snapshot) values($1,0,$2,'P101')",[id(900),id(101)]);
 await query('insert into public.partido_eventos_gol(partido_id,scorer_id,minute) values($1,$2,\'45+3\')',[id(20),id(107)]);
 const rpcDef=async()=> (await query(`select pg_get_functiondef('public.mutate_match_substitution_atomic(text,uuid,uuid,jsonb,integer)'::regprocedure) as ddl,proacl::text acl from pg_proc where oid='public.mutate_match_substitution_atomic(text,uuid,uuid,jsonb,integer)'::regprocedure`))[0];
 const oldRpc=await rpcDef();
 const snapshot=async()=> (await query(`select (to_jsonb(s)-'incident_minutes'-'incident_minutes_before_dismissal') as row from public.partido_estadisticas_jugador s order by partido_id,jugador_id`));
 const protectedSnapshot=async()=>Promise.all([
   query("select to_jsonb(p)-'incident_projection_duration' as row from public.partidos p order by id"),
   query("select to_jsonb(s) as row from public.partido_alineacion_slots s order by id"),
   query("select to_jsonb(c) as row from public.partido_convocados c order by id"),
   query("select to_jsonb(g) as row from public.partido_eventos_gol g order by id"),
   query("select to_jsonb(e) as row from public.partido_eventos_sistema e order by id"),
   query("select to_jsonb(s) as row from public.partido_snapshots_tacticos s order by id"),
   query("select to_jsonb(s) as row from public.partido_snapshot_tactico_slots s order by snapshot_id,slot"),
   query("select to_jsonb(e) as row from public.partido_eventos_sustitucion e order by id"),
 ]);
 const initial=await snapshot();
 const initialProtected=await protectedSnapshot();
 await run(read('supabase_match_incidents_v1_preflight.sql'));
 await run(read('supabase_match_incidents_v1.sql'));
 await run(read('supabase_match_incidents_v1_verify.sql'));
 assert.deepEqual(await snapshot(),initial);
 assert.deepEqual(await protectedSnapshot(),initialProtected);
 await run(read('supabase_match_incidents_v1_rollback.sql'));
 assert.deepEqual(await rpcDef(),oldRpc);assert.deepEqual(await snapshot(),initial);
 assert.deepEqual(await protectedSnapshot(),initialProtected);
 console.log('Migration and clean rollback: exact original RPC, ACL and stats preserved');
 await run(read('supabase_match_incidents_v1.sql'));
 const auth=async(n)=>{await run('reset role');await query('select set_config(\'request.jwt.claim.sub\',$1,false)',[n?id(n):'']);if(n)await run('set role authenticated');};
 const incident=async(m,p,expected,next,duration=90)=>query('select public.mutate_match_incident_atomic($1,$2,$3::jsonb,$4::jsonb,$5) as data',[id(m),id(p),JSON.stringify(expected),JSON.stringify(next),duration]);
 const sub=async(m,out,inside,min,order=0,duration=90)=>query('select public.mutate_match_substitution_atomic(\'create\',$1,null,$2::jsonb,$3) as data',[id(m),JSON.stringify({minute:min,event_order:order,outgoing_jugador_id:id(out),incoming_jugador_id:id(inside)}),duration]);
 const stats=async(m,p)=> (await query('select minutes,yellow_count,red,injured,incident_minutes,incident_minutes_before_dismissal from public.partido_estadisticas_jugador where partido_id=$1 and jugador_id=$2',[id(m),id(p)]))[0];
 assert.deepEqual((await query("select public.match_incident_order_v1('45+2',90) a,public.match_incident_order_v1('46',90) b,public.match_incident_order_v1('90+4',90) c,public.match_incident_order_v1('105+1',120) d"))[0],{a:4502,b:4600,c:9004,d:10501});
 await expectedError(()=>query("select public.match_incident_order_v1('46+1',90)"),'22023');
 await auth(8);
 await expectedError(()=>incident(22,101,{}, {yellow1:'10'}),'42501');
 await expectedError(()=>incident(23,101,{}, {yellow1:'10'}),'42501');
 await expectedError(()=>incident(24,101,{}, {yellow1:'10'}),'23514');
 await expectedError(()=>incident(20,101,{}, {yellow1:'10'},120),'PT409');
 await incident(20,103,{yellow1:null},{yellow1:'45+2'});
 assert.equal((await stats(20,103)).yellow_count,1);
 await incident(20,103,{yellow1:'45+2'},{yellow1:'45+2',yellow2:'65'});
 assert.equal((await stats(20,103)).minutes,'65');assert.equal((await stats(20,103)).red,true);
 await expectedError(()=>incident(20,103,{yellow1:'45+2'},{yellow1:'46'}),'PT409');
 await incident(20,103,{yellow1:'45+2',yellow2:'65'},{yellow1:'45+2'});assert.equal((await stats(20,103)).minutes,'90');
 await incident(20,101,{}, {red:'60'});assert.equal((await stats(20,101)).minutes,'60');
 await incident(20,101,{red:'60'}, {red:'75'});assert.equal((await stats(20,101)).minutes,'75');
 await incident(20,101,{red:'75'}, {});assert.equal((await stats(20,101)).minutes,'');
 await expectedError(()=>incident(20,107,{}, {red:'45+2'}),'23514');
 await incident(20,107,{}, {red:'45+4'});assert.equal((await stats(20,107)).minutes,'45');
 await expectedError(()=>query("insert into public.partido_eventos_gol(partido_id,scorer_id,minute) values($1,$2,'46')",[id(20),id(107)]),'23514');
 await incident(20,107,{red:'45+4'}, {});assert.equal((await stats(20,107)).minutes,'90');
 await incident(20,121,{}, {red:'45+2'});assert.equal((await stats(20,121)).minutes,'0');
 await expectedError(()=>sub(20,102,121,46),'23514');
 const firstSub=(await sub(20,102,112,65))[0].data.event;
 await sub(20,105,113,65,1);
 await incident(20,102,{}, {red:'65'});assert.equal((await stats(20,102)).minutes,'65');
 await incident(20,112,{}, {red:'65'});assert.equal((await stats(20,112)).minutes,'0');
 await incident(20,112,{red:'65'}, {red:'75'});assert.equal((await stats(20,112)).minutes,'10');
 // Real substitution RPC recalculates the baseline, then reapplies the red.
 const moved=(await query("select public.mutate_match_substitution_atomic('update',$1,$2,$3::jsonb,null) as data",
   [id(20),firstSub.id,JSON.stringify({minute:60,event_order:0,outgoing_jugador_id:id(102),incoming_jugador_id:id(112)})]))[0].data;
 assert.equal(moved.minutes.find(row=>row.jugador_id===id(112)).minutes,15);
 assert.equal((await stats(20,112)).minutes,'15');
 await incident(20,112,{red:'75'}, {});assert.equal((await stats(20,112)).minutes,'30');
 await incident(20,104,{}, {injury:'90+4'});assert.equal((await stats(20,104)).minutes,'90');
 await expectedError(()=>query('update public.partido_estadisticas_jugador set injured=false where partido_id=$1 and jugador_id=$2',[id(20),id(104)]),'PT409');
 await query('update public.partido_estadisticas_jugador set rating=\'8\' where partido_id=$1 and jugador_id=$2',[id(20),id(104)]);
 // Same UPSERT shape as the existing individual-performance rating writer.
 await query("insert into public.partido_estadisticas_jugador(partido_id,jugador_id,player_name,role,minutes,yellow,yellow_count,red,injured,rating,replacement_name) values($1,$2,'P104','Titular','90',false,0,false,true,'9','') on conflict(partido_id,player_name) do update set minutes=excluded.minutes,yellow=excluded.yellow,yellow_count=excluded.yellow_count,red=excluded.red,injured=excluded.injured,rating=excluded.rating,replacement_name=excluded.replacement_name",[id(20),id(104)]);
 await incident(21,112,{}, {red:'80'});assert.equal((await stats(21,112)).minutes,'20');
 await incident(21,112,{red:'80'}, {});assert.equal((await stats(21,112)).minutes,'30');
 await incident(25,101,{}, {red:'105+1'},120);assert.equal((await stats(25,101)).minutes,'105');
 await incident(25,101,{red:'105+1'}, {},120);assert.equal((await stats(25,101)).minutes,'');
 const defaultDuration=(await sub(25,102,112,100,0,null))[0].data.duration;assert.equal(defaultDuration,120);
 await auth(10);await incident(22,101,{}, {yellow1:'10'});await expectedError(()=>incident(23,101,{}, {yellow1:'10'}),'42501');
 await auth(null);
 const fullSnapshot=async()=>Promise.all([query('select to_jsonb(s) row from public.partido_estadisticas_jugador s order by partido_id,jugador_id'),query('select to_jsonb(p) row from public.partidos p order by id'),protectedSnapshot()]);
 const nonempty=await fullSnapshot();await expectedError(()=>run(read('supabase_match_incidents_v1_rollback.sql')),'PT409');await run('rollback');assert.deepEqual(await fullSnapshot(),nonempty);
 console.log('Actual PL/pgSQL: OWNER/STAFF, CTS/closed season, dates, duration, PT409, legacy, red edit/delete, substitutes, injury, rating compatibility and guarded rollback OK');
 const dated=await query("select s.partido_id,s.jugador_id,s.incident_minutes,p.incident_projection_duration from public.partido_estadisticas_jugador s join public.partidos p on p.id=s.partido_id where exists(select 1 from jsonb_each(coalesce(s.incident_minutes,'{}'::jsonb)) e where jsonb_typeof(e.value)='string')");
 await auth(10);
 for(const row of dated) await query('select public.mutate_match_incident_atomic($1,$2,$3::jsonb,$4::jsonb,$5)',[
   row.partido_id,row.jugador_id,JSON.stringify(row.incident_minutes),JSON.stringify(Object.fromEntries(Object.entries(row.incident_minutes).filter(([,v])=>v===null))),row.incident_projection_duration]);
 await auth(null);
 const finalStats=await snapshot();const finalProtected=await protectedSnapshot();
 await run(read('supabase_match_incidents_v1_rollback.sql'));
 assert.deepEqual(await rpcDef(),oldRpc);assert.deepEqual(await snapshot(),finalStats);assert.deepEqual(await protectedSnapshot(),finalProtected);
 console.log('Rollback after explicit deletion of all dated incidents: remaining data and exact original RPC preserved');
} finally {await db.close();}
