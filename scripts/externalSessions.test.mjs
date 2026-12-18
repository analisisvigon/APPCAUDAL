import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { blankExternalActivity, newExternalSession, copyExternalSession, externalIssues, externalObjectives, externalPrintData, snapshotExternalTask, updateExternalActivity, externalRoster, externalDistribution } from '../src/utils/externalSessions.js';
import { listExternalSessions, saveExternalSession, loadExternalSession, deleteExternalSession, hydrateExternalSession } from '../src/data/externalSessionsStore.js';
import { plannedSessionArtwork } from '../src/utils/plannedSessionArtwork.js';

const source = newExternalSession();
source.title = 'Observación técnica'; source.observed_team = 'Equipo observado'; source.category = 'Sub-19'; source.coach = 'Entrenadora'; source.player_count = '18'; source.goalkeeper_count = '2';
source.document.editor.session_date = '2024-06-10'; source.document.editor.header.location = 'Campo exterior';
source.document.editor.header.objectives = 'Presión';
source.document.groups = 'Grupo azul y grupo rojo'; source.document.roster = externalRoster('Observado 1\nObservado 2');
const board = { schemaVersion: 1, board: { pitchType: 'full', elements: [{ id: 'p', type: 'participant', x: 25, y: 30, colorKey: 'blue', label: '9' }] } };
const library = { id: crypto.randomUUID(), name: 'Tarea guardada', description: 'Circulación', duration_minutes: 10, series_count: 2, minutes_per_series: 5, editor_payload: board, objectiveEntries: [{ id: 'obj', name: 'Progresión' }] };
const item = snapshotExternalTask(crypto.randomUUID(), library);
const free = { ...blankExternalActivity(), title: 'Rondo observado', description: 'Conservar el balón', externalObjectives: ['Amplitud', 'Apoyos'], working: { editor_payload: board } };
let activation = { id: crypto.randomUUID(), phase: 'activation', duration: '10', items: [item] };
activation = updateExternalActivity(activation, item.id, 'series_count', '3');
assert.equal(activation.items[0].minutes, '15'); assert.equal(activation.duration, '15');
assert.equal(library.series_count, 2);
const main = { id: crypto.randomUUID(), phase: 'main', duration: '10', items: [free] };
source.document.editor.slots = [activation, main];
source.document.distribution = externalDistribution(source.document);
source.document.exerciseDimensions[main.id] = { length_m: 25, width_m: 20 };
source.document.activityImages[free.id] = [{ id: 'image', originalName: 'observacion.png', signedUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR3sAAAAASUVORK5CYII=' }];
assert.deepEqual(externalIssues(source), []);
assert.deepEqual(externalObjectives(source.document.editor), ['Presión', 'Progresión', 'Amplitud', 'Apoyos']);
assert.equal(plannedSessionArtwork(free, source.document.activityImages[free.id]).hasBoard, true);
const copy = copyExternalSession(source); copy.document.editor.slots[0].items[0].working.series_count = 9;
assert.notEqual(copy.id, source.id); assert.equal(source.document.editor.slots[0].items[0].working.series_count, 3);
const noDate = newExternalSession(); noDate.title = 'Sin fecha'; noDate.observed_team = 'Otro equipo'; assert.deepEqual(externalIssues(noDate), []);

// Model the API contract, including owner filtering and compare-and-swap updates.
const database = new Map();
function clientFor(actor) {
  return { from(table) {
    assert.equal(table, 'external_training_sessions');
    const filters = []; let action = 'select', payload, range = [0, Infinity];
    const query = {
      select() { return query; }, eq(key, value) { filters.push([key, value]); return query; }, order() { return query; },
      range(from, to) { range = [from, to]; return query; }, insert(value) { action = 'insert'; payload = value; return query; },
      update(value) { action = 'update'; payload = value; return query; }, delete() { action = 'delete'; return query; },
      single() { return execute(true); }, maybeSingle() { return execute(true); }, then(resolve, reject) { return execute(false).then(resolve, reject); },
    };
    async function execute(single) {
      let rows = [...database.values()].filter(row => row.author_user_id === actor && filters.every(([key, value]) => row[key] === value));
      if (action === 'insert') {
        if (payload.author_user_id !== actor) return { error: { code: '42501' } };
        const row = { ...structuredClone(payload), revision: 1 }; database.set(row.id, row); rows = [row];
      } else if (action === 'update') rows = rows.map(row => { const changed = { ...row, ...structuredClone(payload) }; database.set(row.id, changed); return changed; });
      else if (action === 'delete') rows.forEach(row => database.delete(row.id));
      return { data: structuredClone(single ? rows[0] || null : rows.slice(range[0], range[1] + 1)), error: null };
    }
    return query;
  } };
}
const a = clientFor('author-a'), b = clientFor('author-b');
const saved = hydrateExternalSession(await saveExternalSession(a, 'author-a', source));
assert.equal(saved.revision, 1);
assert.deepEqual((await loadExternalSession(a,'author-a',source.id)).document, source.document);
assert.equal((await listExternalSessions(b,'author-a')).length, 0);
assert.equal(await loadExternalSession(b,'author-a',source.id), null);
await assert.rejects(saveExternalSession(b,'author-a',saved), /cambió/);
await assert.rejects(deleteExternalSession(b,'author-a',saved), /cambió/);
const edited = await saveExternalSession(a,'author-a',{ ...saved, title: 'Título editado' }); assert.equal(edited.revision,2);
await assert.rejects(saveExternalSession(a,'author-a',saved), /cambió/);
const duplicated = await saveExternalSession(a,'author-a',copy); assert.equal((await listExternalSessions(a,'author-a')).length,2);
await deleteExternalSession(a,'author-a',duplicated); assert.equal((await listExternalSessions(a,'author-a')).length,1);
const sql = readFileSync('supabase_external_sessions_MANUAL.sql','utf8');
assert.match(sql,/force row level security/i); assert.match(sql,/revoke all .* from public, anon, authenticated/i);
assert.equal((sql.match(/author_user_id = \(select auth.uid\(\)\)/g) || []).length,5);
assert.doesNotMatch(sql,/alter table public\.(planned_|club_|training_task)/i);

// Verify the actual print components in both individual and batch composition.
const vite = await createServer({ configFile: false, esbuild: { jsx: 'automatic' }, server: { middlewareMode: true, hmr: false }, appType: 'custom' });
let PlannedSessionBatchPrintPages, copyExternalToTeam, saveExternalActivityAsTask;
try {
  ({ PlannedSessionBatchPrintPages } = await vite.ssrLoadModule('/src/components/training/PlannedSessionBatchPrint.jsx'));
  ({ copyExternalToTeam, saveExternalActivityAsTask } = await vite.ssrLoadModule('/src/components/training/externalSessionTransfers.jsx'));
} finally {
  await vite.close();
}
const context = { id: crypto.randomUUID(), club_id: crypto.randomUUID(), status: 'open', starts_on: '2025-01-01', ends_on: '2025-12-31' };
const officialId = crypto.randomUUID();
const rpcCalls = [];
let revision = 1, mcNumber = null, savedPayload = null;
const officialClient = {
  async rpc(name, payload) {
    rpcCalls.push({ name, payload });
    switch (name) {
      case 'can_write_club_team_season': return { data: true };
      case 'training_objectives_phase2_scope_v1': return { data: { canWrite: false, canReadCatalog: false } };
      case 'planned_session_free_video_links_ready_v1':
      case 'planned_task_series_ready_v1':
      case 'planned_task_content_ready_v1': return { data: true };
      case 'planned_session_roster_sync_ready_v1': return { data: false };
      case 'create_planned_session_draft': return { data: officialId };
      case 'save_planned_session_classification_v2': savedPayload = payload.p_payload; return { data: ++revision };
      case 'save_planned_session_exercise_dimensions_v12': return { data: ++revision };
      case 'save_planned_session_mc_v4': mcNumber = payload.p_mc_number; return { data: ++revision };
      case 'create_shared_training_task_v1': return { data: { ...payload.p_task_payload, id: payload.p_task_id, club_id: context.club_id, author_user_id: 'author-a' } };
      default: throw new Error('RPC inesperada: ' + name);
    }
  },
  from(table) {
    const query = { select() { return query; }, eq() { return query; }, order() { return query; },
      limit: async () => ({ data: [], error: null }),
      single: async () => ({ data: { id: officialId, revision, planning_state: 'draft', session_number: null, mc_number: mcNumber, session_date: savedPayload?.p_session_date, ...savedPayload?.p_header }, error: null }),
      then(resolve) { const data = table === 'planned_session_slots' ? savedPayload.p_slots : table === 'planned_session_items' ? savedPayload.p_slots.flatMap(slot => slot.items.map(item => ({ ...item, slot_id: slot.id }))) : []; resolve({ data, error: null }); } };
    return query;
  },
};
const withoutAssets = structuredClone(source);
withoutAssets.document.activityImages = {};
withoutAssets.document.editor.slots[0].items[0].snapshot.source.editor_payload = {};
withoutAssets.document.editor.slots[1].items[0].working.editor_payload = {};
const imported = await copyExternalToTeam(officialClient, 'author-a', context, withoutAssets, '2025-05-01', '4');
assert.equal(imported.id,officialId);
const officialSave = rpcCalls.find(call => call.name === 'save_planned_session_classification_v2').payload.p_payload;
assert.equal(officialSave.p_requested_number,null);
assert.equal(officialSave.p_session_date,'2025-05-01');
assert.equal(officialSave.p_slots.length,2);
assert.notEqual(officialSave.p_slots[0].id,activation.id);
assert.notEqual(officialSave.p_slots[0].items[0].id,item.id);
assert.equal(officialSave.p_slots[0].items[0].free_title,'Tarea guardada');
assert.match(officialSave.p_slots[0].items[0].free_comments,/3 series/);
assert.match(officialSave.p_header.objectives,/Amplitud/);
assert.doesNotMatch(JSON.stringify(officialSave),/Observado 1|Observado 2/);
assert.ok(!rpcCalls.some(call => /confirm_planned|realization|availability/.test(call.name)));
assert.equal(source.document.editor.session_date,'2024-06-10');
await assert.rejects(copyExternalToTeam({ rpc: async () => ({ data: false }) }, 'author-a', context, withoutAssets, '2025-05-01', '4'), /no permite escribir/);
const task = await saveExternalActivityAsTask(officialClient,'author-a',context,source,activation,activation.items[0],'Presión');
assert.equal(task.name,'Tarea guardada');
const taskPayload = rpcCalls.find(call => call.name === 'create_shared_training_task_v1').payload.p_task_payload;
assert.equal(taskPayload.series_count,3);
assert.equal(taskPayload.editor_payload.board.elements.length,1);
assert.ok(!Object.hasOwn(taskPayload,'author_user_id'));
const second = copyExternalSession(source); second.observed_team = 'Segundo club observado'; second.document.editor.session_date = '2025-01-03';
const markup = renderToStaticMarkup(React.createElement(PlannedSessionBatchPrintPages,{ sessions:[externalPrintData(source),externalPrintData(second)],selected:{team_name:'Equipo activo',label:'Temporada activa'},leagueLogoUrl:'https://example.test/escudo-activo.png' }));
assert.equal((markup.match(/class="planned-print-pages"/g)||[]).length,2);
assert.equal((markup.match(/class="planned-print-sheet /g)||[]).length,4);
for (const value of ['Equipo observado','Segundo club observado','Entrenadora','Rondo observado','Tarea guardada','Amplitud','Apoyos','Grupo azul','Observado 1','observacion.png','15 min']) assert.ok(markup.includes(value),value);
assert.doesNotMatch(markup,/Equipo activo|Temporada activa|escudo-activo|Nº sesión|Microciclo|Lesionados|VALOR \(0–10\)/);
const chrome = [process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium'].filter(Boolean).find(existsSync);
if (chrome) {
  const dir = mkdtempSync(path.join(tmpdir(),'nexo-external-print-'));
  const css = ['plannedSessionDocument.css','plannedSessionActivityImageGrid.css','plannedSessionPrint.css'].map(name=>readFileSync(`src/components/training/${name}`,'utf8')).join('\n');
  const measure = readFileSync('src/utils/plannedSessionPrintLayout.js','utf8').replace(/^export /gm,'');
  const html = path.join(dir,'external.html');
  writeFileSync(html,`<!doctype html><html><head><meta charset="utf-8"><style>${css} body{margin:0}.planned-print-pages{visibility:visible}</style></head><body><div class="planned-print-batch-portal">${markup}</div><script>${measure}\nwindow.addEventListener('load',()=>{const issues=fitPlannedSessionPrint(document.body);document.body.dataset.issues=JSON.stringify(issues);});</script></body></html>`);
  const dom = execFileSync(chrome,['--headless=new','--disable-gpu','--no-sandbox','--disable-extensions','--dump-dom',pathToFileURL(html).href],{encoding:'utf8',timeout:30000,windowsHide:true,stdio:['ignore','pipe','ignore']});
  assert.match(dom,/data-issues="\[\]"/,dom.match(/data-issues="[^"]*"/)?.[0]);
  const pdf = path.join(dir,'external.pdf');
  execFileSync(chrome,['--headless=new','--disable-gpu','--no-sandbox','--disable-extensions','--no-pdf-header-footer',`--print-to-pdf=${pdf}`,pathToFileURL(html).href],{timeout:30000,windowsHide:true,stdio:'ignore'});
  const pdfText = readFileSync(pdf).toString('latin1');
  assert.equal((pdfText.match(/\/Type\s*\/Page\b/g)||[]).length,4);
  const sizes=[...pdfText.matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g)];
  assert.ok(sizes.length && sizes.every(([,w,h]) => Math.abs(Number(w)-841.89)<3 && Math.abs(Number(h)-595.28)<3));
  console.log('External two-page batch visual validation and four-page A4 PDF passed');
} else console.log('Browser visual validation unavailable');
console.log('External session archive, snapshot, CAS, isolation and print tests passed');
