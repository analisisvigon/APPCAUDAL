import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

const chrome = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/chromium'].filter(Boolean).find(existsSync);
assert.ok(chrome, 'Chrome/Edge required for dashboard visual tests');
const entry='group-training-dashboard-fixture.js';
const fixture=String.raw`
import React from 'react';
import { createRoot } from 'react-dom/client';
import GroupTrainingAnalysis from '/src/components/GroupTrainingAnalysis.jsx';
import { calendarLocalDateKey, calendarWeekDays } from '/src/utils/teamCalendar.js';
import '/src/index.css';
const result=document.getElementById('result');
const context={id:'cts',teamName:'Equipo de demostración · Sub-23',seasonLabel:'2026/2027',seasonStatus:'open'};
const sessions=[], slots=[], items=[], realizations=[], selections=[];
const families=[['attack','Ataque organizado'],['defense','Defensa organizada'],['transition','Transiciones'],['technical','Técnica individual']].map(([id,name])=>({id,name,team_id:'team',revision:1}));
const objectives=['Amplitud','Apoyos','Cambios de orientación','Progresión','Coberturas','Basculaciones','Vigilancias','Presión tras pérdida','Repliegue','Contraataque','Control orientado','Finalización'].map((name,i)=>({id:'o'+i,name,team_id:'team',family_id:families[Math.floor(i/3)].id,revision:1}));
const taskTypes=['possession_games','positional_games','attack_defense','rondos','finishing','passing_patterns','conditioned_games'];
const phases=[['offensive','build_up'],['offensive','creation'],['defensive','high_block'],['defensive','mid_block'],['transition','offensive_transition'],['transition','defensive_transition']];
const monday=new Date(calendarWeekDays(calendarLocalDateKey())[0]+'T12:00:00');
for(let mc=1;mc<=6;mc++){
  const days=mc===6?1:2;
  for(let day=0;day<days;day++){
    const date=new Date(monday);date.setDate(date.getDate()-(6-mc)*7+day*2);
    const id='s'+mc+'-'+day;
    sessions.push({id,club_team_season_id:'cts',session_date:calendarLocalDateKey(date),session_number:sessions.length+1,mc_number:mc,planning_state:'confirmed'});
    realizations.push({session_id:id});
    for(let n=0;n<4;n++){
      const slot={id:id+'-slot'+n,session_id:id,duration_minutes:12+(mc+n+day)%4*5};slots.push(slot);
      const index=items.length, phase=phases[(mc+day+n*2)%phases.length];
      const type=taskTypes[(mc*2+n+day)%taskTypes.length];
      const item={id:'a'+index,session_id:id,slot_id:slot.id,kind:'free',activity_minutes:slot.duration_minutes,free_title:'Ejercicio '+(index+1),statistical_classification:index%11===0?{}:{task_type:type,game_phase:phase[0],game_moment:phase[1],reviewed:false}};
      items.push(item);
      if(index%9!==0){const chosen=[objectives[(index+mc)%objectives.length],objectives[(index+mc+3)%objectives.length]];selections.push({item_id:item.id,effective_selection:index%7===0?[]:chosen.map(o=>({...o,family_name:families.find(f=>f.id===o.family_id).name})),correction:index%7===0?[]:null,revision:1});}
    }
  }
}
const futureDate=new Date(monday);futureDate.setDate(futureDate.getDate()+4);
sessions.push({id:'not-realized',club_team_season_id:'cts',session_date:calendarLocalDateKey(futureDate),mc_number:6,planning_state:'confirmed'});
const db={planned_training_sessions:sessions,planned_session_slots:slots,planned_session_items:items,planned_session_realizations:realizations,planned_session_item_classification_corrections:[],planned_session_item_objectives:selections,training_objective_families:families,training_objectives:objectives};
let reads=0,writes=0;
const client={from(table){reads++;let rows=db[table];if(!rows)throw Error('Consulta inesperada '+table);const q={select(){return q;},eq(key,value){rows=rows.filter(row=>row[key]===value);return q;},in(key,ids){rows=rows.filter(row=>ids.includes(row[key]));return q;},order(){return q;},range(from,to){return Promise.resolve({data:rows.slice(from,to+1),error:null});},then(resolve,reject){return Promise.resolve({data:rows,error:null}).then(resolve,reject);}};return q;},async rpc(name,payload){
  if(name==='training_objectives_phase2_scope_v1')return {data:{teamId:'team',canWrite:true,canReadCatalog:true}};
  if(name==='can_read_training_objectives_v1')return {data:true};
  if(name==='correct_planned_activity_classification_v1'){writes++;return {data:{item_id:payload.p_item_id,revision:payload.p_expected_revision+1,correction:payload.p_value}};}
  if(name==='correct_planned_activity_objectives_v1'){writes++;return {data:{item_id:payload.p_item_id,revision:payload.p_expected_revision+1,effective_selection:[],correction:[]}};}
  throw Error('RPC inesperada '+name);
}};
const root=createRoot(document.getElementById('app'));
root.render(React.createElement(GroupTrainingAnalysis,{client,context,contextOptions:[{id:'cts',teamName:context.teamName,seasonLabel:context.seasonLabel,status:'open'}],selectedContextId:'cts',onContextChange:()=>{}}));
const wait=()=>new Promise(resolve=>setTimeout(resolve,35));
async function until(find,label){for(let i=0;i<100;i++){const value=find();if(value)return value;await wait();}throw Error(label+' | '+document.querySelector('[role=alert]')?.textContent);}
const findButton=(text,scope=document)=>[...scope.querySelectorAll('button')].find(button=>button.textContent.trim()===text&&!button.disabled);
async function click(text,scope=document){(await until(()=>findButton(text,scope),'Botón '+text)).click();await wait();}
async function setValue(input,value){const proto=input.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));await wait();}
const viewed=label=>document.querySelector('[role=tabpanel]')?.getAttribute('aria-label')===label;
const oneDashboard=()=>{if(document.querySelectorAll('[aria-label="Análisis metodológico"]').length!==1)throw Error('Panel duplicado');};
async function run(){
  await until(()=>document.body.textContent.includes('Objetivos:')&&document.querySelector('[aria-label="Distribución: Objetivos específicos"]'),'Carga del panel');
  oneDashboard();if(!viewed('Resumen general'))throw Error('Vista inicial incorrecta');
  const baseReads=reads;
  const mode=location.hash.slice(1);
  if(mode==='cycle'||mode==='comparison'){await click(mode==='cycle'?'Por microciclo':'Comparativa');await wait();}
  if(mode!=='test'){
    if(document.documentElement.scrollWidth>innerWidth+2)throw Error('Desbordamiento de la página');
    result.textContent='captura-lista';return;
  }
  await click('Por microciclo');if(!viewed('Por microciclo'))throw Error('Cambio de vista incorrecto');
  const picker=document.querySelector('[aria-label="Seleccionar microciclo"]');
  const mc2=[...picker.querySelectorAll('button')].find(b=>b.textContent.includes('MC 2'));mc2.click();await wait();
  if(mc2.getAttribute('aria-pressed')!=='true'||!document.body.textContent.includes('2 ses.'))throw Error('Cambio de microciclo incorrecto');oneDashboard();
  await click('Ver y corregir actividades');
  const correction=await until(()=>document.querySelector('[aria-label="Consulta y corrección de actividades"]'),'Corrección');
  const detail=correction.querySelector('details');detail.open=true;await wait();
  const select=[...detail.querySelectorAll('select')].find(s=>s.querySelector('option[value="set_pieces"]'));
  await setValue(select,'set_pieces');await click('Guardar clasificación',detail);
  await until(()=>document.body.textContent.includes('Clasificación guardada.'),'Guardado de clasificación');
  if(!viewed('Por microciclo')||!document.querySelector('[aria-label="Distribución: Tipologías"]').textContent.includes('ABP'))throw Error('Corrección no reflejada en el microciclo');
  await click('Cerrar detalle');await click('Comparativa');oneDashboard();
  if(!document.querySelector('[aria-label="Mapa de intensidad"]').textContent.includes('ABP'))throw Error('Corrección no reflejada en comparativa');
  await click('Fases',document.querySelector('[aria-label="Contenido de comparación"]'));await click('Actividades',document.querySelector('[aria-label="Métrica de comparación"]'));
  const series=document.querySelector('[aria-label="Contenidos de evolución"]');series.querySelector('button').click();await wait();oneDashboard();
  const cell=document.querySelector('[aria-label="Mapa de intensidad"] tbody button');cell.click();await wait();await click('Cerrar detalle');
  await click('Resumen general');if(!document.querySelector('[aria-label="Distribución: Tipologías"]').textContent.includes('ABP'))throw Error('Corrección no reflejada en resumen');
  await click('Ver y corregir actividades');
  const objectivePanel=document.querySelector('[aria-label="Consulta y corrección de actividades"]');
  await click('Objetivos',objectivePanel);await click('Dejar sin objetivos',objectivePanel);
  await until(()=>document.querySelector('[aria-label="Calidad del registro"]').textContent.includes('7 omitidos'),'Corrección de objetivo');
  await click('Cerrar detalle');
  const date=document.querySelector('[aria-label="Filtros de entrenamientos"] input[type=date]');await setValue(date,sessions.find(s=>s.mc_number===6).session_date);
  await until(()=>document.querySelector('[aria-label="Indicadores principales de entrenamientos"]').textContent.includes('Actividades4'),'Filtro de fechas');
  if(reads!==baseReads||writes!==2)throw Error('Lecturas redundantes '+reads+'/'+baseReads+'; escrituras '+writes);
  result.textContent='methodology-runtime-validado';
}
run().catch(error=>{result.textContent=error.message;});
`;
const bundle=await build({configFile:false,base:'./',esbuild:{jsx:'automatic'},logLevel:'error',build:{write:false,cssCodeSplit:false,rollupOptions:{input:entry,output:{format:'iife',inlineDynamicImports:true}}},plugins:[{name:'training-dashboard-fixture',resolveId(id){return id===entry?'\0'+entry:null;},load(id){return id==='\0'+entry?fixture:null;}}]});
const dir=mkdtempSync(path.join(tmpdir(),'nexo-training-dashboard-'));
for(const file of bundle.output){const filename=path.join(dir,file.fileName);mkdirSync(path.dirname(filename),{recursive:true});writeFileSync(filename,file.type==='asset'?file.source:file.code);}
const tags=bundle.output.flatMap(file=>file.type==='chunk'&&file.isEntry?`<script defer src="${file.fileName}"></script>`:file.fileName.endsWith('.css')?`<link rel="stylesheet" href="${file.fileName}">`:[]);
const html=path.join(dir,'dashboard.html');writeFileSync(html,`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><p id="result" class="sr-only">pendiente</p><main class="mx-auto max-w-[1440px] px-4 py-4 sm:px-7"><div class="mb-4 border-b border-white/10 pb-3 flex flex-wrap gap-2 justify-between text-xs font-bold tracking-widest text-slate-400"><span class="text-caudal-electric">NEXO CLUB</span><span>DATOS SINTÉTICOS · VALIDACIÓN VISUAL</span></div><div id="app"></div></main>${tags.join('')}`);
const base=['--headless=new','--disable-gpu','--no-sandbox','--disable-extensions','--virtual-time-budget=20000'];
const dom=execFileSync(chrome,[...base,'--window-size=1440,1200','--dump-dom',pathToFileURL(html).href+'#test'],{encoding:'utf8',timeout:50000,windowsHide:true,stdio:['ignore','pipe','ignore']});
assert.match(dom,/<p id="result" class="sr-only">methodology-runtime-validado<\/p>/,dom.match(/<p id="result"[^>]*>([^<]+)<\/p>/)?.[1]);
if(process.argv.includes('--screenshots')){
  mkdirSync('artifacts',{recursive:true});
  const profile=path.join(dir,'chrome-profile');
  const browser=spawn(chrome,['--headless=new','--disable-gpu','--no-sandbox','--disable-extensions','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:'ignore'});
  let socket;
  try {
    const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    let port;
    for(let i=0;i<100&&!port;i++){try{port=readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];}catch{await sleep(100);}}
    assert.ok(port,'Puerto local de Chrome');
    const targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
    socket=new WebSocket(targets.find(target=>target.type==='page').webSocketDebuggerUrl);
    await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
    let sequence=0;const pending=new Map();
    socket.addEventListener('message',event=>{const message=JSON.parse(event.data);const callback=pending.get(message.id);if(callback){pending.delete(message.id);callback(message);}});
    const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,message=>message.error?reject(Error(JSON.stringify(message.error))):resolve(message.result));socket.send(JSON.stringify({id,method,params}));});
    const evaluate=async(expression)=>(await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})).result.value;
    await send('Page.enable');
    for(const [view,width,height,name] of [['summary',1440,1000,'resumen'],['cycle',1440,1000,'microciclo'],['comparison',1440,1000,'comparativa'],['summary',390,850,'movil']]){
      await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<500});
      await send('Page.navigate',{url:pathToFileURL(html).href+'?capture='+name+'#'+view});
      for(let i=0;i<100;i++){if(await evaluate("document.getElementById('result')?.textContent==='captura-lista'"))break;await sleep(100);}
      assert.equal(await evaluate("document.getElementById('result')?.textContent"),'captura-lista',name);
      assert.equal(await evaluate('innerWidth'),width,name+' ancho efectivo');
      const overflow=await evaluate(`[...document.querySelectorAll('#app section,#app [role=tabpanel]')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.right>innerWidth+2||r.left< -2)}).map(e=>[e.getAttribute('aria-label'),e.getBoundingClientRect().right])`);
      assert.deepEqual(overflow,[],name+' paneles dentro del viewport');
      const {cssContentSize}=await send('Page.getLayoutMetrics');
      const image=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width,height:Math.ceil(cssContentSize.height),scale:1}});
      writeFileSync(path.resolve('artifacts',`metodologia-${name}.png`),Buffer.from(image.data,'base64'));
    }
  } finally {socket?.close();browser.kill();}
}
console.log('Dashboard: cambios de vista y MC, filtros, corrección, listas y ausencia de consultas adicionales verificados en Chrome');
