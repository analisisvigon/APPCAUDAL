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
      order() { return this; },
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
assert.deepEqual(visible.map((row) => row.id), ['allowed'], 'defensa en profundidad del club');
assert.ok(calls.some((call) => call[0] === 'eq' && call[1] === 'club_id' && call[2] === 'current'));
assert.ok(calls.some((call) => call[0] === 'select' && call[1].includes('editor_payload')));
assert.equal(calls.find((call) => call[0] === 'select')[1].includes('series_count'), false,
  'antes de instalar SQL no se consultan columnas nuevas');
await listPlannedLibraryTasks(client, 'current', true);
assert.ok(calls.filter((call) => call[0] === 'select').at(-1)[1].includes('series_count'));
await listPlannedLibraryTasks(client, 'current', true, true);
assert.ok(calls.filter((call) => call[0] === 'select').at(-1)[1].includes('exercise_rules'));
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
  id: 'new-item', sort_order: 0, kind: 'library_task', activity_minutes: 15,
  source_task_id: 'task-id', working: { series_count: 3, minutes_per_series: 5, duration_minutes: 15 },
};
const dosagePayload = {
  p_session_id: 'session-dose', p_expected_revision: 6, p_session_date: '2026-10-18',
  p_header: {}, p_slots: [{ id: 'slot-dose', phase: 'main', sort_order: 0,
    duration_minutes: 20, items: [dosageItem] }],
  p_requested_number: null, p_removed_slot_ids: [], p_removed_item_ids: [],
};
assert.equal(await savePlannedSession(dosageClient, dosagePayload, true), 8);
assert.equal(dosageCalls.length, 2, 'la dosificación previa al snapshot usa dos RPC con CAS');
assert.equal(dosageCalls[0].args.p_payload.p_slots[0].items[0].working, undefined,
  'el bootstrap crea primero el snapshot sin parche');
assert.equal(dosageCalls[1].args.p_payload.p_expected_revision, 7);
assert.equal(dosageCalls[1].args.p_payload.p_slots[0].items[0].source_task_id, undefined,
  'el segundo paso actualiza la copia, no vuelve a incorporar la tarea');
assert.deepEqual(dosageCalls[1].args.p_payload.p_slots[0].items[0].working, dosageItem.working);

let retryCalls = 0;
const failingSecondStepClient = { rpc: async () => {
  retryCalls += 1;
  return retryCalls === 1 ? { data: 10, error: null } :
    retryCalls === 2 ? { data: null, error: { code: '22023', message: 'Duracion por series incoherente' } } :
      { data: 11, error: null };
} };
await assert.rejects(savePlannedSession(failingSecondStepClient, dosagePayload, true),
  (error) => error.code === '22023', 'un fallo del segundo paso no se oculta');
const retryPayload = {
  ...dosagePayload, p_expected_revision: 10,
  p_slots: dosagePayload.p_slots.map((slot) => ({ ...slot,
    items: slot.items.map(({ source_task_id: _sourceTaskId, ...item }) => item) })),
};
assert.equal(await savePlannedSession(failingSecondStepClient, retryPayload, true), 11,
  'tras recargar, el reintento actualiza la copia existente sin duplicarla');
assert.equal(retryCalls, 3);

console.log('planned sessions 03C store tests passed (mocks, sin Supabase)');
