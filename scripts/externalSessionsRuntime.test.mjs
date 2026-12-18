import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

const chrome = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/chromium'].filter(Boolean).find(existsSync);
assert.ok(chrome, 'Chrome/Edge required for external session runtime test');
const entry = 'external-session-runtime-fixture.js';
const fixture = `
import React from 'react';
import { createRoot } from 'react-dom/client';
import ExternalSessionsSection from '/src/components/training/ExternalSessionsSection.jsx';
const result = document.getElementById('result');
const rows = new Map();
const library = { id: 'library-task', club_id: 'club', name: 'Tarea guardada de prueba', description: 'Un ejercicio de biblioteca', duration_minutes: 10, series_count: 2, minutes_per_series: 5, editor_payload: { schemaVersion: 1, board: { pitchType: 'full', elements: [{ id: 'p', type: 'participant', x: 25, y: 30, colorKey: 'blue', label: '9' }] } } };
const client = {
  rpc: async () => ({ data: true, error: null }),
  from(table) {
    let action='select', payload, filters=[];
    const query = { select(){return query;}, eq(key,value){filters.push([key,value]);return query;}, in(){return query;}, order(){return query;}, range(){return query;}, not(){return query;}, insert(value){action='insert';payload=value;return query;}, update(value){action='update';payload=value;return query;}, delete(){action='delete';return query;}, single(){return run(true);}, maybeSingle(){return run(true);}, then(resolve,reject){return run(false).then(resolve,reject);} };
    async function run(single){
      if(table === 'training_tasks') return {data:[library],error:null};
      if(table !== 'external_training_sessions') return {data:[],error:null};
      let found=[...rows.values()].filter(row=>filters.every(([key,value])=>row[key]===value));
      if(action==='insert'){const row={...payload,revision:1};rows.set(row.id,structuredClone(row));found=[row];}
      if(action==='update')found=found.map(row=>{const updated={...row,...payload};rows.set(row.id,structuredClone(updated));return updated;});
      if(action==='delete')found.forEach(row=>rows.delete(row.id));
      return {data:structuredClone(single?(found[0]||null):found),error:null};
    }
    return query;
  }
};
let root;
const mount = () => {root=createRoot(document.getElementById('app'));root.render(React.createElement(ExternalSessionsSection,{client,membership:{club_id:'club'},userId:'author'}));};
const wait = () => new Promise(resolve=>setTimeout(resolve,30));
async function until(find, error) { for(let attempt=0;attempt<80;attempt++){const value=find();if(value)return value;await wait();}throw Error(error+' | '+document.querySelector('[role=alert]')?.textContent); }
const button = text => [...document.querySelectorAll('button')].find(node=>!node.disabled&&node.textContent.trim().startsWith(text));
async function click(text){(await until(()=>button(text),'Botón '+text)).click();await wait();}
async function field(name,value,scope=document){
  const node=await until(()=>[...scope.querySelectorAll('label')].find(label=>label.querySelector('span')?.textContent===name)?.querySelector('input,textarea'),'Campo '+name);
  const prototype=node.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype,'value').set.call(node,value);
  node.dispatchEvent(new Event('input',{bubbles:true}));node.dispatchEvent(new Event('change',{bubbles:true}));await wait();
}
async function test(){
  mount();await click('Nueva sesión externa');
  await field('Título','Prueba de observación');await field('Equipo observado','Club externo');await field('Categoría','Sub 19');
  await field('Jugadores observados (uno por línea)','Jugador observado');
  await click('+ Añadir ejercicio de activación');
  await click('Tarea guardada de prueba');
  const activation=await until(()=>document.querySelector('[data-planned-slot-id]'),'Activación');
  await field('Objetivos de entrenamiento (uno por línea)','Apoyo\\nPresión',activation);
  await click('Editar pizarra de la copia');await until(()=>document.querySelector('[aria-label="Editar pizarra de la copia"]'),'Pizarra');await click('Cerrar pizarra');
  await click('+ Añadir ejercicio principal');
  const main=[...document.querySelectorAll('[data-planned-slot-id]')].at(-1);
  await field('Nombre','Actividad libre observada',main);await field('DESARROLLO','Descripción',main);await field('Tº total · min','15',main);
  const fileInput=main.querySelector('input[type=file]');
  const bytes=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR3sAAAAASUVORK5CYII='),c=>c.charCodeAt(0));
  const transfer=new DataTransfer();transfer.items.add(new File([bytes],'foto.png',{type:'image/png'}));fileInput.files=transfer.files;fileInput.dispatchEvent(new Event('change',{bubbles:true}));
  await until(()=>document.querySelector('.planned-activity-image-row'),'Foto adjunta');
  await click('Guardar cambios');await until(()=>rows.size===1,'Guardado');
  let saved=[...rows.values()][0];if(saved.document.editor.slots.length!==2||saved.document.editor.slots[0].items[0].kind!=='library_task'||!saved.objectives.includes('Presión')||!Object.values(saved.document.activityImages).some(images=>images.length===1))throw Error('Datos guardados incompletos');
  root.unmount();mount();await click('Consultar / editar');
  await until(()=>document.querySelector('[data-planned-session-document]'),'Recarga');
  await field('Título','Observación editada');await click('Guardar cambios');await until(()=>[...rows.values()][0].revision===2,'Edición');
  saved=[...rows.values()][0];if(saved.title!=='Observación editada'||saved.observed_team!=='Club externo')throw Error('Edición no persistida');
  result.textContent='external-runtime-validado';
}
test().catch(error=>{result.textContent=error.message;});
`;
const bundle=await build({configFile:false,base:'./',esbuild:{jsx:'automatic'},logLevel:'error',build:{write:false,cssCodeSplit:false,rollupOptions:{input:entry,output:{format:'iife',inlineDynamicImports:true}}},plugins:[{name:'external-runtime-fixture',resolveId(id){return id===entry?'\0'+entry:null;},load(id){return id==='\0'+entry?fixture:null;}}]});
const dir=mkdtempSync(path.join(tmpdir(),'nexo-external-runtime-'));
for(const file of bundle.output){const filename=path.join(dir,file.fileName);mkdirSync(path.dirname(filename),{recursive:true});writeFileSync(filename,file.type==='asset'?file.source:file.code);}
const tags=bundle.output.flatMap(file=>file.type==='chunk'&&file.isEntry?`<script defer src="${file.fileName}"></script>`:file.fileName.endsWith('.css')?`<link rel="stylesheet" href="${file.fileName}">`:[]);
const html=path.join(dir,'runtime.html');writeFileSync(html,`<!doctype html><meta charset="utf-8"><p id="result">pendiente</p><div id="app"></div>${tags.join('')}`);
const dom=execFileSync(chrome,['--headless=new','--disable-gpu','--no-sandbox','--disable-extensions','--virtual-time-budget=20000','--dump-dom',pathToFileURL(html).href],{encoding:'utf8',timeout:50000,windowsHide:true,stdio:['ignore','pipe','ignore']});
assert.equal(dom.match(/<p id="result">([^<]+)<\/p>/)?.[1], 'external-runtime-validado');
console.log('External session editor runtime: creation, library, board, image, objectives, save, reopen and edit passed');
