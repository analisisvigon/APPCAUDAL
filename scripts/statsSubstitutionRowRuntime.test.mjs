import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, transformWithEsbuild } from 'vite';

const source = readFileSync('src/App.jsx', 'utf8');
const handlers = source.slice(source.indexOf('  const getStatsSubstitutionEvents ='), source.indexOf('  const getStatsPlayerVisualEvents ='));
assert.ok(handlers.includes('renderStatsSubstitutionAction'));
assert.equal((source.match(/\{renderStatsSubstitutionAction\(player.name\)\}/g) || []).length, 2);
const entry = 'stats-substitution-row-fixture.jsx';
const fixture = `
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {projectSubstitutionMinutes,sortSubstitutionEvents} from '/src/utils/matchSubstitutions.js';
import {MATCH_INCIDENT_TYPES,getMatchIncidents,parseIncidentMinute,validateMatchIncidents,getMatchDismissals} from '/src/utils/matchIncidents.js';
import '/src/index.css';
const players = Array.from({length:21},(_,i)=>({id:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),name:i===11?'Madi':'Jugador '+(i+1)}));
let persisted=[], counter=0;
let persistedStats=Object.fromEntries(players.map(p=>[p.name,{jugadorId:p.id,incidentMinutes:null}]));
persistedStats[players[3].name].yellowCount=1;
const initialPlayers=players.slice(0,11).map(p=>({playerId:p.id,playerName:p.name}));
const getStatsPlayerId=name=>players.find(p=>p.name===name)?.id||'';
const getStatsCalledPlayerNames=()=>players.map(p=>p.name);
const getMatchInitialTacticalSlots=()=>initialPlayers.map(p=>({...p,jugadorId:p.playerId}));
const getMatchDurationMinutes=()=>90;
const canEditSelectedMatchSubstitutions=()=>true;
const safeObject=v=>v||{};
const normalizePlayerIdentityName=v=>v;
const isUuid=v=>Boolean(v);
const displayPlayerName=p=>p.name;
const persistAutomaticSubstitutionSnapshot=async()=>{};
const rebuildTacticalSnapshotAfterSubstitutionRemoval=async()=>{};
window.confirm=()=>true;
const supabase={rpc:async(name,args)=>{
  if(name==='mutate_match_incident_atomic'){
    const p=players.find(p=>p.id===args.p_jugador_id);
    if(JSON.stringify(getMatchIncidents(persistedStats[p.name]))!==JSON.stringify(args.p_expected))return {error:Error('Conflict')};
    const incidents=args.p_incidents;
    const candidate={...persistedStats,[p.name]:{...persistedStats[p.name],incidentMinutes:incidents,yellowCount:Number('yellow1' in incidents)+Number('yellow2' in incidents),red:'red' in incidents||'yellow2' in incidents,injured:'injury' in incidents}};
    const projection=projectSubstitutionMinutes({initialPlayers,events:persisted,dismissals:getMatchDismissals(candidate),duration:90});
    if(!projection.valid)return {error:Error(projection.errors.join(' '))};
    persistedStats=candidate;return {error:null};
  }
  if(name!=='mutate_match_substitution_atomic')throw Error(name);
  const updated=persisted.filter(e=>e.id!==args.p_event_id);
  if(args.p_operation!=='delete'){
    const e=args.p_event;
    updated.push({id:args.p_event_id||'event-'+(++counter),minute:e.minute,eventOrder:e.event_order,outgoingPlayerId:e.outgoing_jugador_id,incomingPlayerId:e.incoming_jugador_id,outgoingNameSnapshot:players.find(p=>p.id===e.outgoing_jugador_id).name,incomingNameSnapshot:players.find(p=>p.id===e.incoming_jugador_id).name,reason:e.reason});
  }
  const projected=projectSubstitutionMinutes({initialPlayers,events:updated,duration:90});
  if(!projected.valid)return {error:Error(projected.errors.join(' '))};
  persisted=updated;return {error:null};
}};
function Fixture(){
 const [statsSubstitutionEditor,setStatsSubstitutionEditor]=useState(null);
 const [statsSubstitutionSaving,setStatsSubstitutionSaving]=useState(false);
 const [statsIncidentEditor,setStatsIncidentEditor]=useState(null);
 const [statsIncidentSaving,setStatsIncidentSaving]=useState(false);
 const [events,setEvents]=useState([...persisted]);
 const [stats,setStats]=useState({...persistedStats});
 const [error,setStatsError]=useState('');
 const [status,setStatsSaveStatus]=useState('');
 const selectedMatch={id:'match',substitutionEventsLoaded:true,statsPlayerData:stats};
 const getStatsSubstitutionSequence=()=>({valid:true,events:sortSubstitutionEvents(events),errors:[]});
 const loadMatchStatsData=async()=>{setEvents([...persisted]);setStats({...persistedStats});return selectedMatch;};
 ${handlers}
 const projection=projectSubstitutionMinutes({initialPlayers,events,dismissals:getMatchDismissals(stats),duration:90});
 return <main className="p-3"><div style={{height:500}}/><div>{renderStatsSubstitutionEditor()}</div><div id="scroll" className="overflow-auto"><table className="w-full min-w-[980px]"><tbody>{players.map(p=><React.Fragment key={p.id}><tr data-player={p.id}><td>{p.name}</td><td className="minutes">{projection.minutesByPlayer[p.id]||0}</td><td>{renderStatsSubstitutionAction(p.name)}</td><td>{renderStatsIncidentAction(p.name,'yellow1')}{renderStatsIncidentAction(p.name,'yellow2')}</td><td>{renderStatsIncidentAction(p.name,'red')}</td><td>{renderStatsIncidentAction(p.name,'injury')}</td></tr>{renderStatsIncidentRow(p.name,6)}</React.Fragment>)}</tbody></table></div><div id="timeline">{events.length}</div><p>{error||status}</p></main>;
}
const wait=()=>new Promise(r=>setTimeout(r,60));
const row=i=>document.querySelector('[data-player="'+players[i].id+'"]');
const form=()=>document.querySelector('[data-testid="stats-substitution-row-editor"]');
const button=(scope,label)=>[...scope.querySelectorAll('button')].find(b=>b.textContent.trim()===label);
const check=(condition,message)=>{if(!condition)throw Error(message);};
const click=async(scope,label)=>{const b=button(scope,label);check(b&&!b.disabled,'Button: '+label);b.click();await wait();};
const change=async(el,value)=>{const proto=el.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,value);el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));await wait();};
const minute=()=>form().querySelector('input');
const incoming=()=>form().querySelector('select');
const select=async i=>change(incoming(),players[i].id);
async function test(){
 const root=createRoot(document.getElementById('app'));root.render(<Fixture/>);await wait();
 const scroller=document.getElementById('scroll');
 row(0).scrollIntoView();scroller.scrollLeft=200;const y=scrollY,x=scroller.scrollLeft;
 const width=row(0).children[2].getBoundingClientRect().width;
 await click(row(0),'Cambio');check(row(0).contains(form()),'Inline editor missing');
 check(scrollY===y&&scroller.scrollLeft===x,'Scroll changed');
 check(Math.abs(row(0).children[2].getBoundingClientRect().width-width)<2,'Column shifted');
 check(form().textContent.includes('Jugador 1'),'Outgoing player missing');
 await change(minute(),'65');await select(11);await change(minute(),'66');
 check(incoming().value===players[11].id,'Valid selection lost');
 await change(minute(),'');check(button(form(),'Guardar cambio').disabled,'Invalid minute');
 await change(minute(),'65');await click(form(),'Guardar cambio');
 check(row(0).textContent.includes("65'")&&row(0).textContent.includes('Madi'),'Summary missing');
 check(row(0).querySelector('.minutes').textContent==='65'&&row(11).querySelector('.minutes').textContent==='25','Minutes wrong');
 await click(row(1),'Cambio');await change(minute(),'60');await select(11);await change(minute(),'65');
 check(button(form(),'Guardar cambio').disabled&&form().querySelector('[role=alert]'),'Invalid reserve not flagged');
 await select(12);await click(form(),'Guardar cambio');
 await click(row(11),'Cambio');await change(minute(),'64');await select(13);
 check(button(form(),'Guardar cambio').disabled,'Substitute before entry');
 await change(minute(),'75');await click(form(),'Guardar cambio');
 check(row(11).querySelector('.minutes').textContent==='10','Chained minutes');
 await click(row(11),'Editar');await change(minute(),'80');await click(form(),'Guardar cambio');
 check(row(11).querySelector('.minutes').textContent==='15','Edit minutes');
 await click(row(11),'Eliminar');check(row(11).querySelector('.minutes').textContent==='25','Delete minutes');
 await click(row(2),'Cambio');await click(form(),'Cancelar');check(!form(),'Cancel failed');
 await click(document.querySelector('[data-testid="stats-substitution-editor"]'),'+ Añadir cambio');
 check(document.querySelector('[data-testid="stats-substitution-editor"] select'),'General alternative');
 check(document.getElementById('timeline').textContent==='2','Timeline not synchronized');
 await click(document.querySelector('[data-testid="stats-substitution-editor"]'),'Cancelar');
 const incidentForm=()=>document.querySelector('[data-testid="stats-incident-row-editor"]');
 const openIncident=async(i,kind)=>{
   const label=MATCH_INCIDENT_TYPES[kind].label;
   const trigger=[...row(i).querySelectorAll('button')].find(b=>b.getAttribute('aria-label')?.startsWith(label+' '));
   check(trigger&&!trigger.disabled,'Incident trigger '+kind);trigger.click();await wait();
   check(row(i).nextElementSibling.contains(incidentForm()),'Incident is outside row');
 };
 const record=async(i,kind,value)=>{await openIncident(i,kind);await change(incidentForm().querySelector('input'),value);await click(incidentForm(),'Guardar');};
 check(row(3).textContent.includes('Sin minuto registrado'),'Legacy incident missing');
 await record(3,'yellow1','45+2');check(row(3).textContent.includes('45+2'),'Stoppage minute lost');
 await record(3,'yellow2','65');check(row(3).querySelector('.minutes').textContent==='65','Second-yellow minutes wrong');
 await record(4,'red','70');check(row(4).querySelector('.minutes').textContent==='70','Red minutes wrong');
 await record(20,'red','40');check(row(20).querySelector('.minutes').textContent==='0','Bench red');
 await record(5,'injury','90+4');check(row(5).querySelector('.minutes').textContent==='90','Injury cut minutes');
 await openIncident(4,'red');await click(incidentForm(),'Eliminar');check(row(4).querySelector('.minutes').textContent==='90','Red removal');
 await openIncident(3,'yellow1');await change(incidentForm().querySelector('input'),'80');await click(incidentForm(),'Guardar');
 check(incidentForm().querySelector('[role=alert]'),'Card chronology not validated');await click(incidentForm(),'Cancelar');
 root.render(<Fixture key="reload"/>);await wait();
 check(row(3).textContent.includes('45+2')&&row(3).textContent.includes("65'"),'Incident reload');
 check(row(5).textContent.includes('90+4'),'Injury reload');
 document.getElementById('result').textContent='ok';
}
test().catch(e=>document.getElementById('result').textContent=e.message);
`;
const chrome = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].filter(Boolean).find(existsSync);
assert.ok(chrome);
const bundle = await build({configFile:false,base:'./',logLevel:'error',build:{write:false,cssCodeSplit:false,rollupOptions:{input:entry,output:{format:'iife',inlineDynamicImports:true}}},plugins:[{name:'fixture',resolveId(id){return id===entry?'\0'+entry:null;},async load(id){return id==='\0'+entry?(await transformWithEsbuild(fixture,entry,{loader:'jsx',jsx:'automatic'})).code:null;}}]});
const dir=mkdtempSync(path.join(tmpdir(),'nexo-stats-substitutions-'));
for(const file of bundle.output){
  const filename=path.join(dir,file.fileName);
  mkdirSync(path.dirname(filename),{recursive:true});
  writeFileSync(filename,file.type==='asset'?file.source:file.code);
}
const tags=bundle.output.map(file=>file.type==='asset'&&file.fileName.endsWith('.css')?'<link rel="stylesheet" href="'+file.fileName+'">':file.type==='chunk'&&file.isEntry?'<script defer src="'+file.fileName+'"></script>':'').join('');
const html=path.join(dir,'fixture.html');
writeFileSync(html,'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><p id="result">pending</p><div id="app"></div>'+tags);
for(const width of [1440,390]){
  const dom=execFileSync(chrome,['--headless=new','--disable-gpu','--no-sandbox','--disable-extensions','--virtual-time-budget=12000','--window-size='+width+',900','--dump-dom',pathToFileURL(html).href],{encoding:'utf8',timeout:45000,windowsHide:true,stdio:['ignore','pipe','ignore']});
  assert.equal(dom.match(/<p id="result">([^<]+)<\/p>/)?.[1],'ok','Viewport '+width);
}
console.log('Substitution and incident rows: desktop/mobile, scroll, same-minute chain, cards, injury, stoppage time, edit/delete, reload and minutes (mock RPC).');
