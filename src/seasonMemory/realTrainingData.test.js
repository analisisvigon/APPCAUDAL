import assert from 'node:assert/strict';
import { buildTrainingNotebook } from './realData.js';
import { formatTrainingDuration } from './seasonMemoryTrainingUtils.js';

const sessions = [
  { id: 's1', session_date: '2026-09-01', planning_state: 'confirmed', mc_number: 1 },
  { id: 's2', session_date: '2026-09-08', planning_state: 'confirmed', mc_number: 1 },
  { id: 's3', session_date: '2026-09-09', planning_state: 'confirmed', mc_number: null },
  { id: 'draft', session_date: '2026-09-10', planning_state: 'draft', mc_number: 2 },
  { id: 'cancelled', session_date: '2026-09-11', planning_state: 'confirmed', mc_number: 2, cancelled_at: '2026-09-12' },
];
const notebook = buildTrainingNotebook({
  sessions,
  realizations: [{ session_id: 's1', realized_at: '2026-09-01T20:00:00Z' }, { session_id: 's2' }, { session_id: 's3' }, { session_id: 'draft' }, { session_id: 'cancelled' }],
  slots: [{ session_id: 's1', duration_minutes: 20 }, { session_id: 's1', duration_minutes: 40 }, { session_id: 's2', duration_minutes: 30 }, { session_id: 's2', duration_minutes: 30 }],
  items: [{ session_id: 's1' }, { session_id: 's1' }, { session_id: 's2' }],
});
assert.equal(notebook.realizedCount, 3, 'solo las sesiones confirmadas realizadas y no anuladas entran');
assert.equal(notebook.minutes, 120, 'las franjas se suman una vez, aunque contengan actividades simultáneas');
assert.deepEqual(notebook.groups.map((group) => group.key), ['mc:1', 'unassigned']);
assert.equal(notebook.groups[0].sessions.length, 2, 'el mismo microciclo puede abarcar varias semanas');
assert.equal(notebook.sessions.find((row) => row.id === 's1').taskCount, 2);
assert.equal(formatTrainingDuration(39), '39 min');
assert.equal(formatTrainingDuration(65), '1 h 05 min');
assert.equal(formatTrainingDuration(60), '1 h');
console.log('realTrainingData: realized-only, microcycles and duration deduplication OK');
