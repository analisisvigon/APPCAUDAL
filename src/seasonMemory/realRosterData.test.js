import assert from 'node:assert/strict';
import { selectAccreditedSeasonPlayers, summarizeSeasonMemoryTraining } from './realRosterData.js';

const ctsRows = [
  ...Array.from({ length: 24 }, (_, index) => ({ club_team_season_id: 'cts-current', player_id: `current-${index}`, voided_at: null })),
  { club_team_season_id: 'cts-other', player_id: 'other-team', voided_at: null },
  { club_team_season_id: 'cts-current', player_id: 'voided', voided_at: '2026-10-01' },
];
assert.equal(selectAccreditedSeasonPlayers(ctsRows, 'cts-current').length, 24, 'solo las pertenencias CTS vigentes acreditan jugadores');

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
console.log('realRosterData: entrenamiento histórico y deduplicación OK');
