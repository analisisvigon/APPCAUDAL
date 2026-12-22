import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';
import { agendaDays, agendaMicrocycles, buildAgendaEvents } from '../src/utils/teamAgenda.js';
import { calendarMonthDays, calendarWeekDays } from '../src/utils/teamCalendar.js';
import { agendaPrintHtml } from '../src/utils/teamAgendaPrint.js';

const chrome = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/chromium'].filter(Boolean).find(existsSync);
assert.ok(chrome, 'Chrome o Edge requerido');
const context = { id: 'demo-cts', team_name: 'NEXO FC · Demo', team_code: 'Primer equipo',
  label: '2026/27', status: 'open', starts_on: '2026-07-01', ends_on: '2027-06-30' };
const crest = 'data:image/png;base64,' + readFileSync('public/branding/nexo-symbol-dark.png').toString('base64');
const sessions = [
  { id: 's1', club_team_season_id: context.id, session_date: '2026-12-17', starts_at: '10:00', session_number: 41, planning_state: 'confirmed', realized_at: '2026-12-17T13:00:00Z', mc_number: 18, morphology_pattern: 'MD-3', location: 'Campo deportivo' },
  { id: 's2', club_team_season_id: context.id, session_date: '2026-12-18', starts_at: '16:00', session_number: 42, planning_state: 'confirmed', mc_number: 18, morphology_pattern: 'MD-2', location: 'Campo de entrenamiento' },
  { id: 's3', club_team_season_id: context.id, session_date: '2026-12-19', starts_at: '10:30', session_number: 43, planning_state: 'confirmed', mc_number: 18, morphology_pattern: 'MD-1' },
  { id: 's4', club_team_season_id: context.id, session_date: '2026-12-21', starts_at: '', planning_state: 'draft', mc_number: 18, morphology_pattern: 'MD+1' },
  { id: 's5', club_team_season_id: context.id, session_date: '2026-12-23', starts_at: '11:00', planning_state: 'draft', mc_number: 19, morphology_pattern: 'MD-2' },
  { id: 's6', club_team_season_id: context.id, session_date: '2026-12-29', starts_at: '11:00', planning_state: 'draft', mc_number: 20 },
  { id: 's7', club_team_season_id: context.id, session_date: '2027-01-05', starts_at: '11:00', planning_state: 'draft', mc_number: 20 },
  { id: 's8', club_team_season_id: context.id, session_date: '2027-01-06', starts_at: '11:00', planning_state: 'draft', mc_number: 21 },
];
const matches = [{ id: 'm1', date: '2026-12-20', time: '18:00', opponent: 'Atlético Demo', opponentCrest: crest,
  competitionKey: 'league', round: '14', stadium: 'Estadio municipal', isHome: false, status: 'Finalizado', homeScore: 1, awayScore: 2 },
  { id: 'm2', date: '2026-12-26', time: '17:00', opponent: 'Rival de prueba', opponentCrest: crest, competitionKey: 'friendly', isHome: true }];
let next = 0;
const extra = (type, title, days, time = null, others = {}) => ({ id: 'e' + ++next, type, title, revision: 1,
  start_date: days[0], end_date: days[1] || days[0], start_time: time, all_day: false, ...others });
const rows = [
  extra('rest', 'Descanso', ['2026-12-14'], null, { all_day: true }),
  extra('camp', 'Concentración', ['2026-12-18','2026-12-20'], null, { all_day: true, location: 'Hotel del equipo', notes: 'Reunión en recepción.' }),
  extra('travel', 'Vuelo de ida', ['2026-12-18'], '08:00', { location: 'Aeropuerto', end_time: '10:00' }),
  extra('travel', 'Llegada al hotel', ['2026-12-18'], '12:00'),
  extra('meal', 'Comida', ['2026-12-18'], '13:00'),
  extra('meal', 'Desayuno', ['2026-12-19'], '08:30'),
  extra('video', 'Sesión de vídeo', ['2026-12-19'], '17:00', { location: 'Sala de reuniones' }),
  extra('meal', 'Cena', ['2026-12-19'], '20:00'),
  extra('meal', 'Comida prepartido', ['2026-12-20'], '13:00'),
  extra('travel', 'Vuelo de regreso', ['2026-12-20']),
  extra('gym', 'Gimnasio', ['2026-12-23'], '09:00'),
  extra('meeting', 'Reunión técnica', ['2026-12-24'], '11:30'),
];
const entry = 'team-agenda-runtime-fixture.js';
const fixture = `
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AgendaWorkspace } from '/src/components/calendar/TeamAgendaSection.jsx';
import { buildAgendaEvents, agendaMicrocycles, normalizeAgendaDraft } from '/src/utils/teamAgenda.js';
const context=${JSON.stringify(context)}, sessions=${JSON.stringify(sessions)}, matches=${JSON.stringify(matches)}, initialRows=${JSON.stringify(rows)}, crest=${JSON.stringify(crest)};
const params=new URLSearchParams(location.search);
let persisted=structuredClone(initialRows), writable=true, root, openedMC;
const result=document.getElementById('result');
function Fixture(){
 const [rows,setRows]=useState(persisted);
 const events=buildAgendaEvents(sessions,matches,[],[],rows);
 return React.createElement(AgendaWorkspace,{context,contexts:[context],events,canWrite:writable,extrasReady:true,
  microcycles:agendaMicrocycles(sessions,context.id),crest,initialDate:params.get('date')||'2026-12-19',initialView:params.get('view')||'month',
  onContextChange:()=>{},onRefresh:()=>{},onOpenSession:()=>{},onOpenMatch:()=>{},onOpenMicrocycle:target=>{openedMC=target;},
  onSave:async draft=>{const payload=normalizeAgendaDraft(draft,context);if(draft.id){persisted=persisted.map(r=>r.id===draft.id?{...r,...payload,revision:r.revision+1}:r);}
    else persisted=[...persisted,{...payload,id:draft.creationId,revision:1}];setRows(persisted);},
  onDelete:async event=>{persisted=persisted.filter(r=>r.id!==event.id);setRows(persisted);}});
}
const mount=()=>{root=createRoot(document.getElementById('app'));root.render(React.createElement(Fixture));};
const wait=()=>new Promise(resolve=>setTimeout(resolve,35));
async function until(find,label){for(let i=0;i<80;i++){const value=find();if(value)return value;await wait();}throw Error(label+' '+(document.querySelector('[role=alert]')?.textContent||''));}
const button=text=>[...document.querySelectorAll('button')].find(b=>!b.disabled&&b.textContent.trim()===text);
async function click(text){(await until(()=>button(text),'Botón '+text)).click();await wait();}
async function field(label,value){const input=await until(()=>[...document.querySelectorAll('dialog label')].find(n=>n.textContent.trim()===label)?.querySelector('input,textarea'),'Campo '+label);
 const proto=input.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
 Object.getOwnPropertyDescriptor(proto,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));await wait();}
async function card(title){(await until(()=>[...document.querySelectorAll('.ta-event')].find(b=>b.querySelector('strong')?.textContent===title),'Evento '+title)).click();await wait();}
async function test(){
 window.confirm=()=>true;
 mount();await click('Semanal');await click('Agenda');await click('Mensual');
 await click('Leyenda ▾');await until(()=>document.querySelector('.ta-legend'),'Leyenda');await click('Leyenda ▴');
 await click('✓ Partidos');if(document.querySelector('.ta-match'))throw Error('Filtro partidos');await click('Partidos');
 if(!document.querySelector('.ta-score')?.textContent.includes('1–2'))throw Error('Resultado visible');
 const band=await until(()=>document.querySelector('.ta-mc-band'),'Franja MC');band.click();if(!openedMC?.date)throw Error('Apertura MC');
 await click('＋ Nuevo evento');await click('✈Viaje');
 await field('Título','Traslado de prueba');await field('Inicio','2026-12-18');await field('Fin (opcional)','2026-12-20');
 await click('Guardar evento');await until(()=>persisted.some(r=>r.title==='Traslado de prueba'),'Guardado');
 const saved=persisted.find(r=>r.title==='Traslado de prueba');if(saved.start_time!==null||saved.end_date!=='2026-12-20')throw Error('Datos multidiarios incorrectos');
 root.unmount();mount();await card('Traslado de prueba');await click('Editar');await field('Título','Traslado editado');await click('Guardar evento');
 await until(()=>persisted.some(r=>r.title==='Traslado editado'&&r.revision===2),'Edición');
 await card('Traslado editado');await click('Duplicar');await field('Título','Copia de traslado');await click('Guardar evento');await until(()=>persisted.some(r=>r.title==='Copia de traslado'),'Duplicación');
 await card('Copia de traslado');await click('Eliminar');await until(()=>!persisted.some(r=>r.title==='Copia de traslado'),'Eliminación');
 root.unmount();writable=false;mount();await until(()=>document.querySelector('.ta-primary:disabled'),'Solo lectura');
 result.textContent='agenda-runtime-ok';
}
if(params.has('test'))test().catch(error=>{result.textContent=error.message;});else mount();
`;
const bundle = await build({ configFile: false, base: './', esbuild: { jsx: 'automatic' }, logLevel: 'error',
  build: { write: false, cssCodeSplit: false, rollupOptions: { input: entry, output: { format: 'iife', inlineDynamicImports: true } } },
  plugins: [{ name: 'agenda-fixture', resolveId(id) { return id === entry ? '\0' + entry : null; }, load(id) { return id === '\0' + entry ? fixture : null; } }] });
const dir = mkdtempSync(path.join(tmpdir(), 'nexo-team-agenda-'));
const artifacts = path.resolve('artifacts/team-agenda-refinamiento');
mkdirSync(artifacts, { recursive: true });
for (const file of bundle.output) {
  const filename = path.join(dir, file.fileName);
  mkdirSync(path.dirname(filename), { recursive: true });
  writeFileSync(filename, file.type === 'asset' ? file.source : file.code);
}
const tags = bundle.output.flatMap(file => file.type === 'chunk' && file.isEntry ? `<script defer src="${file.fileName}"></script>` :
  file.fileName.endsWith('.css') ? `<link rel="stylesheet" href="${file.fileName}">` : []);
const html = path.join(dir, 'runtime.html');
writeFileSync(html, `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{background:#081322;font-family:Arial,sans-serif;margin:20px auto;padding:0 12px;max-width:1510px}#result{display:none}button,input,textarea,select{font-family:inherit} @media(max-width:650px){body{margin:8px auto;padding:0 8px}}</style><p id="result">pendiente</p><div id="app"></div>${tags.join('')}`);
const args = ['--headless=new','--disable-gpu','--no-sandbox','--disable-extensions','--virtual-time-budget=15000','--hide-scrollbars','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'];
const run = options => execFileSync(chrome, [...args, ...options], { encoding: 'utf8', timeout: 50000, windowsHide: true, stdio: ['ignore','pipe','ignore'] });
const url = pathToFileURL(html).href;
const dom = run(['--dump-dom', url + '?test=1']);
assert.equal(dom.match(/<p id="result">([^<]+)<\/p>/)?.[1], 'agenda-runtime-ok');
for (const [view, width, height, file] of [['month',1560,1250,'mensual.png'],['week',1560,900,'semanal.png'],['agenda',1250,2200,'agenda.png']]) {
  const target = path.join(artifacts, file);
  run([`--window-size=${width},${height}`, `--screenshot=${target}`, url + '?view=' + view]);
  assert.ok(readFileSync(target).length > 10000, file);
}
run(['--window-size=1560,1250',`--screenshot=${path.join(artifacts,'enero.png')}`,url+'?view=month&date=2027-01-05']);
// Headless Chrome's normal window has a minimum width; emulate a real mobile
// viewport to check layout rather than cropping a desktop screenshot.
const profile = path.join(dir,'chrome-profile');
const browser = spawn(chrome, ['--headless=new','--disable-gpu','--no-sandbox','--disable-extensions',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],
  { windowsHide:true,stdio:'ignore' });
let socket;
try {
  const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));
  let port;
  for (let i=0;i<100&&!port;i++) {
    try { port=readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0]; }
    catch { await sleep(100); }
  }
  assert.ok(port,'Puerto local de Chrome');
  const targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  socket=new WebSocket(targets.find(target=>target.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
  let sequence=0;
  const pending=new Map();
  socket.addEventListener('message',event=>{const message=JSON.parse(event.data),callback=pending.get(message.id);if(callback){pending.delete(message.id);callback(message);}});
  const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,message=>message.error?reject(Error(JSON.stringify(message.error))):resolve(message.result));socket.send(JSON.stringify({id,method,params}));});
  const evaluate=async(expression)=>(await send('Runtime.evaluate',{expression,returnByValue:true})).result.value;
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:1050,deviceScaleFactor:1,mobile:true});
  for (const view of ['month','week','agenda']) {
    await send('Page.navigate',{url:url+'?view='+view});
    for(let i=0;i<100;i++){if(await evaluate('location.search==="?view='+view+'" && !!document.querySelector(".ta-panel")'))break;await sleep(100);}
    assert.equal(await evaluate('innerWidth'),390);
    assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth+2'), 'Vista móvil sin desbordamiento: '+view);
    {
      const capture=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
      writeFileSync(path.join(artifacts,`movil-${view}.png`),Buffer.from(capture.data,'base64'));
      if(view==='month'){
        await evaluate('document.querySelector(".ta-legend-toggle").click()');
        await sleep(100);
        const legend=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
        writeFileSync(path.join(artifacts,'movil-leyenda.png'),Buffer.from(legend.data,'base64'));
      }
    }
  }
} finally { socket?.close();browser.kill(); }
const events = buildAgendaEvents(sessions,matches,[],[],rows), microcycles = agendaMicrocycles(sessions,context.id);
for (const [view, days, name] of [['month',calendarMonthDays(2026,11),'mensual'], ['week',calendarWeekDays('2026-12-19'),'semanal'],
  ['agenda',agendaDays('2026-12-17','2026-12-23'),'agenda']]) {
  const print = path.join(dir, name + '.html'), pdf = path.join(artifacts, name + '.pdf');
  writeFileSync(print, agendaPrintHtml({ view, days, events, microcycles, context, crest, period: 'Diciembre 2026 · Ejemplo sintético' }));
  run(['--no-pdf-header-footer',`--print-to-pdf=${pdf}`,pathToFileURL(print).href]);
  const bytes=readFileSync(pdf);
  assert.equal(bytes.subarray(0,4).toString(), '%PDF');
  const content=bytes.toString('latin1');
  const pages=(content.match(/\/Type\s*\/Page\b/g)||[]).length;
  assert.ok(pages >= 1);
  if(view!=='agenda') assert.equal(pages,1,`${view} cabe en un A4 horizontal con el ejemplo`);
}
console.log('Agenda navegador: CRUD simulado, reapertura, multidiario, solo lectura, tres vistas, móvil y tres PDF.');
