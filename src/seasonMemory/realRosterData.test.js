import assert from 'node:assert/strict';
import { formatSeasonMemoryPercentage, loadSeasonMemoryPlayers, selectAccreditedSeasonPlayers, summarizeSeasonMemoryTraining } from './realRosterData.js';

const ctsRows = [
  ...Array.from({ length: 24 }, (_, index) => ({ club_team_season_id: 'cts-current', player_id: `current-${index}`, has_departed: false, joined_on: null, left_on: null, voided_at: null })),
  { club_team_season_id: 'cts-current', player_id: 'departure-in-season', has_departed: true, joined_on: '2026-08-01', left_on: '2026-10-10', voided_at: null },
  { club_team_season_id: 'cts-current', player_id: 'legacy-null-dates', has_departed: true, joined_on: null, left_on: null, voided_at: null },
  { club_team_season_id: 'cts-current', player_id: 'before-season', has_departed: true, joined_on: '2025-01-01', left_on: '2025-06-01', voided_at: null },
  { club_team_season_id: 'cts-current', player_id: 'left-at-season-start', has_departed: true, joined_on: '2025-01-01', left_on: '2026-07-01', voided_at: null },
  { club_team_season_id: 'cts-current', player_id: 'after-season', has_departed: true, joined_on: '2027-07-01', left_on: null, voided_at: null },
  { club_team_season_id: 'cts-current', player_id: 'bad-period', has_departed: true, joined_on: '2026-10-01', left_on: '2026-09-01', voided_at: null },
  { club_team_season_id: 'cts-other', player_id: 'other-team', has_departed: false, voided_at: null },
  { club_team_season_id: 'cts-current', player_id: 'voided', has_departed: false, voided_at: '2026-10-01' },
];
const accredited = selectAccreditedSeasonPlayers(ctsRows, { id: 'cts-current', startsOn: '2026-07-01', endsOn: '2027-06-30' });
assert.deepEqual(accredited.map((row) => row.player_id), [...Array.from({ length: 24 }, (_, index) => `current-${index}`), 'departure-in-season'], 'solo activos y bajas fechadas compatibles acreditan jugadores');
assert.equal(selectAccreditedSeasonPlayers(ctsRows, 'cts-current').length, 24, 'sin intervalo no se incorporan bajas fechadas');

const player = { globalPlayerId: 'player-1', periods: [{ start: '2026-08-01', end: '2026-12-31' }] };
const rows = [
  { session_id: 's1', player_id: 'player-1', status: 'available', session_date: '2026-08-02' },
  { session_id: 's1', player_id: 'player-1', status: 'available', session_date: '2026-08-02' },
  { session_id: 's2', player_id: 'player-1', status: 'adapted', session_date: '2026-09-02' },
  { session_id: 's3', player_id: 'player-1', status: 'first_team', session_date: '2026-10-02' },
  { session_id: 's4', player_id: 'player-1', status: 'absent', session_date: '2027-01-02' },
  { session_id: 's5', player_id: 'other', status: 'available', session_date: '2026-08-02' },
];
const summary = summarizeSeasonMemoryTraining(rows, player);
assert.equal(summary.total, 3, 'solo sesiones realizadas con estado dentro del periodo');
assert.equal(summary.participated, 2, 'available y adapted cuentan como participación');
assert.equal(summary.counts.first_team, 1);
assert.equal(summary.counts.absent, 0, 'una fila posterior a la baja no entra en el denominador');
assert.equal(summary.participationPercentage, 66.66666666666666);
assert.equal(summarizeSeasonMemoryTraining([], player).participationPercentage, null, 'sin cobertura no se muestra cero inventado');
assert.equal(formatSeasonMemoryPercentage(83.333), '83,3 %');
assert.equal(formatSeasonMemoryPercentage(100), '100 %');
assert.equal(summarizeSeasonMemoryTraining([{ session_id: 'unknown', player_id: 'player-1', status: 'pending', session_date: '2026-09-01' }], player).total, 0, 'un estado desconocido no entra en el denominador ni se convierte en ausencia');

const tableRows = {
  club_team_season_players: [{ id: 'membership-1', club_team_season_id: 'cts-current', player_id: 'player-1', joined_on: null, left_on: null, has_departed: false, voided_at: null }],
  player_team_memberships: [],
  players_database: [{ id: 'player-1', name: 'Jugador CTS', shirt_name: 'CTS', dob: '2000-01-01' }],
  player_positions: [{ player_id: 'player-1', position_key: 'forward', position_type: 'natural', is_primary: true }],
  jugadores: [{ id: 'legacy-1', global_player_id: 'player-1', number: 9 }],
  planned_training_sessions: [],
};
const client = {
  from(table) {
    const filters = [];
    const builder = {
      select() { return this; },
      eq(column, value) { filters.push((row) => row[column] === value); return this; },
      is(column, value) { filters.push((row) => row[column] === value); return this; },
      in(column, values) { filters.push((row) => values.includes(row[column])); return this; },
      gte(column, value) { filters.push((row) => row[column] >= value); return this; },
      lte(column, value) { filters.push((row) => row[column] <= value); return this; },
      async range() { return { data: (tableRows[table] || []).filter((row) => filters.every((filter) => filter(row))), error: null }; },
    };
    return builder;
  },
  async rpc(name, args) {
    assert.equal(name, 'get_cts_membership_types_v1');
    assert.equal(args.p_cts_id, 'cts-current');
    return { data: [{ player_id: 'player-1', membership_type: 'first_team' }], error: null };
  },
};
const roster = await loadSeasonMemoryPlayers(client, { id: 'cts-current', teamId: 'team-current', startsOn: '2026-07-01', endsOn: '2027-06-30' });
assert.equal(roster.active[0].membershipType, 'first_team', 'la etiqueta de refuerzo se obtiene del RPC de pertenencia al CTS');
assert.equal(roster.active[0].number, 9, 'la carga mantiene el dorsal y la identidad global');
console.log('realRosterData: entrenamiento histórico y deduplicación OK');
