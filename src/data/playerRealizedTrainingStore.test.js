import assert from 'node:assert/strict';
import {
  checkPlannedSessionRealizationReady,
  confirmAndLoadPlannedSessionRealization,
  confirmPlannedSessionRealization,
  loadPlannedSessionRealization,
  loadPlayerRealizedTrainingStats,
  loadPlayerSessionAvailability,
} from './plannedSessionsStore.js';

const rpcCalls = [];
const queryCalls = [];
let ready = true;
let tableRows = {};
let tableErrors = {};
let confirmError = null;

class Query {
  constructor(table) {
    this.table = table;
    this.filters = [];
  }
  select(columns) { queryCalls.push([this.table, 'select', columns]); return this; }
  eq(column, value) { queryCalls.push([this.table, 'eq', column, value]); this.filters.push((row) => row[column] === value); return this; }
  lt(column, value) { queryCalls.push([this.table, 'lt', column, value]); this.filters.push((row) => row[column] < value); return this; }
  lte(column, value) { queryCalls.push([this.table, 'lte', column, value]); this.filters.push((row) => row[column] <= value); return this; }
  is(column, value) { queryCalls.push([this.table, 'is', column, value]); this.filters.push((row) => row[column] === value); return this; }
  in(column, values) { queryCalls.push([this.table, 'in', column, values]); this.filters.push((row) => values.includes(row[column])); return this; }
  filteredRows() {
    return (tableRows[this.table] || []).filter((row) => this.filters.every((filter) => filter(row)));
  }
  maybeSingle() {
    return Promise.resolve({ data: this.filteredRows()[0] || null, error: tableErrors[this.table] || null });
  }
  then(resolve) { resolve({ data: this.filteredRows(), error: tableErrors[this.table] || null }); }
}

const client = {
  from(table) { return new Query(table); },
  async rpc(name, args) {
    rpcCalls.push({ name, args });
    if (name === 'planned_session_realization_ready_v1') return { data: ready, error: null };
    if (name === 'confirm_planned_training_session_realized_v1') {
      return { data: confirmError ? null : { session_id: args.p_session_id }, error: confirmError };
    }
    throw new Error(`RPC inesperada: ${name}`);
  },
};

assert.equal(await checkPlannedSessionRealizationReady(client), true);
ready = false;
assert.equal(await checkPlannedSessionRealizationReady(client), false);
ready = true;
await assert.rejects(confirmPlannedSessionRealization(client, 'session-a', 4, false),
  /revisaste toda la lista/);
await confirmPlannedSessionRealization(client, 'session-a', 4, true);
assert.deepEqual(rpcCalls.at(-1), {
  name: 'confirm_planned_training_session_realized_v1',
  args: { p_session_id: 'session-a', p_expected_revision: 4, p_review_acknowledged: true },
});

tableRows = {
  planned_session_realizations: [{
    session_id: 'session-a', realized_at: '2026-03-10T18:00:00Z',
    realized_by_membership_id: 'membership-a', roster_count: 2,
    default_available_count: 1,
  }],
  planned_session_realized_player_statuses: [
    { session_id: 'session-a', player_id: 'player-a', status: 'available', status_source: 'default' },
    { session_id: 'session-a', player_id: 'player-b', status: 'adapted', status_source: 'explicit' },
  ],
  planned_session_realized_guest_snapshots_v1: [{
    session_id: 'session-a', guest_id: 'guest-a', player_name: 'Pablo',
    origin_team: 'JUV', position_group: 'forward', status: 'available',
  }],
};
const realization = await loadPlannedSessionRealization(client, 'session-a', true);
assert.equal(realization.players.length, 2);
assert.deepEqual(realization.guests.map(({ player_name, origin_team, status }) =>
  [player_name, origin_team, status]), [['Pablo', 'JUV', 'available']]);
assert.ok(!queryCalls.some(([table, operation, columns]) =>
  table === 'planned_session_realizations' && operation === 'select' &&
  columns.includes('initial_status_hash')), 'el hash de confirmación vive solo en la auditoría');

confirmError = { message: 'respuesta de red perdida' };
const recovered = await confirmAndLoadPlannedSessionRealization(client, 'session-a', 4, true, true);
assert.equal(recovered.recoveredAfterConfirmationError, true,
  'una respuesta ambigua consulta y recupera la realización ya persistida');
assert.equal(recovered.realization.session_id, 'session-a');
tableErrors.planned_session_realizations = { message: 'lectura temporalmente no disponible' };
await assert.rejects(
  confirmAndLoadPlannedSessionRealization(client, 'session-a', 4, true),
  (error) => error.confirmationUncertain === true,
  'si tampoco puede leerse el estado persistido, bloquea el reintento automático',
);
tableErrors = {};
tableRows.planned_session_realizations = [];
await assert.rejects(
  confirmAndLoadPlannedSessionRealization(client, 'session-a', 4, true),
  (error) => error?.message === 'respuesta de red perdida',
  'si el servidor no persistió la realización, conserva el error original sin inventar éxito',
);
tableRows.planned_session_realizations = [realization];
confirmError = null;
tableRows.planned_session_realized_player_statuses.pop();
await assert.rejects(loadPlannedSessionRealization(client, 'session-a'), /no coincide con la plantilla/);

tableRows = {
  planned_training_sessions: [
    { id: 'session-a', club_team_season_id: 'cts-a', planning_state: 'confirmed',
      session_date: '2026-03-10', cancelled_at: null, retired_at: null },
    { id: 'session-a', club_team_season_id: 'cts-a', planning_state: 'confirmed',
      session_date: '2026-03-10', cancelled_at: null, retired_at: null },
    { id: 'session-b', club_team_season_id: 'cts-a', planning_state: 'confirmed',
      session_date: '2026-03-10', cancelled_at: null, retired_at: null },
  ],
  planned_session_realized_player_statuses: [
    { session_id: 'session-a', player_id: 'player-a', status: 'available' },
    { session_id: 'session-b', player_id: 'player-a', status: 'adapted' },
    { session_id: 'session-b', player_id: 'player-a', status: 'adapted' },
  ],
};
queryCalls.length = 0;
const loaded = await loadPlayerRealizedTrainingStats(client, 'player-a', 'cts-a', '2026-03-10');
assert.equal(loaded.ready, true);
assert.equal(loaded.summary.total, 2, 'cada sesión se cuenta una sola vez');
assert.equal(loaded.summary.completed, 2);
assert.equal(loaded.summary.participationPercentage, 100);
assert.ok(queryCalls.some((call) => call[0] === 'planned_training_sessions' &&
  call[1] === 'eq' && call[2] === 'club_team_season_id' && call[3] === 'cts-a'));
assert.ok(queryCalls.some((call) => call[0] === 'planned_training_sessions' &&
  call[1] === 'lte' && call[2] === 'session_date' && call[3] === '2026-03-10'));
assert.ok(queryCalls.some((call) => call[0] === 'planned_training_sessions' &&
  call[1] === 'is' && call[2] === 'cancelled_at' && call[3] === null));
assert.ok(queryCalls.some((call) => call[0] === 'planned_training_sessions' &&
  call[1] === 'is' && call[2] === 'retired_at' && call[3] === null));
assert.ok(queryCalls.some((call) => call[0] === 'planned_session_realized_player_statuses' &&
  call[1] === 'eq' && call[2] === 'player_id' && call[3] === 'player-a'));
assert.ok(!queryCalls.some((call) => call[0] === 'planned_session_realized_guest_snapshots_v1'),
  'los invitados nunca se incorporan a las estadísticas individuales de Plantilla');

const today = '2026-12-02';
tableRows = {
  planned_training_sessions: [
    ...['2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01'].map((session_date, index) => ({
      id: `past-${index + 1}`, club_team_season_id: 'cts-a', planning_state: 'confirmed',
      session_date, cancelled_at: null, retired_at: null,
    })),
    { id: 'today-realized', club_team_season_id: 'cts-a', planning_state: 'confirmed',
      session_date: today, cancelled_at: null, retired_at: null },
    { id: 'today-planned', club_team_season_id: 'cts-a', planning_state: 'confirmed',
      session_date: today, cancelled_at: null, retired_at: null },
    { id: 'future-realized', club_team_season_id: 'cts-a', planning_state: 'confirmed',
      session_date: '2026-12-03', cancelled_at: null, retired_at: null },
    { id: 'today-draft', club_team_season_id: 'cts-a', planning_state: 'draft',
      session_date: today, cancelled_at: null, retired_at: null },
    { id: 'other-cts-today', club_team_season_id: 'cts-other', planning_state: 'confirmed',
      session_date: today, cancelled_at: null, retired_at: null },
    { id: 'today-cancelled', club_team_season_id: 'cts-a', planning_state: 'confirmed',
      session_date: today, cancelled_at: '2026-12-02T10:00:00Z', retired_at: null },
    { id: 'today-retired', club_team_season_id: 'cts-a', planning_state: 'confirmed',
      session_date: today, cancelled_at: null, retired_at: '2026-12-02T10:00:00Z' },
  ],
  planned_session_realized_player_statuses: [
    ...['past-1', 'past-2', 'past-3', 'past-4', 'today-realized'].map((session_id, index) => ({
      session_id,
      player_id: 'player-a',
      status: index === 4 ? 'adapted' : 'available',
    })),
    { session_id: 'today-cancelled', player_id: 'player-a', status: 'available' },
    { session_id: 'today-retired', player_id: 'player-a', status: 'available' },
  ],
  planned_session_player_roster: [
    ...['past-1', 'past-2', 'past-3', 'past-4', 'today-realized', 'today-planned']
      .map((session_id) => ({ session_id, player_id: 'player-a' })),
  ],
  planned_session_player_availability: [
    ...['past-1', 'past-2', 'past-3', 'past-4', 'today-realized', 'today-planned']
      .map((session_id) => ({ session_id, player_id: 'player-a', status: 'available' })),
  ],
};
queryCalls.length = 0;
const fiveRealized = await loadPlayerRealizedTrainingStats(client, 'player-a', 'cts-a', today);
assert.equal(fiveRealized.summary.total, 5, 'cuatro sesiones previas y una realizada hoy cuentan como cinco');
assert.equal(fiveRealized.summary.completed, 5);
assert.equal(fiveRealized.summary.states.find(({ key }) => key === 'adapted').count, 1);
assert.ok(queryCalls.some((call) => call[0] === 'planned_training_sessions' &&
  call[1] === 'lte' && call[2] === 'session_date' && call[3] === today),
'el corte de realizadas incluye el día actual');
const fourRealized = await loadPlayerRealizedTrainingStats(client, 'player-a', 'cts-a', '2026-12-01');
assert.equal(fourRealized.summary.total, 4,
  'una sesión de hoy solamente planificada no se contabiliza como realizada antes de hoy');
const originalRealizedRows = tableRows.planned_session_realized_player_statuses;
tableRows.planned_session_realized_player_statuses = originalRealizedRows
  .filter(({ session_id }) => session_id !== 'today-realized');
const onlyFourPrevious = await loadPlayerRealizedTrainingStats(client, 'player-a', 'cts-a', today);
assert.equal(onlyFourPrevious.summary.total, 4,
  'cuatro realizadas y una planificada hoy siguen siendo cuatro realizadas');
tableRows.planned_session_realized_player_statuses = originalRealizedRows;

tableRows.planned_training_sessions.push({
  id: 'today-second-realized', club_team_season_id: 'cts-a', planning_state: 'confirmed',
  session_date: today, cancelled_at: null, retired_at: null,
});
tableRows.planned_session_realized_player_statuses.push({
  session_id: 'today-second-realized', player_id: 'player-a', status: 'available',
});
const twoSameDay = await loadPlayerRealizedTrainingStats(client, 'player-a', 'cts-a', today);
assert.equal(twoSameDay.summary.total, 6, 'dos sesiones realizadas en una misma fecha se cuentan por separado');
tableRows.planned_training_sessions.pop();
tableRows.planned_session_realized_player_statuses.pop();

const correctedRows = [...tableRows.planned_session_realized_player_statuses];
tableRows.planned_session_realized_player_statuses = correctedRows.map((row) =>
  row.session_id === 'today-realized' ? { ...row, status: 'injured' } : row);
const corrected = await loadPlayerRealizedTrainingStats(client, 'player-a', 'cts-a', today);
assert.equal(corrected.summary.total, 5, 'una corrección mantiene la sesión realizada');
assert.equal(corrected.summary.completed, 4, 'una corrección de estado actualiza participación');
assert.equal(corrected.summary.states.find(({ key }) => key === 'injured').count, 1);
tableRows.planned_session_realized_player_statuses = correctedRows;

queryCalls.length = 0;
const availability = await loadPlayerSessionAvailability(client, 'player-a', 'cts-a', today);
assert.equal(availability.total, 6, 'la disponibilidad planificada incluye las sesiones confirmadas hasta hoy');
assert.ok(queryCalls.some((call) => call[0] === 'planned_training_sessions' &&
  call[1] === 'lte' && call[2] === 'session_date' && call[3] === today),
'la consulta de disponibilidad incluye hoy, pero nunca fechas futuras');
assert.ok(queryCalls.some((call) => call[0] === 'planned_training_sessions' &&
  call[1] === 'eq' && call[2] === 'club_team_season_id' && call[3] === 'cts-a'),
'los filtros mantienen aislado el equipo y temporada activos');

tableRows.planned_training_sessions = [];
const empty = await loadPlayerRealizedTrainingStats(client, 'player-a', 'cts-a', '2026-03-10');
assert.equal(empty.summary.total, 0);

tableRows = {
  planned_training_sessions: [
    { id: 'before-joining', club_team_season_id: 'cts-history', planning_state: 'confirmed',
      session_date: '2025-07-01', cancelled_at: null, retired_at: null },
    { id: 'after-joining', club_team_season_id: 'cts-history', planning_state: 'confirmed',
      session_date: '2025-07-15', cancelled_at: null, retired_at: null },
    { id: 'before-departure', club_team_season_id: 'cts-history', planning_state: 'confirmed',
      session_date: '2025-12-01', cancelled_at: null, retired_at: null },
    { id: 'other-season', club_team_season_id: 'cts-current', planning_state: 'confirmed',
      session_date: '2025-12-01', cancelled_at: null, retired_at: null },
  ],
  planned_session_realized_player_statuses: [
    { session_id: 'after-joining', player_id: 'player-a', status: 'available' },
    { session_id: 'before-departure', player_id: 'player-a', status: 'adapted' },
    { session_id: 'other-season', player_id: 'player-a', status: 'available' },
  ],
};
const historicalSeason = await loadPlayerRealizedTrainingStats(client, 'player-a', 'cts-history', '2025-12-31');
assert.equal(historicalSeason.summary.total, 2,
  'la temporada histórica conserva solo los estados finales registrados dentro de su ámbito y de su periodo como jugador');
assert.equal(historicalSeason.summary.completed, 2,
  'las sesiones históricas previas a la baja mantienen sus estados finales');

console.log('player realized training store tests passed');
