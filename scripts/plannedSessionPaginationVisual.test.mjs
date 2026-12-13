import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, createServer } from 'vite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { autoPlayerLayout } from '../src/utils/plannedSessionDistributions.js';

const vite = await createServer({ configFile: false, esbuild: { jsx: 'automatic' },
  server: { middlewareMode: true, hmr: false }, appType: 'custom' });
let PlannedSessionPrintPages, PlannedSessionBatchPrintPages;
try {
  ({ PlannedSessionPrintPages } = await vite.ssrLoadModule('/src/components/training/PlannedSessionPrint.jsx'));
  ({ PlannedSessionBatchPrintPages } = await vite.ssrLoadModule('/src/components/training/PlannedSessionBatchPrint.jsx'));
} finally {
  await vite.close();
}
const board = { schemaVersion: 1, board: { pitchType: 'full', elements: [
  { id: 'red', type: 'participant', colorKey: 'red', x: 28, y: 25, label: 'R' },
  { id: 'blue', type: 'participant', colorKey: 'blue', x: 67, y: 46, label: 'A' },
  { id: 'cone', type: 'cone', colorKey: 'orange', x: 48, y: 35 },
  { id: 'arrow', type: 'arrow', colorKey: 'white', x1: 28, y1: 25, x2: 67, y2: 46 },
] } };
const longMaterial = 'Balones, conos, petos, picas y miniporterías. '.repeat(45);
const task = (id, name, material = '') => ({
  id: `${id}-task`, kind: 'library_task', sourceTaskId: `${id}-source`, minutes: '15',
  snapshot: { snapshot_version: 1, source_task_id: `${id}-source`, working: {}, source: {
    name, description: 'Organización breve y clara. Los jugadores mantienen las distancias y progresan con apoyos.',
    exercise_rules: 'Máximo dos toques. Tras pérdida, presión inmediata.',
    tactical_content_offensive: 'Generar línea de pase y ocupar amplitud.',
    tactical_content_defensive: 'Cerrar carril central y orientar fuera.',
    material, editor_payload: board,
  } }, working: {},
});
const slots = [
  { id: 'activation', phase: 'activation', duration: '15', items: [task('activation', 'Activación con balón', longMaterial)] },
  { id: 'main-1', phase: 'main', duration: '20', items: [task('main-1', 'Conservación por zonas')] },
  { id: 'main-2', phase: 'main', duration: '20', items: [task('main-2', 'Finalización tras progresión')] },
  { id: 'main-3', phase: 'main', duration: '10', items: [
    { id: 'free-images', kind: 'free', title: 'Actividad con imágenes', description: 'Repetir el recorrido indicado.' },
  ] },
];
for (const slot of slots) for (const item of slot.items) {
  item.objectiveEntries = [{ id: 'coverage', name: 'Coberturas' }, { id: 'cross', name: 'Defensa de centros laterales', primary: true }];
}
const specific = ['goalkeeper','centre_back','right_back','holding_midfield','right_winger','centre_forward'];
const natural = { goalkeeper: 'goalkeeper', centre_back: 'defender', right_back: 'defender',
  holding_midfield: 'midfielder', right_winger: 'forward', centre_forward: 'forward' };
const roster = Array.from({ length: 24 }, (_, index) => ({
  player_id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
  player_name_snapshot: `Jugador completo ${index + 1}`,
  player_shirt_name_snapshot: `J${index + 1}`,
  position_key_snapshot: natural[specific[index % specific.length]],
  specific_position_key_snapshot: specific[index % specific.length],
}));
const positionById = new Map(roster.map((player) => [player.player_id, player.specific_position_key_snapshot]));
const distribution = { formation_key: '4-3-3',
  player_layout: autoPlayerLayout(roster, positionById, '4-3-3'), specific_positions_snapshot: [],
  space_zones: slots.map((slot, index) => ({
  slot_id: slot.id, x: 4 + index * 23, y: 10 + index * 8, w: 20, h: 20,
  color: ['blue','red','green','yellow'][index], provisional: false,
})) };
const session = {
  id: 'dense-session', editor: { id: 'dense-session', session_date: '2026-11-29', session_number: 2,
    header: { starts_at: '10:00', location: 'Campo principal', period_label: 'Competición',
      morphology_pattern: '', next_opponent_label: 'Rival',
      objectives: 'Mejorar la progresión, la presión tras pérdida y la finalización.',
      material: 'Balones, conos, petos, picas y miniporterías.', notes: 'Controlar cargas.',
      staff_observations: 'Sesión revisada.' }, slots },
  roster, guests: [], availability: {}, distribution, playerDistribution: distribution, positionById,
  fieldDimensions: { length_m: 105, width_m: 60 },
  exerciseDimensions: Object.fromEntries(slots.map((slot) => [slot.id, { length_m: 30, width_m: 25 }])),
  mcNumber: '12', sessionValue: '8', libraryTaskImages: {},
  activityImages: { 'free-images': [800, 1200, 600].map((width) => ({
    id: String(width), originalName: 'Recorrido',
    signedUrl: 'data:image/svg+xml,' + encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="900"><rect width="100%" height="100%" fill="skyblue" stroke="navy" stroke-width="12"/></svg>`),
  })) },
};
const selected = { team_name: 'Al-Madina SC Sub-23', label: '2026/2027' };
const documentCss = readFileSync('src/components/training/plannedSessionDocument.css', 'utf8');
const imageCss = readFileSync('src/components/training/plannedSessionActivityImageGrid.css', 'utf8');
const css = readFileSync('src/components/training/plannedSessionPrint.css', 'utf8');
const measurementSource = readFileSync('src/utils/plannedSessionPrintLayout.js', 'utf8').replace(/^export /gm, '');
assert.match(documentCss, /> span:not\(\.planned-sheet-print-text\)/,
  'la copia imprimible de campos multilínea debe permanecer oculta en el editor');
assert.doesNotMatch(documentCss, /planned-sheet-material-field\s*>\s*\.planned-sheet-field\s*\{[^}]*height:\s*100%/s,
  'el campo Material no debe ocupar el 100 % y superponer sus controles al roster');
assert.match(css, /\.planned-print-task-content\s*\{[^}]*grid-template-columns:\s*60%\s+40%/s,
  'los ejercicios conservan la proporción aproximada 60/40');
const output = mkdtempSync(path.join(tmpdir(), 'nexo-session-pagination-'));
const chrome = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/chromium', '/usr/bin/google-chrome']
  .filter(Boolean).find(existsSync);
assert.ok(chrome, 'Chrome/Edge required for visual pagination checks');

let memorySample;
for (const [batch, count] of [[false, 1], [false, 2], [false, 3], [true, 3]]) {
  const example = structuredClone(session);
  example.activityImages['free-images'] = example.activityImages['free-images'].slice(0, count);
  if (count === 1) {
    for (const slot of example.editor.slots) for (const item of slot.items) delete item.objectiveEntries;
  }
  if (count === 2) {
    example.editor.slots[2].items[0].working = { description: '', editor_payload: {
      ...board, board: { ...board.board, elements: [{ id: 'local', type: 'text', label: 'PIZARRA LOCAL', x: 25, y: 30 }] },
    } };
    example.libraryTaskImages['main-2-task'] = example.activityImages['free-images'];
    memorySample = example;
  }
  if (process.argv.includes('--memory-only')) continue;
  const markup = renderToStaticMarkup(batch
    ? React.createElement(PlannedSessionBatchPrintPages, { sessions: [example, { ...example, id: 'dense-session-2',
      editor: { ...example.editor, id: 'dense-session-2', session_number: 3 } }], selected })
    : React.createElement(PlannedSessionPrintPages, { ...example, selected }));
  assert.equal((markup.match(/class="planned-print-pages"/g) || []).length, batch ? 2 : 1);
  assert.equal((markup.match(/class="planned-print-sheet /g) || []).length, batch ? 4 : 2,
    'cada sesión de 24 jugadores y 4 ejercicios ocupa exactamente dos hojas');
  assert.doesNotMatch(markup, /<button|<input|<textarea|planned-sheet-material-provenance/,
    'la composición medida no contiene controles del editor');
  assert.doesNotMatch(markup, new RegExp(longMaterial.slice(0, 80)),
    'el material de ejercicios no se duplica fuera de la cabecera');
  assert.equal((markup.match(/class="planned-print-task-objectives"/g) || []).length, count === 1 ? 0 : batch ? 8 : 4);
  if (count === 2) assert.match(markup, /planned-print-board-with-images[\s\S]*PIZARRA LOCAL/);
  const name = batch ? 'batch' : `individual-${count}`;
  const html = path.join(output, `${name}.html`);
  const pdf = path.join(output, `${name}.pdf`);
  const png = path.join(output, `${name}.png`);
  writeFileSync(html, `<!doctype html><html><head><meta charset="utf-8"><style>${documentCss}\n${imageCss}\n${css}
    body{margin:0}.planned-print-pages{visibility:visible}.planned-print-pages:not(:last-child)>.planned-print-sheet:last-child{break-after:page}
    </style><script>${measurementSource}
    window.addEventListener('load', () => {
      for (const page of document.querySelectorAll('.planned-print-pages')) {
        for (const density of ['compact', 'normal']) {
          page.dataset.density = density;
          if (density === 'compact' && ${count} === 1) {
            // Reproduce the occupied header, roster and legend heights reported
            // for session 1. Content and natural exercise heights stay intact.
            const cover = page.querySelector('.planned-print-sheet');
            const identity = cover.querySelector('.planned-print-identity');
            const meta = cover.querySelector('.planned-print-meta');
            const details = cover.querySelector('.planned-print-cover-details');
            identity.style.height = (233.42 - meta.offsetHeight - details.offsetHeight) + 'px';
            const roster = cover.querySelector('.planned-print-roster');
            const legend = cover.querySelector('.planned-distribution-legend');
            roster.style.minHeight = '146.23px';
            legend.style.minHeight = '53.01px';
            const limit = cover.getBoundingClientRect().bottom - parseFloat(getComputedStyle(cover).paddingBottom);
            if ([...cover.querySelectorAll('.planned-print-cover-lower, .planned-distribution-board > *, .planned-print-exercise')]
              .some(node => node.getBoundingClientRect().bottom > limit + 1)) document.documentElement.dataset.coverOverflow = 'true';
            for (const node of [identity, roster, legend]) node.removeAttribute('style');
          }
          const tasks = page.querySelector('[data-print-slot-id="main-3"] .planned-print-tasks');
          const photos = [...tasks.querySelectorAll('figure img')];
          const fits = photos.length === ${count} && photos.every(img => {
            const cell = img.parentElement.getBoundingClientRect();
            const photo = img.getBoundingClientRect();
            return img.naturalWidth && photo.height > 0 && photo.width > 0 &&
              getComputedStyle(img).objectFit === 'contain' &&
              photo.top >= cell.top - 1 && photo.bottom <= cell.bottom + 1 &&
              photo.left >= cell.left - 1 && photo.right <= cell.right + 1;
          });
          if (!fits || tasks.scrollHeight > tasks.clientHeight + 1) document.documentElement.dataset.photoOverflow = density;
        }
        delete page.dataset.density;
      }
      const report = plannedSessionPrintReport(document.body);
      const issues = fitPlannedSessionPrint(document.body);
      document.documentElement.dataset.appOverflowCount = issues.length;
      document.documentElement.dataset.appOverflows = JSON.stringify(report.compact.issues);
      document.documentElement.dataset.pageSizes = JSON.stringify([...document.querySelectorAll('.planned-print-pages')].map((page, index) => {
        const density = page.dataset.density || 'normal';
        return report[density].measurements.slice(index * 2, index * 2 + 2).map(sheet => ({
          page: sheet.page, usable: +sheet.availablePx.toFixed(2), occupied: +sheet.occupiedPx.toFixed(2),
          excess: +sheet.excessPx.toFixed(2), density,
          boxesPastMargin: sheet.blocks.filter(block => block.excessBelowMarginPx > 1)
            .map(block => [block.element, +block.excessBelowMarginPx.toFixed(2)]),
        }));
      }));
    });
    </script><style>
    </style></head><body>${markup}<script>window.addEventListener('load',()=>{const epsilon=4;const overflows=[];[...document.querySelectorAll('.planned-print-sheet')].forEach((sheet,sheetIndex)=>{const box=sheet.getBoundingClientRect();const style=getComputedStyle(sheet);const bottom=box.bottom-(parseFloat(style.paddingBottom)||0);const right=box.right-(parseFloat(style.paddingRight)||0);if(sheet.scrollHeight>sheet.clientHeight+epsilon||sheet.scrollWidth>sheet.clientWidth+epsilon)overflows.push({selector:'.planned-print-sheet',sheetIndex,classes:sheet.className,rect:[box.left,box.top,box.right,box.bottom],client:[sheet.clientWidth,sheet.clientHeight],scroll:[sheet.scrollWidth,sheet.scrollHeight],children:[...sheet.children].map(node=>{const rect=node.getBoundingClientRect();return {selector:node.tagName.toLowerCase()+'.'+[...node.classList].join('.'),rect:[rect.left,rect.top,rect.right,rect.bottom],client:[node.clientWidth,node.clientHeight],scroll:[node.scrollWidth,node.scrollHeight]}})});for(const node of sheet.querySelectorAll('.planned-print-exercise,.planned-print-roster,.planned-print-field,.planned-print-tasks,.planned-print-task,.planned-print-task-content,.planned-print-development,.planned-print-graphic,img,svg')){const rect=node.getBoundingClientRect();if(node.scrollHeight>node.clientHeight+epsilon||node.scrollWidth>node.clientWidth+epsilon||rect.bottom>bottom+epsilon||rect.right>right+epsilon)overflows.push({selector:node.tagName.toLowerCase()+'.'+[...node.classList].join('.'),sheetIndex,rect:[rect.left,rect.top,rect.right,rect.bottom],sheet:[box.left,box.top,right,bottom],client:[node.clientWidth,node.clientHeight],scroll:[node.scrollWidth,node.scrollHeight],transform:getComputedStyle(node).transform,parent:node.parentElement?.className||''});}});document.documentElement.dataset.overflowCount=String(overflows.length);document.documentElement.dataset.overflows=JSON.stringify(overflows);});</script></body></html>`);
  const dom = execFileSync(chrome, ['--headless=new','--disable-gpu','--no-sandbox','--disable-extensions',
    '--dump-dom',pathToFileURL(html).href], { timeout: 30000, encoding: 'utf8', stdio: ['ignore','pipe','ignore'] });
  assert.match(dom, /data-overflow-count="0"/, `${name}: ningún bloque debe desbordar el A4 real. Diagnóstico: ${dom.match(/data-overflows="([^"]*)"/)?.[1] || 'no disponible'}`);
  assert.match(dom, /data-app-overflow-count="0"/, `${name}: validador real. ${dom.match(/data-app-overflows="([^"]*)"/)?.[1]}`);
  console.log(name, dom.match(/data-page-sizes="([^"]*)"/)?.[1].replaceAll('&quot;', '"'));
  execFileSync(chrome, ['--headless=new','--disable-gpu','--no-sandbox','--disable-extensions',
    '--no-pdf-header-footer',`--print-to-pdf=${pdf}`,pathToFileURL(html).href], { timeout: 30000, stdio: 'pipe' });
  const pdfBytes = readFileSync(pdf).toString('latin1');
  assert.ok(!dom.includes('data-cover-overflow='), 'caben las alturas de portada medidas en la sesión 1');
  assert.ok(!dom.includes('data-photo-overflow='), 'cada imagen y su tarea caben en ambas densidades');
  assert.equal((pdfBytes.match(/\/Type\s*\/Page\b/g) || []).length, batch ? 4 : 2);
  const mediaBoxes = [...pdfBytes.matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g)];
  assert.equal(mediaBoxes.length, batch ? 4 : 2);
  assert.ok(mediaBoxes.every((match) => Number(match[1]) > Number(match[2])
    && Math.abs(Number(match[1]) - 841.89) < 1 && Math.abs(Number(match[2]) - 595.28) < 1),
  'cada página PDF debe ser A4 horizontal real');
  execFileSync(chrome, ['--headless=new','--disable-gpu','--no-sandbox','--disable-extensions',
    `--window-size=1600,${batch ? 3400 : 1800}`,`--screenshot=${png}`,pathToFileURL(html).href], { timeout: 30000, stdio: 'pipe' });
}

const entryPath = 'nexo-memory-training-fixture.js';
const memoryBuild = await build({ configFile: false, base: './', esbuild: { jsx: 'automatic' }, logLevel: 'error',
  build: { write: false, cssCodeSplit: false, rollupOptions: {
    input: entryPath, output: { format: 'iife', inlineDynamicImports: true },
  } }, plugins: [{
    name: 'memory-training-visual-fixture',
    resolveId(id) { return id === entryPath ? '\0' + entryPath : null; },
    load(id) {
      if (id !== '\0' + entryPath) return null;
      return `
        import { jsPDF } from 'jspdf';
        import { fillSeasonMemoryTrainingPages } from '/src/seasonMemory/seasonMemoryTrainingPdf.jsx';
        import { plannedSessionPrintReport } from '/src/utils/plannedSessionPrintLayout.js';
        import '/src/components/training/plannedSessionDocument.css';
        const session = ${JSON.stringify(memorySample)};
        session.positionById = new Map(${JSON.stringify([...memorySample.positionById])});
        const result = document.getElementById('result');
        const pdf = new jsPDF({orientation: 'landscape', unit: 'mm', format: 'a4'});
        pdf.addPage('a4', 'landscape');
        let measurements;
        const observer = new MutationObserver(() => {
          const printable = document.querySelector('.planned-print-pages');
          if (!printable) return;
          observer.disconnect();
          measurements = plannedSessionPrintReport(printable).compact.measurements.map(page => ({
            usable: page.availablePx, occupied: page.occupiedPx, excess: page.excessPx, blockers: page.blockers,
          }));
        });
        observer.observe(document.body, { childList: true, subtree: true });
        async function renderMemory() { try {
          await fillSeasonMemoryTrainingPages({ pdf, sessions: [session],
            context: {teamName: 'Equipo de prueba', seasonLabel: '2026/27'}, pageMap: new Map([[session.id, 1]]) });
          const pages = pdf.internal.pages.slice(1);
          if (pages.length !== 2 || !pages.every(page => page.some(command => command.startsWith('/I') && command.endsWith(' Do')))) {
            throw Error('Memoria no capturó las dos fichas');
          }
          result.textContent = 'memoria-validada';
        } catch (error) {
          result.textContent = error.message + ' ' + JSON.stringify(measurements);
        } }
        renderMemory();
      `;
    },
  }] });
const files = memoryBuild.output;
for (const file of files) {
  const filename = path.join(output, file.fileName);
  if (path.dirname(filename) !== output) mkdirSync(path.dirname(filename), { recursive: true });
  writeFileSync(filename, file.type === 'asset' ? file.source : file.code);
}
const tags = files.flatMap(file => file.type === 'chunk' && file.isEntry
  ? `<script defer src="${file.fileName}"></script>`
  : file.fileName.endsWith('.css') ? `<link rel="stylesheet" href="${file.fileName}">` : []);
const memoryHtml = path.join(output, 'memoria.html');
writeFileSync(memoryHtml, `<!doctype html><meta charset="utf-8"><p id="result">pendiente</p>${tags.join('')}`);
const memoryDom = execFileSync(chrome, ['--headless=new', '--disable-gpu', '--no-sandbox', '--disable-extensions',
  '--virtual-time-budget=20000', '--dump-dom', pathToFileURL(memoryHtml).href],
{ timeout: 50000, encoding: 'utf8' });
assert.match(memoryDom, /<p id="result">memoria-validada<\/p>/, memoryDom.match(/<p id="result">([^<]+)<\/p>/)?.[1]);
console.log(`planned session pagination visual and Memory capture tests passed: ${output}`);
