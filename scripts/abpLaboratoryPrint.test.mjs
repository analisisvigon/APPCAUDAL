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

const root = path.resolve(import.meta.dirname, '..');
const laboratoryUi = readFileSync(path.join(root, 'src/components/library/SetPieceLaboratory.jsx'), 'utf8');
assert.match(laboratoryUi, /value="locker">Ficha de vestuario/, 'vista previa deja elegir ficha de vestuario');
assert.match(laboratoryUi, /value="technical">Ficha t[eé]cnica/, 'vista previa deja elegir ficha técnica');
assert.match(laboratoryUi, /printFormat=\{printFormat\}/, 'la modalidad elegida se transmite al render de impresión');
const vite = await createServer({ configFile: false, plugins: [react()], optimizeDeps: { disabled: true }, server: { middlewareMode: true }, logLevel: 'error' });
let Sheet;
try { ({ default: Sheet } = await vite.ssrLoadModule('/src/components/library/AbpLaboratoryPrintSheet.jsx')); }
finally { await vite.close(); }
const chrome = [process.env.CHROME_PATH, 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'].filter(Boolean).find(existsSync);
assert.ok(chrome, 'Chrome o Edge requerido para validar los PDF');

const baseUrl = 'https://nexo.example/';
const videoId = '22222222-2222-4222-8222-222222222222';
const createFixture = (type, index) => {
  const draft = createSetPieceLaboratoryDraft(type);
  const players = [
    { id: 'player-a', type: 'player', x: 30, y: 28, label: '8', roles: ['Primer palo', 'Bloqueo'], sequenceOrder: 1, note: 'Atacar la zona cercana con una temporización coordinada.' },
    { id: 'player-b', type: 'player', x: 65, y: 40, label: '9', roles: ['Primer palo'], note: 'Atacar el mismo rol desde atrás; mantener distancia y ajustar el desmarque al golpeo. '.repeat(5) },
    { id: 'player-note-only', type: 'player', x: 48, y: 51, label: '14', note: 'Jugador sin función asignada, pero con consigna individual registrada.' },
    { id: 'player-role-only', type: 'player', x: 52, y: 60, label: '6', roles: ['Vigilancia'] },
    { id: 'rival', type: 'opponent', x: 72, y: 28, label: '5', roles: ['Marca individual'], note: 'Referente rival.' },
    { id: 'arrow', type: 'arrow', x1: 30, y1: 28, x2: 55, y2: 16 },
  ];
  const meta = getSetPieceTacticalMeta(draft.elements);
  return {
    ...draft,
    id: `synthetic-play-${index}`,
    nombre: index ? 'Defensa mixta · segundo palo' : 'Córner · bloqueo primer palo',
    elements: setSetPieceTacticalMeta(players, {
      ...meta,
      signal: index ? 'Brazo arriba' : 'Dos dedos',
      objective: 'Proteger la zona de remate y anticipar el segundo balón.',
      generalInstruction: 'El primer movimiento libera espacio. Mantener distancias de seguridad.',
      whenToUse: 'Cuando el rival defiende en zona y deja libre el segundo palo.',
      observations: 'Ajustar la distancia de partida según el golpeo.',
      deliveryType: 'closed',
      libraryZone: index ? '' : 'Primer palo',
      libraryMechanism: index ? '' : 'Bloqueo',
      libraryMarking: 'Mixto',
      tags: ['Segunda jugada'],
    }),
    videoReferences: [
      { id: `33333333-3333-4333-8333-33333333333${index}`, source: 'url', title: 'Ejemplo de referencia (sintético)', description: 'Secuencia y coordinación.', url: 'https://youtu.be/dQw4w9WgXcQ', startSeconds: 42 },
      { id: `44444444-4444-4444-8444-44444444444${index}`, source: 'upload', title: 'Vídeo propio de prueba', description: 'Enlace privado estable de ejemplo.', assetId: videoId, startSeconds: 15 },
    ],
  };
};
const fixtures = [createFixture('corner_ofensivo', 0), createFixture('corner_defensivo', 1)];
const sourceSnapshot = JSON.stringify(fixtures);
const render = (props = {}) => renderToStaticMarkup(React.createElement(Sheet, { items: fixtures, includeVideos: true, baseUrl, ...props }));
const markup = render();
assert.equal((markup.match(/Código QR del vídeo/g) || []).length, 4, 'cada referencia usa su QR');
assert.match(markup, /abpVideo=22222222-2222-4222-8222-222222222222/, 'conserva el enlace privado autenticado');
assert.match(markup, /watch\?v=dQw4w9WgXcQ&amp;t=42/, 'conserva enlace público y minuto de inicio');
assert.match(markup, /data-participant-id="player-note-only"/, 'incluye nota por identidad estable aunque falte player_id');
assert.match(markup, /Jugador sin función asignada/, 'incluye nota individual aunque no tenga función');
assert.match(markup, /Atacar la zona cercana/, 'mantiene nota individual del elemento de la pizarra');
assert.match(markup, /mantener distancia y ajustar/, 'conserva consignas largas');
assert.equal((markup.match(/data-participant-id="player-a"/g) || []).length, 2, 'separa acciones del dossier por participante aunque el rol coincida');
assert.match(markup, />Función<.*>Consigna individual</s, 'tabla muestra funciones y consignas individualizadas');
assert.match(render({ printFormat: 'locker' }), /data-print-format="locker"/, 'renderiza ficha de vestuario');
assert.match(render({ printFormat: 'locker' }), /abp-library-print-diagram--locker/, 'vestuario prioriza el campo grande');
assert.match(markup, /data-print-format="technical"/, 'renderiza ficha técnica');
assert.match(markup, /Cuándo utilizarla/, 'ficha técnica incorpora cuándo utilizar');
assert.match(markup, /Tipo de saque/, 'imprime tipo de saque existente');
assert.doesNotMatch(render({ includeVideos: false }), /Código QR/, 'permite quitar bloque audiovisual');
assert.doesNotMatch(render({ includeObservations: false }), /Observaciones y ajustes/, 'permite quitar el espacio de anotación');
assert.equal(JSON.stringify(fixtures), sourceSnapshot, 'renderizar no modifica los datos originales');

const manualFixture = { ...fixtures[0], elements: [...fixtures[0].elements, { id: 'manual-player', type: 'player', x: 42, y: 48, label: '19', roles: ['Rechace'], note: 'Atento al rechace.' }] };
const manual = renderToStaticMarkup(React.createElement(Sheet, { items: [manualFixture], includeVideos: true, baseUrl, dorsalMode: 'manual', printFormat: 'technical' }));
assert.match(manual, /abp-print-handwrite-box/, 'manual muestra espacio de dorsal en la tabla');
assert.match(manual, /data-manual-dorsal="true"/, 'manual se traslada al dibujo');
assert.match(manual, /Interior completamente|fill="#fff"/, 'los dorsales manuales conservan interior blanco');
const structure = renderToStaticMarkup(React.createElement(Sheet, { items: [manualFixture], includeVideos: false, baseUrl, dorsalMode: 'structure' }));
assert.doesNotMatch(structure, /class="set-piece-participant-identity"[^>]*>19</, 'solo estructura oculta identificador personal en pizarra');
assert.match(structure, /Atento al rechace/, 'solo estructura conserva la consigna individual');

const output = path.join(root, 'artifacts');
mkdirSync(output, { recursive: true });
const temporary = mkdtempSync(path.join(tmpdir(), 'nexo-abp-redesign-'));
const css = readFileSync(path.join(root, 'src/styles/print.css'), 'utf8');
const safeImages = (html) => html
  .replace('src="/branding/almadina-sc-crest.png"', `src="${pathToFileURL(path.join(root, 'public/branding/almadina-sc-crest.png')).href}"`)
  .replace(/src="https:\/\/i\.ytimg\.com\/[^\"]+"/g, 'src="data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27160%27 height=%2790%27%3E%3Crect width=%27160%27 height=%2790%27 fill=%27%231b3c58%27/%3E%3Cpath d=%27M0 45h160 M80 0v90%27 stroke=%27white%27/%3E%3C/svg%3E"');
const writeHtml = (name, html) => {
  const file = path.join(temporary, `${name}.html`);
  writeFileSync(file, `<!doctype html><meta charset="utf-8"><style>${css}body{margin:0}svg{max-width:100%}*{box-sizing:border-box}</style><body class="printing-set-piece-preview"><div class="set-piece-preview-overlay abp-library-print-overlay"><div>${safeImages(html)}</div></div></body>`);
  return file;
};
const chromeArgs = ['--headless=new', '--disable-gpu', '--no-sandbox', '--disable-extensions', '--no-pdf-header-footer'];
const makePdf = (name, html, expectedMinimumPages = 1) => {
  const source = writeHtml(name, html);
  const pdf = path.join(output, `laboratorio-abp-${name}.pdf`);
  execFileSync(chrome, [...chromeArgs, `--print-to-pdf=${pdf}`, pathToFileURL(source).href], { timeout: 50000, stdio: 'ignore', windowsHide: true });
  const data = readFileSync(pdf).toString('latin1');
  const pages = (data.match(/\/Type\s*\/Page\b/g) || []).length;
  assert.ok(pages >= expectedMinimumPages, `${name}: conserva todas las páginas (${pages})`);
  assert.match(data, /\/MediaBox\s*\[\s*0\s+0\s+594\.\d+\s+841\.\d+\s*\]/, `${name}: página A4 vertical`);
  return { source, pdf, data };
};
const locker = makePdf('ficha-vestuario', render({ items: [fixtures[0]], printFormat: 'locker' }));
const technical = makePdf('ficha-tecnica', render({ items: [fixtures[0]], printFormat: 'technical' }));
const manualPdf = makePdf('dorsales-manuales', renderToStaticMarkup(React.createElement(Sheet, { items: [manualFixture], includeVideos: true, baseUrl, dorsalMode: 'manual', printFormat: 'technical' })));
const dossier = makePdf('dossier-varias-jugadas', render({ printFormat: 'technical' }), 2);
const longText = 'Orientar el cuerpo antes del golpeo, atacar el espacio libre después de la señal y mantener la coordinación con el compañero sin perder la referencia del balón. '.repeat(22);
const longFixture = { ...fixtures[0], videoReferences: [], elements: fixtures[0].elements.map((element) => element.id === 'player-b' ? { ...element, note: longText } : element) };
makePdf('consignas-extensas', render({ items: [longFixture], includeVideos: false, includeObservations: false, printFormat: 'technical' }), 2);
for (const pdf of [locker, technical, manualPdf, dossier]) {
  assert.match(pdf.data, /\/URI\s*\(https:\/\/www\.youtube\.com\/watch\?v=dQw4w9WgXcQ&t=42\)/, 'PDF mantiene enlaces clicables de referencia');
  assert.match(pdf.data, /\/URI\s*\(https:\/\/nexo\.example\/\?abpVideo=/, 'PDF mantiene ruta autenticada de vídeos privados');
}
const makeScreenshot = (name, html, height) => {
  const source = writeHtml(`${name}-preview`, html);
  const screenshot = path.join(output, `laboratorio-abp-${name}.png`);
  execFileSync(chrome, [...chromeArgs, '--window-size=860,' + height, `--screenshot=${screenshot}`, pathToFileURL(source).href], { timeout: 50000, stdio: 'ignore', windowsHide: true });
  assert.ok(readFileSync(screenshot).length > 10000, `${name}: captura de vista previa generada`);
};
makeScreenshot('ficha-vestuario-vista-previa', render({ items: [fixtures[0]], printFormat: 'locker' }), 1250);
makeScreenshot('ficha-tecnica-vista-previa', render({ items: [fixtures[0]], printFormat: 'technical' }), 1250);
makeScreenshot('dorsales-manuales-vista-previa', renderToStaticMarkup(React.createElement(Sheet, { items: [manualFixture], includeVideos: false, baseUrl, dorsalMode: 'manual', printFormat: 'technical' })), 1250);
assert.equal(JSON.stringify(fixtures), sourceSnapshot, 'PDF y vistas previas no alteran jugadas guardadas');
console.log(`ABP print tests passed: A4 portrait locker/technical/manual and ${dossier.pdf}`);
