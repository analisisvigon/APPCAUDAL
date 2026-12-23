import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createSetPieceLaboratoryDraft } from '../src/utils/setPieceLaboratory.js';
import { getSetPieceTacticalMeta, setSetPieceTacticalMeta } from '../src/utils/setPieceProfessional.js';

const root=path.resolve(import.meta.dirname,'..');
const vite=await createServer({configFile:false,plugins:[react()],optimizeDeps:{disabled:true},server:{middlewareMode:true},logLevel:'error'});
let Sheet;
try { ({default:Sheet}=await vite.ssrLoadModule('/src/components/library/AbpLaboratoryPrintSheet.jsx')); }
finally { await vite.close(); }
const chrome=[process.env.CHROME_PATH,'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe','C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'].filter(Boolean).find(existsSync);
assert.ok(chrome,'Chrome o Edge requerido');
const assetId='22222222-2222-4222-8222-222222222222';
const fixtures=['corner_ofensivo','corner_defensivo'].map((type,index)=>{
  const draft=createSetPieceLaboratoryDraft(type);
  const elements=[{id:'p1',type:'player',x:30,y:28,label:'P1',roles:['Primer palo'],sequenceOrder:1,note:'Atacar la zona cercana.'},{id:'p2',type:'player',x:65,y:40,label:'P2',roles:['Segundo palo'],sequenceOrder:2,note:'Cerrar el segundo balón.'},{id:'arrow',type:'arrow',x1:30,y1:28,x2:55,y2:16}];
  return {...draft,nombre:index?'Defensa mixta · segundo palo':'Córner · bloqueo primer palo',elements:setSetPieceTacticalMeta(elements,{...getSetPieceTacticalMeta(draft.elements),signal:index?'Brazo arriba':'Dos dedos',objective:'Proteger la zona de remate y anticipar el segundo balón.',generalInstruction:'El primer movimiento libera espacio. Mantener distancias de seguridad.',observations:'Revisar el momento del desplazamiento.',libraryZone:index?'':'Primer palo',libraryMechanism:index?'':'Bloqueo',libraryMarking:'Mixto',tags:['Córner','Segunda jugada']}),videoReferences:[{id:crypto.randomUUID(),source:'url',title:'Ejemplo de referencia (sintético)',description:'Secuencia y coordinación de movimientos.',url:'https://youtu.be/dQw4w9WgXcQ',startSeconds:42},{id:crypto.randomUUID(),source:'upload',title:'Vídeo propio de prueba',description:'Enlace privado estable de ejemplo.',assetId,startSeconds:15}]};
});
const baseUrl='https://nexo.example/';
const markup=renderToStaticMarkup(React.createElement(Sheet,{items:fixtures,includeVideos:true,baseUrl}));
assert.equal((markup.match(/Código QR del vídeo/g)||[]).length,4);
assert.match(markup,/abpVideo=22222222-2222-4222-8222-222222222222/);
assert.match(markup,/watch\?v=dQw4w9WgXcQ&amp;t=42/);
assert.match(markup,/Movimientos/);
assert.doesNotMatch(renderToStaticMarkup(React.createElement(Sheet,{items:fixtures,includeVideos:false,baseUrl})),/Código QR/);
const output=mkdtempSync(path.join(tmpdir(),'nexo-abp-print-'));
const html=path.join(output,'abp.html');
const artifacts=path.join(root,'artifacts');mkdirSync(artifacts,{recursive:true});
const pdf=path.join(artifacts,'laboratorio-abp-referencias.pdf');
const css=readFileSync(path.join(root,'src/styles/print.css'),'utf8');
// Los enlaces son sintéticos; bloquear la descarga de la miniatura externa en la prueba.
const localMarkup=markup.replace(/src="https:\/\/i\.ytimg\.com\/[^\"]+"/g,'src="data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27160%27 height=%2790%27%3E%3Crect width=%27160%27 height=%2790%27 fill=%27%231b3c58%27/%3E%3Cpath d=%27M0 45h160 M80 0v90%27 stroke=%27white%27/%3E%3C/svg%3E"');
writeFileSync(html,`<!doctype html><meta charset="utf-8"><style>${css}body{margin:0}svg{max-width:100%}*{box-sizing:border-box}</style><body class="printing-set-piece-preview"><div class="set-piece-preview-overlay abp-library-print-overlay"><div>${localMarkup}</div></div></body>`);
const args=['--headless=new','--disable-gpu','--no-sandbox','--disable-extensions','--no-pdf-header-footer'];
execFileSync(chrome,[...args,`--print-to-pdf=${pdf}`,pathToFileURL(html).href],{timeout:40000,stdio:'ignore',windowsHide:true});
const pdfText=readFileSync(pdf).toString('latin1');
assert.equal((pdfText.match(/\/Type\s*\/Page\b/g)||[]).length,2,'una página por acción sintética');
assert.match(pdfText,/\/URI\s*\(https:\/\/www\.youtube\.com\/watch\?v=dQw4w9WgXcQ&t=42\)/);
assert.match(pdfText,/\/URI\s*\(https:\/\/nexo\.example\/\?abpVideo=/);
const longHtml=path.join(output,'continuation.html');
const longPdf=path.join(output,'continuation.pdf');
const longFixture={...fixtures[0],elements:setSetPieceTacticalMeta(fixtures[0].elements,{...getSetPieceTacticalMeta(fixtures[0].elements),observations:'Revisar el desplazamiento del jugador y la situación del balón. '.repeat(130)})};
const longMarkup=renderToStaticMarkup(React.createElement(Sheet,{items:[longFixture,fixtures[1]],includeVideos:false,baseUrl}));
writeFileSync(longHtml,`<!doctype html><meta charset="utf-8"><style>${css}body{margin:0}svg{max-width:100%}*{box-sizing:border-box}</style><body class="printing-set-piece-preview"><div class="set-piece-preview-overlay abp-library-print-overlay"><div>${longMarkup}</div></div></body>`);
execFileSync(chrome,[...args,`--print-to-pdf=${longPdf}`,pathToFileURL(longHtml).href],{timeout:40000,stdio:'ignore',windowsHide:true});
assert.ok((readFileSync(longPdf).toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length>2,'el texto largo necesita continuación sin ocupar la página inicial de la siguiente acción');
const screenshot=path.join(artifacts,'laboratorio-abp-fichas.png');
execFileSync(chrome,[...args,'--window-size=850,2370',`--screenshot=${screenshot}`,pathToFileURL(html).href],{timeout:40000,stdio:'ignore',windowsHide:true});
const manualFixtures=fixtures.map(item=>({...item,elements:[...item.elements,
  {id:'manual-own',type:'player',x:48,y:35,label:'19',roles:['Rechace'],note:'Atento al rechace.'},
  {id:'manual-linked',type:'player',x:48,y:48,label:'18',player_id:crypto.randomUUID(),roles:['Vigilancia'],note:'Vigila la salida.'},
  {id:'manual-rival',type:'opponent',x:73,y:28,label:'5',roles:['Marca individual']},
]}));
const originals=JSON.stringify(manualFixtures);
const renderMode=(dorsalMode,items=manualFixtures)=>renderToStaticMarkup(React.createElement(Sheet,{items,includeVideos:true,baseUrl,dorsalMode}));
const manual=renderMode('manual');
assert.equal((manual.match(/data-manual-dorsal="true"/g)||[]).length,8);
assert.equal((manual.match(/Código QR del vídeo/g)||[]).length,4);
assert.match(manual,/data-manual-dorsal="true"[^>]*r="3.25"[^>]*fill="#fff"[^>]*stroke="#000"[^>]*stroke-width="0.85"/);
assert.equal((manual.match(/data-participant-side="rival"/g)||[]).length,2);
assert.match(manual,/set-piece-participant-identity[^>]*>5</);
assert.match(manual,/abp-manual-dorsal-line/);
assert.doesNotMatch(manual,/set-piece-participant-identity[^>]*>19</);
assert.match(manual,/Atento al rechace/);
assert.equal(JSON.stringify(manualFixtures),originals);
assert.equal((renderMode('manual',[manualFixtures[0]]).match(/data-manual-dorsal="true"/g)||[]).length,4);
assert.match(renderMode('numbers'),/set-piece-participant-identity[^>]*>19</);
assert.doesNotMatch(renderMode('structure'),/set-piece-participant-identity[^>]*>19</);
const manualHtml=path.join(output,'manual.html');
const safeManual=manual.replace(/src="https:\/\/i\.ytimg\.com\/[^"]+"/g,'src="data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27160%27 height=%2790%27%3E%3Crect width=%27160%27 height=%2790%27 fill=%27%231b3c58%27/%3E%3C/svg%3E"');
writeFileSync(manualHtml,`<!doctype html><meta charset="utf-8"><style>${css}body{margin:0}svg{max-width:100%}*{box-sizing:border-box}</style><body class="printing-set-piece-preview"><div class="set-piece-preview-overlay abp-library-print-overlay"><div>${safeManual}</div></div></body>`);
const manualPdf=path.join(artifacts,'laboratorio-abp-dorsales-manuales.pdf'),manualImage=path.join(artifacts,'laboratorio-abp-dorsales-manuales.png');
execFileSync(chrome,[...args,`--print-to-pdf=${manualPdf}`,pathToFileURL(manualHtml).href],{timeout:40000,stdio:'ignore',windowsHide:true});
const manualPdfText=readFileSync(manualPdf).toString('latin1');
assert.equal((manualPdfText.match(/\/Type\s*\/Page\b/g)||[]).length,2);
assert.match(manualPdfText,/\/URI\s*\(https:\/\/www\.youtube\.com\/watch\?v=dQw4w9WgXcQ&t=42\)/);
assert.match(manualPdfText,/\/URI\s*\(https:\/\/nexo\.example\/\?abpVideo=/);
// A 135 mm por 100 unidades SVG, descontando el borde, quedan 7,63 mm libres.
assert.ok(135*(2*3.25-0.85)/100>=7.5,'ancho interior suficiente para dos dígitos manuscritos');
const singleHtml=path.join(output,'manual-individual.html');
const singlePdf=path.join(artifacts,'laboratorio-abp-dorsales-manuales-individual.pdf');
const singleManual=renderMode('manual',[manualFixtures[0]]).replace(/src="https:\/\/i\.ytimg\.com\/[^"]+"/g,'src="data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27160%27 height=%2790%27%3E%3Crect width=%27160%27 height=%2790%27 fill=%27%231b3c58%27/%3E%3C/svg%3E"');
writeFileSync(singleHtml,`<!doctype html><meta charset="utf-8"><style>${css}body{margin:0}svg{max-width:100%}*{box-sizing:border-box}</style><body class="printing-set-piece-preview"><div class="set-piece-preview-overlay abp-library-print-overlay"><div>${singleManual}</div></div></body>`);
execFileSync(chrome,[...args,`--print-to-pdf=${singlePdf}`,pathToFileURL(singleHtml).href],{timeout:40000,stdio:'ignore',windowsHide:true});
assert.equal((readFileSync(singlePdf).toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length,1);
execFileSync(chrome,[...args,'--window-size=850,1250',`--screenshot=${manualImage}`,pathToFileURL(manualHtml).href],{timeout:40000,stdio:'ignore',windowsHide:true});
console.log('ABP PDF: dos hojas, QR local, enlaces clicables y referencias opcionales. '+pdf);
