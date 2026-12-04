import assert from 'node:assert/strict';
import { formatSeasonMemoryPercentage, selectAccreditedSeasonPlayers, summarizeSeasonMemoryTraining } from './realRosterData.js';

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
console.log('realRosterData: entrenamiento histórico y deduplicación OK');
