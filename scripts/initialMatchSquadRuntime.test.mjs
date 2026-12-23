import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, transformWithEsbuild } from 'vite';

const chrome = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].filter(Boolean).find(existsSync);
assert.ok(chrome);
const entry = 'initial-squad-fixture.jsx';
const fixture = `
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {createInitialSquad,editInitialSquad,initialSquadRows,initialSquadSnapshot,initialSquadVersion} from '/src/utils/initialMatchSquad.js';
import {calculateStatsCallupCounts} from '/src/utils/statsCallup.js';
import {getFormationCoordinatesForSavedLineup,getFormationSlotsForSavedLineup} from '/src/utils/formationSlotCoordinates.js';
import Pitch from '/src/components/tactical/MobileEditableTacticalPitch.jsx';
import LineupPrintSheet from '/src/components/print/LineupPrintSheet.jsx';
const players=Array.from({length:25},(_,i)=>({id:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),name:i===1?'Madi':'Jugador '+(i+1),number:i+1}));
let persisted={lineupSlots:{stats:players.slice(0,11).map((p,slot)=>({slot,jugadorId:p.id,playerName:p.name}))},statsCalledPlayers:players.slice(0,21).map(p=>p.name),statsCalledPlayerIds:Object.fromEntries(players.map(p=>[p.name,p.id])),system:'4-4-2',captain:null};
let root, current, saved, selectedSystem, selectedCaptain;
function Fixture(){
 const [state,setState]=useState(()=>createInitialSquad({match:persisted,players}));
 const [selected,setSelected]=useState(null), [system,setSystem]=useState(persisted.system),[captain,setCaptain]=useState(persisted.captain),[print,setPrint]=useState(false);
 current=state;selectedSystem=system;selectedCaptain=captain;
 const rows=initialSquadRows(state), counts=calculateStatsCallupCounts(rows);
 const move=(player,role,slot)=>{setState(s=>editInitialSquad(s,player,role,slot));setSelected(null);};
 const save=()=>{saved=initialSquadSnapshot(state,'fixture',system);const called=saved.p_squad.filter(p=>p.role!=='Fuera');persisted={lineupSlots:{stats:saved.p_slots},statsCalledPlayers:called.map(p=>p.player_name),statsCalledPlayerIds:Object.fromEntries(called.map(p=>[p.player_name,p.jugador_id])),system,captain};};
 const slots=getFormationSlotsForSavedLineup(system).map((slot,i)=>({...slot,id:'slot'+i,role:slot.label,playerKey:state.lineup[i]?.playerId||'',name:state.lineup[i]?.playerName||'',number:players.find(p=>p.id===state.lineup[i]?.playerId)?.number,participant:state.lineup[i]}));
 if(print||new URLSearchParams(location.search).has('print'))return <LineupPrintSheet match={{isHome:true,homeTeam:'Al-Madina SC Sub-23',opponent:'Prueba sintética'}} starters={state.lineup.map(p=>({...players.find(row=>row.id===p?.playerId),isCaptain:p?.playerId===captain}))} bench={rows.filter(r=>r.status==='Suplente').map(r=>r.player)} coordinates={getFormationCoordinatesForSavedLineup(system)} system={system}/>;
 return <main><h1>XI inicial · prueba 11 + 10</h1><p id="counts">{counts.called}/{counts.starters}/{counts.substitutes}/{counts.outside}</p>
 <label>Sistema <select id="system" value={system} onChange={e=>setSystem(e.target.value)}><option>4-4-2</option><option>4-3-3</option></select></label>
 <label>Capitán <select id="captain" value={captain||''} onChange={e=>setCaptain(e.target.value)}><option value="">Automático</option>{rows.filter(r=>r.status==='Titular').map(r=><option key={r.player.id} value={r.player.id}>{r.player.name}</option>)}</select></label>
 <button id="save" disabled={counts.starters!==11} onClick={save}>Guardar</button><button id="print" onClick={()=>setPrint(true)}>PDF</button>
 <div className="layout"><Pitch system={system} slots={slots} selectedPlayerKey={selected?.playerId||selected?.id||''} selectedPlayerName={selected?.playerName||selected?.name||''} onSelectPlayer={slot=>setSelected(slot.participant)} onSelectTarget={(_,i)=>move(selected,'Titular',i)} onCancelSelection={()=>setSelected(null)} onMovePlayer={(s,_,i)=>move(s.participant,'Titular',i)}/>
 <aside>{['Titular','Suplente','Fuera'].map(role=><section key={role} data-role={role}><h3>{role}</h3>{rows.filter(r=>r.status===role).map(({player})=><div key={player.id} data-player={player.id}><button onClick={()=>setSelected(player)}>{player.name}</button><select value={role} onChange={e=>move(player,e.target.value)}><option>Titular</option><option>Suplente</option><option>Fuera</option></select></div>)}</section>)}</aside></div></main>;
}
const mount=()=>{root=createRoot(document.getElementById('app'));root.render(<Fixture/>);};
const wait=()=>new Promise(r=>setTimeout(r,40));
const click=async selector=>{const el=document.querySelector(selector);if(!el)throw Error(selector);el.click();await wait();};
const change=async(selector,value)=>{const el=document.querySelector(selector);if(!el)throw Error(selector);Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(el,value);el.dispatchEvent(new Event('change',{bubbles:true}));await wait();};
const playerSelector=i=>'[data-player="'+players[i].id+'"]';
const check=(counts)=>{if(document.querySelector('#counts').textContent!==counts)throw Error('Contadores '+document.querySelector('#counts').textContent); const ids=current.lineup.filter(Boolean).map(p=>p.playerId);if(new Set(ids).size!==ids.length)throw Error('Duplicidad');if(document.querySelectorAll('[data-player]').length!==25)throw Error('Convocatoria duplicada');};
async function test(){
 mount();await wait();check('21/11/10/4');
 await change(playerSelector(1)+' select','Suplente');check('21/10/11/4');
 if(!document.querySelector('#save').disabled)throw Error('Confirmación incompleta');
 await click(playerSelector(11)+' button');await click('[data-mobile-slot-index="1"]');check('21/11/10/4');
 await click(playerSelector(12)+' button');await click('[data-mobile-slot-index="2"]');check('21/11/10/4');
 await click('[data-mobile-slot-index="0"]');await click('[data-mobile-slot-index="3"]');check('21/11/10/4');
 await click('[data-mobile-slot-index="3"]');await click('[data-mobile-slot-index="4"]');check('21/11/10/4');
 await change(playerSelector(2)+' select','Fuera');check('20/11/9/5');
 await change(playerSelector(23)+' select','Suplente');check('21/11/10/4');
 await change('#system','4-3-3');await change('#captain',players[11].id);await click('#save');
 if(!saved||saved.p_slots.length!==11||saved.p_stats_system!=='4-3-3'||selectedCaptain!==players[11].id)throw Error('Guardado');
 const before=initialSquadVersion(current);root.unmount();mount();await wait();check('21/11/10/4');if(initialSquadVersion(current)!==before||selectedSystem!=='4-3-3'||selectedCaptain!==players[11].id)throw Error('Reapertura');
 await click('#print');if(document.querySelectorAll('.print-player-slot').length!==11)throw Error('Impresión');
 document.getElementById('result').textContent='initial-squad-ok';
}
if(new URLSearchParams(location.search).has('test'))test().catch(error=>document.getElementById('result').textContent=error.message);else mount();
`;
const bundle = await build({configFile:false,base:'./',esbuild:{jsx:'automatic'},logLevel:'error',build:{write:false,cssCodeSplit:false,rollupOptions:{input:entry,output:{format:'iife',inlineDynamicImports:true}}},plugins:[{name:'fixture',resolveId(id){return id===entry?'\0'+entry:null;},async load(id){return id==='\0'+entry?(await transformWithEsbuild(fixture,entry,{loader:'jsx',jsx:'automatic'})).code:null;}}]});
const dir=mkdtempSync(path.join(tmpdir(),'nexo-initial-squad-'));
const artifacts=path.resolve('artifacts/initial-match-squad');
mkdirSync(artifacts,{recursive:true});
for(const file of bundle.output){const filename=path.join(dir,file.fileName);mkdirSync(path.dirname(filename),{recursive:true});writeFileSync(filename,file.type==='asset'?file.source:file.code);}
const tags=bundle.output.flatMap(file=>file.type==='chunk'&&file.isEntry?`<script defer src="${file.fileName}"></script>`:[]);
const html=path.join(dir,'fixture.html');
const printCss=readFileSync('src/styles/print.css','utf8');
const appCss=readFileSync('src/index.css','utf8');
writeFileSync(html,`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${appCss}\n${printCss}\nbody{font-family:Arial;background:#091428;color:white;margin:8px}.layout{display:grid;grid-template-columns: minmax(0,460px) minmax(0,1fr);gap:10px}.mobile-edit-tactical-surface{display:block!important}.mobile-edit-pitch{position:relative;min-height:500px;background:#173c26}.mobile-edit-pitch-slot{position:absolute;transform:translate(-50%,-50%);background:#193149;color:white;border:1px solid #728aa3;border-radius:6px;padding:3px;display:grid;gap:2px}.mobile-edit-pitch-slot span{font-size:11px}.layout aside{max-height:620px;overflow:auto}.layout aside div{display:flex;justify-content:space-between;padding:3px}select,button{padding:4px}#result{display:none}@page{size:A4;margin:0}@media print{body{margin:0;background:white}}</style><p id="result">pendiente</p><div id="app"></div>${tags.join('')}`);
const args=['--headless=new','--disable-gpu','--no-sandbox','--disable-extensions','--virtual-time-budget=15000','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost','--no-pdf-header-footer'];
const url=pathToFileURL(html).href;
const run=extra=>execFileSync(chrome,[...args,...extra],{windowsHide:true,timeout:50000,encoding:'utf8',stdio:['ignore','pipe','ignore']});
const dom=run(['--dump-dom',url+'?test=1']);
assert.equal(dom.match(/<p id="result">([^<]+)<\/p>/)?.[1],'initial-squad-ok');
// El gesto real de arrastre usa los eventos de puntero del componente de campo.
const profile=path.join(dir,'chrome-profile');
const browser=spawn(chrome,['--headless=new','--disable-gpu','--no-sandbox','--disable-extensions',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost','--window-size=1100,900',
  '--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:'ignore'});
let socket;
try {
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  let port;
  for(let i=0;i<100&&!port;i++){try{port=readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];}catch{await sleep(100);}}
  assert.ok(port);
  const targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  socket=new WebSocket(targets.find(target=>target.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
  let sequence=0;
  const pending=new Map();
  socket.addEventListener('message',event=>{const message=JSON.parse(event.data),callback=pending.get(message.id);if(callback){pending.delete(message.id);callback(message);}});
  const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,message=>message.error?reject(Error(JSON.stringify(message.error))):resolve(message.result));socket.send(JSON.stringify({id,method,params}));});
  const evaluate=async(expression)=>(await send('Runtime.evaluate',{expression,returnByValue:true})).result.value;
  await send('Page.enable');await send('Page.navigate',{url});
  for(let i=0;i<100;i++){if(await evaluate('!!document.querySelector("[data-mobile-slot-index]")'))break;await sleep(100);}
  const positions=await evaluate(`[1,2].map(i=>{const node=document.querySelector('[data-mobile-slot-index="'+i+'"]');const r=node.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,name:node.querySelector('.mobile-edit-pitch-name').textContent}})`);
  const [from,to]=positions;
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:from.x,y:from.y});
  await send('Input.dispatchMouseEvent',{type:'mousePressed',x:from.x,y:from.y,button:'left',buttons:1,clickCount:1});
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:(from.x+to.x)/2,y:(from.y+to.y)/2,button:'left',buttons:1});
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:to.x,y:to.y,button:'left',buttons:1});
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:to.x,y:to.y,button:'left',clickCount:1});
  await sleep(100);
  assert.deepEqual(await evaluate(`[1,2].map(i=>document.querySelector('[data-mobile-slot-index="'+i+'"] .mobile-edit-pitch-name').textContent)`),[to.name,from.name]);
  assert.equal(await evaluate('document.querySelector("#counts").textContent'),'21/11/10/4');
} finally {socket?.close();browser.kill();}
run(['--window-size=1100,900',`--screenshot=${path.join(artifacts,'editor-demo.png')}`,url]);
run([`--print-to-pdf=${path.join(artifacts,'alineacion-demo.pdf')}`,url+'?test=1']);
assert.equal(readFileSync(path.join(artifacts,'alineacion-demo.pdf')).subarray(0,4).toString(),'%PDF');
console.log('Navegador: 11+10, banquillo, sustitución de preparación, intercambio, convocatoria, sistema, capitán, recarga simulada y PDF.');
