import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

const chrome=[process.env.CHROME_PATH,'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe','C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'].filter(Boolean).find(existsSync);
assert.ok(chrome,'Chrome o Edge requerido');
const entry='virtual:abp-videos-runtime';
const fixture=String.raw`
import React from 'react';
import {createRoot} from 'react-dom/client';
import SetPieceLaboratory from '/src/components/library/SetPieceLaboratory.jsx';
import '/src/index.css';
const club='10000000-0000-4000-8000-000000000001';
const actor='20000000-0000-4000-8000-000000000001';
const rows=[],refs=new Map(),assets=new Map();let sequence=0,signs=0;
const session={access_token:'synthetic',user:{id:actor}};
window.confirm=()=>true;
window.mockSupabase={supabaseUrl:'https://demo.invalid',supabaseKey:'synthetic',auth:{getSession:async()=>({data:{session}})},
  rpc:async(name,a)=>{
    if(name==='abp_list_video_refs_v1')return {data:[...refs].map(([action_id,references_json])=>({action_id,references_json}))};
    if(name==='abp_save_action_v1'){
      const saved={...a.p_action,created_at:'2026-01-01',updated_at:'2026-01-01T00:00:'+String(++sequence).padStart(2,'0')+'Z'};
      const index=rows.findIndex(x=>x.id===saved.id);if(index>=0)rows[index]=saved;else rows.push(saved);
      refs.set(saved.id,structuredClone(a.p_refs));a.p_refs.filter(r=>r.source==='upload').forEach(r=>assets.get(r.assetId).state='published');return {data:saved};
    }
    if(name==='abp_reserve_video_v1'){const row={id:a.p_id,storage_path:club+'/'+a.p_id+'.webm',mime_type:a.p_mime,state:'pending'};assets.set(row.id,row);return {data:row};}
    if(name==='abp_abandon_video_v1'){const asset=assets.get(a.p_id);if(asset?.state==='published')return {data:null};if(asset)asset.state='abandoned';return {data:asset?.storage_path};}
    throw Error(name);
  },
  from(table){return {select(){return this;},order:async()=>({data:structuredClone(rows)}),eq(key,id){this.id=id;return this;},async maybeSingle(){return {data:assets.get(this.id)||null};}};},
  storage:{from(){return {async createSignedUrl(path){signs++;const asset=[...assets.values()].find(x=>x.storage_path===path);return {data:{signedUrl:asset?.blobUrl||'blob:missing'}};},async remove(){return {data:[]};}};}}
};
window.XMLHttpRequest=class{
  upload={};open(method,url){this.url=url;}setRequestHeader(){}send(file){this.timer=setTimeout(()=>{const asset=[...assets.values()].find(x=>this.url.endsWith(x.storage_path));asset.blobUrl=URL.createObjectURL(file);this.upload.onprogress?.({lengthComputable:true,loaded:file.size,total:file.size});this.status=200;this.onload?.();},file.name==='cancel.webm'?1000:100);}abort(){clearTimeout(this.timer);this.onabort?.();}
};
const root=createRoot(document.getElementById('app'));
const mount=key=>root.render(React.createElement(SetPieceLaboratory,{key,clubId:club}));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const until=async(fn,label)=>{for(let i=0;i<100;i++){const value=fn();if(value)return value;await sleep(50);}throw Error(label);};
const button=(text,scope=document)=>[...scope.querySelectorAll('button')].find(x=>x.textContent.trim()===text&&!x.disabled);
const click=async(text,scope=document)=>(await until(()=>button(text,scope),'No se encontró '+text)).click();
const input=(label,scope)=>[...scope.querySelectorAll('label')].find(x=>x.textContent.trim().startsWith(label))?.querySelector('input,textarea');
const set=(el,value)=>{const proto=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));};
const panel=()=>document.querySelector('[aria-label="Vídeos de referencia"]');
const result=document.getElementById('result');
async function createVideo(){
  const canvas=document.createElement('canvas');canvas.width=64;canvas.height=48;
  const context=canvas.getContext('2d');const stream=canvas.captureStream(10);
  const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'}),chunks=[];
  const finished=new Promise((resolve,reject)=>{recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};recorder.onstop=resolve;recorder.onerror=reject;});
  recorder.start();for(let i=0;i<8;i++){context.fillStyle=i%2?'#2365bd':'#1c7d55';context.fillRect(0,0,64,48);await sleep(100);}recorder.stop();await finished;stream.getTracks().forEach(track=>track.stop());
  const blob=new Blob(chunks,{type:'video/webm'});if(blob.size<100)throw Error('Vídeo sintético vacío');return blob;
}
function assignFile(blob,name){const file=panel().querySelector('input[type=file]');const transfer=new DataTransfer();transfer.items.add(new File([blob],name,{type:'video/webm'}));file.files=transfer.files;file.dispatchEvent(new Event('change',{bubbles:true}));}
async function run(){
  mount(1);await until(()=>!document.body.textContent.includes('Cargando Laboratorio ABP')&&button('+ Nueva jugada'),'Carga inicial');if(document.querySelector('[role=alert]'))throw Error('Carga inicial: '+document.querySelector('[role=alert]').textContent);await click('+ Nueva jugada');await until(()=>button('+ Añadir enlace',panel()||document),'Panel vídeos');set(document.getElementById('laboratory-editor-title'),'Acción sintética');
  await click('Guardar y volver');await until(()=>rows.length===1,'Guardar sin vídeos');await click('Abrir');
  await click('+ Añadir enlace',panel());await until(()=>input('Enlace HTTPS',panel()),'Formulario enlace');if(input('Título',panel()))throw Error('Título visible inicialmente');
  set(input('Enlace HTTPS',panel()),'https://youtu.be/dQw4w9WgXcQ');await click('Añadir',panel());await until(()=>panel().textContent.includes('Vídeo 1')&&input('Enlace HTTPS',panel())?.value==='','Alta rápida y limpieza');
  set(input('Enlace HTTPS',panel()),'https://www.youtube.com/watch?v=abcdefghijk');await click('Más opciones',panel());await until(()=>input('Título',panel()),'Opciones');set(input('Título',panel()),'Córner B');set(input('Inicio',panel()),'22');await click('Añadir',panel());await until(()=>panel().textContent.includes('Córner B')&&input('Enlace HTTPS',panel())?.value==='','Segundo enlace consecutivo');await click('Cancelar',panel());
  const own=()=>document.querySelector('[data-participant-side="own"]');
  const rival=()=>document.querySelector('[data-participant-side="rival"]');
  document.querySelector('[aria-label="A\u00f1adir jugador"]').click();await until(own,'Own player');
  document.querySelector('[aria-label="A\u00f1adir rival"]').click();await until(rival,'Rival');
  const ownOriginal=own().textContent,rivalOriginal=rival().innerHTML;
  if(!ownOriginal.trim())throw Error('Missing original dorsal');
  await click('Dorsales manuales');await until(()=>own().querySelector('[data-manual-dorsal]'),'Manual editor');
  const marker=own().querySelector('[data-manual-dorsal]');
  if(marker.getAttribute('fill')!=='#fff'||marker.getAttribute('stroke')!=='#000'||marker.getAttribute('stroke-width')!=='0.85'||own().textContent.trim()||rival().innerHTML!==rivalOriginal)throw Error('Incorrect manual rendering');
  await click('Solo estructura');await until(()=>!own().querySelector('[data-manual-dorsal]')&&!own().textContent.trim(),'Structure only');
  await click('Con dorsales');await until(()=>own().textContent===ownOriginal,'Restore dorsals');
  await click('Dorsales manuales');await click('Imprimir / PDF');
  const printing=await until(()=>document.querySelector('.abp-library-print-overlay'),'Print from editor');
  const selector=printing.querySelector('select');
  if(selector.value!=='manual'||!selector.labels[0].textContent.includes('Modalidad de impresi\u00f3n')||!selector.getBoundingClientRect().width||!printing.querySelector('[data-manual-dorsal]'))throw Error('Print selector or mode incorrect');
  selector.value='numbers';selector.dispatchEvent(new Event('change',{bubbles:true}));await until(()=>!printing.querySelector('[data-manual-dorsal]'),'Change printing mode');
  await click('Cerrar',printing);await until(()=>!document.querySelector('.abp-library-print-overlay')&&own().textContent===ownOriginal,'Sync editor mode');
  const videoBlob=await createVideo();
  await click('+ Subir vídeo',panel());await until(()=>panel().querySelector('input[type=file]'),'Formulario archivo');assignFile(videoBlob,'cancel.webm');await click('Añadir',panel());await click('Cancelar subida',panel());await until(()=>[...assets.values()].some(asset=>asset.state==='abandoned')&&!panel().querySelector('progress'),'Cancelar subida');await click('Cancelar',panel());
  await click('+ Subir vídeo',panel());await until(()=>panel().querySelector('input[type=file]'),'Formulario archivo');assignFile(videoBlob,'referencia.webm');
  await click('Añadir',panel());await until(()=>panel().textContent.includes('referencia.webm')&&!panel().querySelector('form'),'Título del archivo');
  if(document.querySelector('iframe,video'))throw Error('Reproductores cargados automáticamente');
  await click('Reproducir',[...panel().querySelectorAll('div.space-y-2')].find(e=>e.textContent.includes('referencia.webm')));await until(()=>panel().querySelector('video source[src^="blob:"]'),'Reproducción propia');if(signs!==1)throw Error('Firma bajo demanda');const video=await until(()=>{const element=panel().querySelector('video');return element?.readyState>=2&&element;},'Metadatos y fotogramas del vídeo');await video.play();await until(()=>video.currentTime>0,'Reproducción real del WebM sintético');
  await click('Guardar y volver');await until(()=>refs.get(rows[0].id)?.length===3,'Guardar referencias');
  mount(2);await until(()=>button('▶ 3 vídeos'),'Persistencia tras recargar');await click('▶ 3 vídeos');await until(()=>document.querySelector('[role=dialog]')?.textContent.includes('Córner B'),'Acceso directo');await click('Cerrar');
  await click('Abrir');await until(panel,'Editor recargado');const first=panel().querySelector('button[aria-label^="Bajar Vídeo 1"]');first.click();await until(()=>panel().textContent.indexOf('Córner B')<panel().textContent.indexOf('Vídeo 1'),'Reordenar');
  await click('Editar', [...panel().querySelectorAll('div.space-y-2')].find(e=>e.textContent.includes('Vídeo 1')));await until(()=>input('Título',panel()),'Editar');set(input('Título',panel()),'Córner editado');await click('Aplicar cambios',panel());
  await click('Eliminar',[...panel().querySelectorAll('div.space-y-2')].find(e=>e.textContent.includes('Córner B')));await until(()=>!panel().textContent.includes('Córner B'),'Eliminar referencia');await click('Guardar y volver');await until(()=>refs.get(rows[0].id)?.length===2,'Persistir cambios');
  const menu=await until(()=>document.querySelector('[aria-haspopup=menu]'),'Menú');menu.click();await click('Duplicar');await until(()=>rows.length===2,'Duplicar');
  const a=refs.get(rows[0].id),b=refs.get(rows[1].id);if(a[1].assetId!==b[1].assetId||a[1].id===b[1].id)throw Error('Duplicación de vídeos incorrecta');
  await until(()=>document.querySelectorAll('[aria-haspopup=menu]').length===2,'Dos fichas');document.querySelector('[aria-haspopup=menu]').click();await click('Imprimir / Exportar PDF');await until(()=>document.querySelector('.abp-library-print-video'),'Impresión');const include=[...document.querySelectorAll('label')].find(e=>e.textContent.includes('Incluir vídeos')).querySelector('input');include.click();await until(()=>!document.querySelector('.abp-library-print-video'),'Excluir vídeos');await click('Cerrar');
  result.textContent='abp-runtime-ok';
}
run().catch(e=>{result.textContent=e.message+' '+[...document.querySelectorAll('[role=alert]')].map(n=>n.textContent).join(' | ')+(panel()?.textContent||'')+' '+(document.body.textContent.includes('Vídeos de referencia no disponibles')?'Servicio no disponible':'');});
`;
const bundle=await build({configFile:false,envDir:false,base:'./',esbuild:{jsx:'automatic'},logLevel:'error',build:{write:false,cssCodeSplit:false,rollupOptions:{input:entry,output:{format:'iife',inlineDynamicImports:true}}},plugins:[{name:'abp-runtime-fixture',enforce:'pre',resolveId(id){if(id===entry)return '\0'+entry;if(/\/lib\/supabase(?:\.js)?$/.test(id.replaceAll('\\','/')))return '\0abp-supabase-mock';return null;},load(id){if(id==='\0'+entry)return fixture;if(id==='\0abp-supabase-mock')return 'export const supabase = new Proxy({}, {get(_,name){return window.mockSupabase[name];}});';return null;}}]});
assert.ok(!bundle.output.some(file=>file.type==='chunk'&&file.code.includes('supabase.co')), 'El fixture no debe incluir configuración remota');
const dir=mkdtempSync(path.join(tmpdir(),'nexo-abp-runtime-'));
for(const file of bundle.output){const filename=path.join(dir,file.fileName);mkdirSync(path.dirname(filename),{recursive:true});writeFileSync(filename,file.type==='asset'?file.source:file.code);}
const tags=bundle.output.flatMap(file=>file.type==='chunk'&&file.isEntry?`<script defer src="${file.fileName}"></script>`:file.fileName.endsWith('.css')?`<link rel="stylesheet" href="${file.fileName}">`:[]);
const html=path.join(dir,'abp.html');writeFileSync(html,`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><p id="result">pendiente</p><main class="mx-auto max-w-6xl px-3"><div id="app"></div></main>${tags.join('')}`);
const profile=path.join(dir,'chrome-profile');
const browser=spawn(chrome,['--headless=new','--disable-gpu','--no-sandbox','--disable-extensions','--autoplay-policy=no-user-gesture-required','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:'ignore'});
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
  for(const width of [1440,390]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<500});
    await send('Page.navigate',{url:pathToFileURL(html).href+'?width='+width});
    let result;
    for(let i=0;i<450;i++){result=await evaluate(`location.search==='?width=${width}'?document.getElementById('result')?.textContent:null`);if(result&&result!=='pendiente')break;await sleep(100);}
    if(result!=='abp-runtime-ok') writeFileSync(path.join(dir,'failed.html'),await evaluate('document.documentElement.outerHTML'));
    assert.equal(result,'abp-runtime-ok');
    assert.equal(await evaluate('innerWidth'),width);
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth+2'),'Galería sin desbordamiento horizontal');
  }
} finally {socket?.close();browser.kill();}
console.log('ABP Chrome: fichas sin vídeos, enlaces, subida simulada, reproductor bajo demanda, recarga, edición, orden, eliminación, duplicación y PDF verificados');
