import assert from 'node:assert/strict';
import {
  confirmPlannedSession, listPlannedLibraryTasks, savePlannedSession, checkPlannedTaskSeries,
  checkPlannedTaskContent,
} from './plannedSessionsStore.js';

const calls = [];
const client = {
  from(table) {
    if (table === 'training_task_media') return {
      select() { return this; }, in() { return this; }, eq() { return this; },
      order() { return this; }, range() { calls.push(['media-page']); return this; },
      then(resolve) { resolve({ data: [], error: null }); },
    };
    assert.equal(table, 'training_tasks');
    const query = {
      select(columns) { calls.push(['select', columns]); return this; },
      eq(column, value) { calls.push(['eq', column, value]); return this; },
      order(column, options) { calls.push(['order', column, options]); return this; },
      then(resolve) { resolve({ data: [
        { id: 'allowed', club_id: 'current', name: 'Rondo' },
        { id: 'other', club_id: 'other', name: 'Ajena' },
      ], error: null }); },
    };
    return query;
  },
  async rpc(name, args) { calls.push(['rpc', name, args]); return { data: 5, error: null }; },
};
assert.deepEqual(await listPlannedLibraryTasks(client, null), []);
const visible = await listPlannedLibraryTasks(client, 'current');
assert.equal(calls.filter(([kind]) => kind === 'media-page').length, 1, 'el selector reutiliza la lectura multimedia');
assert.deepEqual(visible.map((row) => row.id), ['allowed'], 'defensa en profundidad del club');
assert.ok(calls.some((call) => call[0] === 'eq' && call[1] === 'club_id' && call[2] === 'current'));
assert.ok(calls.some((call) => call[0] === 'select' && call[1].includes('editor_payload')));
assert.equal(calls.find((call) => call[0] === 'select')[1].includes('series_count'), false,
  'antes de instalar SQL no se consultan columnas nuevas');
await listPlannedLibraryTasks(client, 'current', true);
assert.ok(calls.filter((call) => call[0] === 'select').at(-1)[1].includes('series_count'));
await listPlannedLibraryTasks(client, 'current', true, true);
assert.ok(calls.filter((call) => call[0] === 'select').at(-1)[1].includes('exercise_rules'));
const mediaPages = [];
const mediaRows = Array.from({ length: 501 }, (_, index) => ({
  id: `media-${index}`, task_id: 'allowed', kind: index < 500 ? 'image' : 'video',
  source: 'url', original_url: `https://example.test/${index}`, title: `Recurso ${index}`,
}));
const paginated = await listPlannedLibraryTasks({ ...client, from(table) {
  if (table !== 'training_task_media') return client.from(table);
  return { select() { return this; }, in() { return this; }, order() { return this; },
    async range(start, end) {
      mediaPages.push([start, end]);
      return { data: mediaRows.slice(start, end + 1), error: null };
    } };
} }, 'current');
assert.deepEqual(mediaPages, [[0, 499], [500, 999]]);
assert.equal(paginated[0].representationImage.length, 4);
assert.equal(paginated[0].media[0].original_url, 'https://example.test/500');
assert.equal(await checkPlannedTaskContent({ rpc: async () => ({ data: true, error: null }) }), true);
assert.equal(await checkPlannedTaskContent({ rpc: async () => ({ error: { code: 'PGRST202' } }) }), false);
assert.equal(await checkPlannedTaskSeries({ rpc: async () => ({ data: true, error: null }) }), true);
assert.equal(await checkPlannedTaskSeries({ rpc: async () => ({ error: { code: 'PGRST202' } }) }), false);
await savePlannedSession(client, { p_session_id: 'session-1' }, true);
await confirmPlannedSession(client, 'session-1', 5, true);
await savePlannedSession(client, { p_session_id: 'free-session' });
await confirmPlannedSession(client, 'free-session', 5);
assert.deepEqual(calls.filter((call) => call[0] === 'rpc').map((call) => call[1]), [
  'save_planned_session_classification_v2', 'confirm_planned_session_03c',
  'save_planned_session_classification_v2', 'confirm_planned_session',
]);
assert.deepEqual(calls.find((call) => call[1] === 'confirm_planned_session_03c')[2],
  { p_session_id: 'session-1', p_expected_revision: 5 });

const deniedClient = { rpc: async () => ({ data: null, error: { code: '42501', message: 'Sin acceso' } }) };
await assert.rejects(savePlannedSession(deniedClient, {}, true), (error) => error.code === '42501');
const staleClient = { rpc: async () => ({ data: null, error: { code: '40001', message: 'Revisión obsoleta' } }) };
await assert.rejects(savePlannedSession(staleClient, {}, true), (error) => error.code === '40001');
const uploadClient = { rpc: async () => ({ data: null, error: { code: '0A000', message: 'Upload no admitido' } }) };
await assert.rejects(savePlannedSession(uploadClient, {}, true), (error) => error.code === '0A000');

const dosageCalls = [];
const dosageClient = { rpc: async (name, args) => {
  dosageCalls.push({ name, args });
  return { data: dosageCalls.length === 1 ? 7 : 8, error: null };
} };
const dosageItem = {
  id: 'new-item', sort_order: 0, kind: 'library_task', activity_minutes: 20,
  source_task_id: 'task-id', working: { series_count: 2, minutes_per_series: 10, duration_minutes: 20 },
};
const dosageLibraryItem = { id: 'new-item', kind: 'library_task', sourceTaskId: 'task-id', snapshot: null,
  preview: { duration_minutes: 30, series_count: 1, minutes_per_series: 30 }, working: dosageItem.working };
const dosagePayload = {
  p_session_id: 'session-dose', p_expected_revision: 6, p_session_date: '2026-10-18',
  p_header: {}, p_slots: [{ id: 'slot-dose', phase: 'main', sort_order: 0,
    duration_minutes: 20, items: [dosageItem] }],
  p_requested_number: null, p_removed_slot_ids: [], p_removed_item_ids: [],
};
assert.equal(await savePlannedSession(dosageClient, dosagePayload, true, [dosageLibraryItem]), 8);
assert.equal(dosageCalls.length, 2, 'la dosificación previa al snapshot usa dos RPC con CAS');
assert.equal(dosageCalls[0].args.p_payload.p_slots[0].items[0].working, undefined,
  'el bootstrap crea primero el snapshot sin parche');
assert.equal(dosageCalls[0].args.p_payload.p_slots[0].items[0].activity_minutes, 30,
  'el primer RPC utiliza la duración original de Biblioteca');
assert.equal(dosageCalls[0].args.p_payload.p_slots[0].duration_minutes, 30,
  'la franja provisional cubre la duración original');
assert.equal(dosageCalls[1].args.p_payload.p_expected_revision, 7);
assert.equal(dosageCalls[1].args.p_payload.p_slots[0].items[0].activity_minutes, 20);
assert.equal(dosageCalls[1].args.p_payload.p_slots[0].duration_minutes, 20);
assert.equal(dosageCalls[1].args.p_payload.p_slots[0].items[0].source_task_id, undefined,
  'el segundo paso actualiza la copia, no vuelve a incorporar la tarea');
assert.deepEqual(dosageCalls[1].args.p_payload.p_slots[0].items[0].working, dosageItem.working);
const simultaneousItem = { id: 'simultaneous-item', sort_order: 1, kind: 'library_task', activity_minutes: 14,
  source_task_id: 'sim-task', working: { series_count: 2, minutes_per_series: 7, duration_minutes: 14 } };
const simultaneousCalls = [];
const simultaneousClient = { rpc: async (name, args) => {
  simultaneousCalls.push(args.p_payload); return { data: simultaneousCalls.length === 1 ? 12 : 13, error: null };
} };
await savePlannedSession(simultaneousClient, { ...dosagePayload,
  p_slots: [{ ...dosagePayload.p_slots[0], items: [dosageItem, simultaneousItem] }],
}, true, [dosageLibraryItem, { id: 'simultaneous-item', preview: { duration_minutes: 20 }, working: simultaneousItem.working }]);
assert.equal(simultaneousCalls[0].p_slots[0].duration_minutes, 30,
  'actividades simultáneas usan el máximo original, no la suma');

const compoundCalls = [];
const untouchedLibrary = { id: 'plain-item', kind: 'library_task', sort_order: 1,
  source_task_id: 'plain-task', activity_minutes: 12 };
const freeWithClassification = { id: 'free-item', kind: 'free', sort_order: 2, activity_minutes: 8,
  statistical_classification: { task_type: 'rondos' }, statistical_classification_expected: null };
const compoundPayload = { ...dosagePayload, p_header: { location: 'Campo A' },
  p_removed_item_ids: ['obsolete-item'], p_removed_slot_ids: ['obsolete-slot'],
  p_slots: [{ ...dosagePayload.p_slots[0], items: [dosageItem, untouchedLibrary, freeWithClassification] }],
};
const compoundClient = { rpc: async (_name, args) => {
  const payload = args.p_payload;
  compoundCalls.push(payload);
  if (compoundCalls.length === 2) {
    if (payload.p_removed_item_ids.length || payload.p_removed_slot_ids.length ||
        payload.p_slots[0].items.some((item) => 'source_task_id' in item || 'statistical_classification_expected' in item)) {
      return { data: null, error: { code: 'PT409', message: 'Mutación ya aplicada' } };
    }
  }
  return { data: payload.p_expected_revision + 1, error: null };
} };
assert.equal(await savePlannedSession(compoundClient, compoundPayload, true, [dosageLibraryItem]), 8);
assert.deepEqual(compoundCalls[0].p_removed_slot_ids, ['obsolete-slot']);
assert.deepEqual(compoundCalls[0].p_removed_item_ids, ['obsolete-item']);
assert.deepEqual(compoundCalls[0].p_slots[0].items.slice(1), [untouchedLibrary, freeWithClassification]);
assert.deepEqual(compoundCalls[1].p_header, {});
assert.equal(compoundCalls[1].p_expected_revision, 7);
assert.deepEqual(compoundCalls[1].p_slots[0].items, [
  { id: 'new-item', sort_order: 0, kind: 'library_task', activity_minutes: 20, working: dosageItem.working },
  { id: 'plain-item', sort_order: 1, kind: 'library_task', activity_minutes: 12 },
  { id: 'free-item', sort_order: 2, kind: 'free', activity_minutes: 8 },
]);
let conflictCalls = 0;
await assert.rejects(savePlannedSession({ rpc: async () => ++conflictCalls === 1
  ? { data: 7, error: null }
  : { data: null, error: { code: 'PT409', message: 'Revisión obsoleta' } },
}, compoundPayload, true, [dosageLibraryItem]), (error) => error.code === 'PT409' && error.partialRevision === 7);
assert.equal(conflictCalls, 2, 'un conflicto en la segunda fase se devuelve sin reintentarlo');
let firstStepCalls = 0;
const failingFirstStepClient = { rpc: async () => {
  firstStepCalls += 1;
  return { data: null, error: { code: '40001', message: 'Revisión obsoleta' } };
} };
await assert.rejects(savePlannedSession(failingFirstStepClient, dosagePayload, true, [dosageLibraryItem]),
  (error) => error.code === '40001');
assert.equal(firstStepCalls, 1, 'si falla la incorporación no se ejecuta el segundo paso');

let retryCalls = 0;
const failingSecondStepClient = { rpc: async () => {
  retryCalls += 1;
  return retryCalls === 1 ? { data: 10, error: null } :
    retryCalls === 2 ? { data: null, error: { code: '22023', message: 'Duracion por series incoherente' } } :
      { data: 11, error: null };
} };
await assert.rejects(savePlannedSession(failingSecondStepClient, dosagePayload, true, [dosageLibraryItem]),
  (error) => error.code === '22023' && error.partialRevision === 10,
  'un fallo del segundo paso conserva la revisiÃ³n del snapshot ya creado');
const retryPayload = {
  ...dosagePayload, p_expected_revision: 10,
  p_slots: dosagePayload.p_slots.map((slot) => ({ ...slot,
    items: slot.items.map(({ source_task_id: _sourceTaskId, ...item }) => item) })),
};
assert.equal(await savePlannedSession(failingSecondStepClient, retryPayload, true), 11,
  'tras recargar, el reintento actualiza la copia existente sin duplicarla');
assert.equal(retryCalls, 3);

console.log('planned sessions 03C store tests passed (mocks, sin Supabase)');
