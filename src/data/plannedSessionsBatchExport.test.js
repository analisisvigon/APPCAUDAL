import assert from 'node:assert/strict';
import { listPlannedSessionsForExport } from './plannedSessionsStore.js';
import { loadPlannedSessionPrintData, plannedSessionExportFileName } from '../utils/plannedSessionBatchExport.js';
import { loadSeasonMemoryTrainingPrintData } from '../seasonMemory/seasonMemoryTrainingPrintData.js';

const all = [
  { id: 'old', club_team_season_id: 'cts-a', session_date: '2026-10-19', starts_at: '09:00', session_number: 1 },
  { id: 'first', club_team_season_id: 'cts-a', session_date: '2026-10-20', starts_at: '09:00', session_number: 2 },
  { id: 'third', club_team_season_id: 'cts-a', session_date: '2026-10-21', starts_at: '10:00', session_number: 4 },
  { id: 'second', club_team_season_id: 'cts-a', session_date: '2026-10-21', starts_at: '08:00', session_number: 3 },
  { id: 'last', club_team_season_id: 'cts-a', session_date: '2026-10-22', starts_at: '09:00', session_number: 5 },
  { id: 'other-cts', club_team_season_id: 'cts-b', session_date: '2026-10-21', starts_at: '09:00', session_number: 6 },
];
const offsets = [];
const reconciliationCalls = [];
const client = {
  async rpc(name, args) {
    reconciliationCalls.push({ name, args });
    return { data: true, error: null };
  },
  from(table) {
    assert.equal(table, 'planned_training_sessions');
    const filters = [];
    const sorting = [];
    return {
      select(_columns, options) { assert.equal(options.count, 'exact'); return this; },
      eq(key, value) { filters.push((row) => row[key] === value); return this; },
      gte(key, value) { filters.push((row) => row[key] >= value); return this; },
      lte(key, value) { filters.push((row) => row[key] <= value); return this; },
      order(key) { sorting.push(key); return this; },
      range(from, to) {
        offsets.push(from);
        assert.deepEqual(sorting, ['session_date', 'starts_at', 'session_number', 'id']);
        const matching = all.filter((row) => filters.every((filter) => filter(row)));
        matching.sort((a, b) => sorting.reduce((result, key) => result ||
          String(a[key]).localeCompare(String(b[key])), 0));
        // Simula un límite del servidor inferior al tamaño solicitado.
        return Promise.resolve({ data: matching.slice(from, Math.min(to + 1, from + 2)),
          count: matching.length, error: null });
      },
    };
  },
};

const rows = await listPlannedSessionsForExport(client, 'cts-a', '2026-10-20', '2026-10-22');
assert.deepEqual(rows.map((row) => row.id), ['first', 'second', 'third', 'last']);
assert.deepEqual(offsets, [0, 2], 'la paginación conserva todas las filas aun si el servidor devuelve lotes más cortos');
assert.deepEqual(await listPlannedSessionsForExport(client, 'cts-a', '2026-10-23', '2026-10-24'), []);
assert.deepEqual(reconciliationCalls, [
  { name: 'reconcile_planned_session_numbering_v1', args: { p_club_team_season_id: 'cts-a' } },
  { name: 'reconcile_planned_session_numbering_v1', args: { p_club_team_season_id: 'cts-a' } },
], 'reconcilia numeración antes de cada lectura usada por la exportación');
await assert.rejects(listPlannedSessionsForExport(client, 'cts-a', '2026-10-22', '2026-10-20'),
  /intervalo de fechas válido/);
assert.equal(plannedSessionExportFileName('2026-10-20', '2026-10-22'),
  'Sesiones_2026-10-20_a_2026-10-22.pdf');

const snapshot = { snapshot_version: 1, source_task_id: 'task-id',
  source: { name: 'Tarea de Biblioteca', description: 'Explicación histórica' },
  working: { description: 'Explicación editada en esta sesión' } };
const detailRows = {
  planned_training_sessions: [{ id: 'first', club_team_season_id: 'cts-a',
    session_date: '2026-10-20', session_number: 2, session_value: 8.5 }],
  planned_session_slots: [{ id: 'slot-id', session_id: 'first', phase: 'main', sort_order: 1,
    duration_minutes: 20 }],
  planned_session_items: [{ id: 'item-id', slot_id: 'slot-id', session_id: 'first', kind: 'library_task',
    source_task_uuid_snapshot: 'task-id', task_snapshot: snapshot, sort_order: 1 }],
  planned_session_item_objectives: [{ item_id: 'item-id', effective_selection: [{ id: 'coverage', name: 'Coberturas' }], correction: null, revision: 0 }],
  planned_session_player_roster: [{ session_id: 'first', player_id: 'player-id',
    player_name_snapshot: 'Jugador histórico', position_key_snapshot: 'defender',
    specific_position_key_snapshot: 'right_back', is_active_for_session: true }],
  planned_session_player_availability: [{ session_id: 'first', player_id: 'player-id',
    status: 'adapted', observation: 'Carga limitada' }],
  planned_session_distributions: [{ session_id: 'first', formation_key: null,
    player_layout: [], space_zones: [], specific_positions_snapshot: [] }],
  planned_session_board_seed_v11: [{ session_id: 'first', field_length_m: 105, field_width_m: 68 }],
  planned_session_activity_images: [],
  player_positions: [{ player_id: 'player-id', position_key: 'right_back',
    position_type: 'specific', is_primary: true }],
};
const detailClient = {
  from(table) {
    const filters = [];
    const result = () => ({ data: (detailRows[table] || []).filter((row) =>
      filters.every(([key, value]) => Array.isArray(value?.includes)
        ? value.includes.includes(row[key]) : row[key] === value)), error: null });
    return {
      select() { return this; },
      eq(key, value) { filters.push([key, value]); return this; },
      in(key, values) { filters.push([key, { includes: values }]); return this; },
      limit() { return this; },
      order() { return this; },
      single() { const response = result(); return Promise.resolve({ ...response, data: response.data[0] }); },
      maybeSingle() { const response = result(); return Promise.resolve({ ...response, data: response.data[0] || null }); },
      then(resolve) { resolve(result()); },
    };
  },
  storage: { from() { return { async createSignedUrl(path) { return { data: { signedUrl: `signed:${path}` }, error: null }; } }; } },
};
const printed = await loadPlannedSessionPrintData(detailClient, rows[0], 'cts-a', false);
assert.deepEqual(printed.editor.slots[0].items[0].objectiveEntries, [{ id: 'coverage', name: 'Coberturas' }]);
assert.equal(printed.editor.slots[0].items[0].snapshot, snapshot,
  'la exportación conserva la copia histórica y sus cambios sin consultar Biblioteca');
assert.equal(printed.roster[0].player_name_snapshot, 'Jugador histórico');
assert.equal(printed.availability['player-id'].status, 'adapted');
assert.deepEqual(printed.fieldDimensions, { length_m: 105, width_m: 68 });
assert.equal(printed.sessionValue, '8.5');
assert.equal(printed.positionById.get('player-id'), 'right_back',
  'el PDF lee la posición específica congelada aunque el exportador no sincronice el roster');
assert.equal(printed.distribution.space_zones.length, 1,
  'la exportación reconstruye una zona de una sesión legacy sin cambiar Supabase');
assert.equal(printed.distribution.space_zones[0].slot_id, 'slot-id');
const [emptyCard] = await loadSeasonMemoryTrainingPrintData(detailClient, [rows[0]], 'cts-a');
assert.deepEqual(emptyCard.distribution.space_zones, [], 'Memoria conserva la ausencia de distribución registrada');
detailRows.planned_session_slots.push(
  { id: 's2', session_id: 'first', phase: 'main', sort_order: 2, duration_minutes: 12 },
  { id: 's3', session_id: 'first', phase: 'main', sort_order: 3, duration_minutes: 12 });
const storedZones = [{ slot_id: 's2', x: 14, y: 29, w: 25, h: 20, color: 'red', provisional: false },
  { slot_id: 's3', x: 49, y: 36, w: 20, h: 15, color: 'blue', provisional: false }];
detailRows.planned_session_distributions[0].space_zones = storedZones;
detailRows.planned_session_exercise_dimensions_v12 = [{ session_id: 'first', slot_id: 's2', length_m: 25, width_m: 20 },
  { session_id: 'first', slot_id: 's3', length_m: 20, width_m: 15 }];
const [memoryCard] = await loadSeasonMemoryTrainingPrintData(detailClient, [rows[0]], 'cts-a');
assert.deepEqual(memoryCard.distribution.space_zones, storedZones);
assert.deepEqual(memoryCard.fieldDimensions, { length_m: 105, width_m: 68 });
assert.deepEqual(memoryCard.exerciseDimensions, { s2: { length_m: 25, width_m: 20 }, s3: { length_m: 20, width_m: 15 } });
snapshot.source.preview_path = 'snapshot-preview.webp';
const [withImage] = await loadSeasonMemoryTrainingPrintData(detailClient, [rows[0]], 'cts-a');
assert.equal(withImage.libraryTaskImages['item-id'][0].signedUrl, 'signed:snapshot-preview.webp');
const unavailableStorage = { ...detailClient, storage: { from: () => ({ createSignedUrl: async () => ({ error: { status: 404 } }) }) } };
const [withoutImage] = await loadSeasonMemoryTrainingPrintData(unavailableStorage, [rows[0]], 'cts-a');
assert.equal(withoutImage.libraryTaskImages['item-id'][0].unavailable, true);
await assert.rejects(loadPlannedSessionPrintData(detailClient,
  { id: 'first', session_date: '2026-10-21' }, 'cts-a', false), /no coinciden/,
  'si cambia la fecha durante la preparación no se imprime un lote obsoleto');
console.log('planned session batch export tests passed');
