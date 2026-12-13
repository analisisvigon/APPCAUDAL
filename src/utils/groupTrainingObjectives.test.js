import assert from 'node:assert/strict';
import { aggregateGroupTraining } from './groupTrainingAnalysis.js';
import { aggregateTrainingObjectives } from './groupTrainingObjectives.js';

const session = (id, session_date, mc_number, club_team_season_id = 'cts') =>
  ({ id, session_date, mc_number, club_team_season_id });
const sessions = [
  session('s1', '2026-11-26', 1), session('s2', '2026-12-01', 1), session('s3', '2026-12-04', 2),
  session('unrealized', '2026-12-04', 2), session('other', '2026-12-04', 2, 'other-cts'),
];
const slot = (id, session_id, duration_minutes) => ({ id, session_id, duration_minutes });
const slots = [
  slot('sl1', 's1', 20), slot('sl2', 's1', 15), slot('sl3', 's2', 20), slot('sl4', 's3', 10),
  slot('sl5', 'unrealized', 20), slot('sl6', 'other', 20),
];
const item = (id, slot, activity_minutes, kind = 'free') =>
  ({ id, session_id: slot.session_id, slot_id: slot.id, activity_minutes, kind });
const items = [
  item('a', slots[0], 20, 'library_task'), item('b', slots[1], 15), item('empty', slots[2], 20),
  item('c', slots[3], 10), item('unknown', slots[3], null), item('draft', slots[4], 20), item('foreign', slots[5], 20),
];
const data = { sessions, slots, items, realizations: sessions.filter(s => s.id !== 'unrealized').map(s => ({ session_id: s.id })) };
const objective = (id, name, family_id, family_name, primary = false) => ({ id, name, family_id, family_name, primary });
const width = objective('width', 'Amplitud', 'attack', 'Ataque organizado');
const switchPlay = objective('switch', 'Cambios de orientación', 'attack', 'Ataque organizado');
const support = objective('support', 'Apoyos', 'attack', 'Ataque organizado');
const pressure = objective('pressure', 'Presión', 'defense', 'Defensa organizada');
const analysis = aggregateGroupTraining(data, 'cts');
const assignments = new Map([
  ['a', { effective_selection: [width, width, switchPlay, support], revision: 0 }],
  ['b', { original_selection: [support], correction: [{ ...width, primary: true }, pressure],
    effective_selection: [{ ...width, primary: true }, pressure], revision: 1 }],
  ['empty', { original_selection: [width], correction: [], effective_selection: [], revision: 2 }],
  ['c', { effective_selection: [width] }],
  ['unknown', { effective_selection: [pressure] }],
  ['draft', { effective_selection: [objective('exclude', 'No realizada', 'other', 'Otra familia')] }],
  ['foreign', { effective_selection: [objective('exclude', 'Otro CTS', 'other', 'Otra familia')] }],
]);
const row = (summary, id) => summary.rows.find(entry => entry.id === id);
const full = aggregateTrainingObjectives(analysis.activities, assignments);
assert.deepEqual([full.total, full.classified, full.objectiveCount, full.familyCount], [5, 4, 4, 2]);
assert.equal(analysis.minutes, 65, 'el volumen se toma de las franjas y se computa una vez');
assert.deepEqual(full.families.map(family => family.id), ['attack', 'defense']);
assert.deepEqual(full.familyRows.find(family => family.id === 'attack'), {
  id: 'attack', name: 'Ataque organizado', count: 3, sessions: 2, minutes: 45, percentage: 60,
});
assert.equal(row(full, 'width').lastMicrocycle, 'MC 2');
assert.deepEqual(row(full, 'width').microcycles.map(mc => [mc.key, mc.count, mc.minutes]), [[1, 2, 35], [2, 1, 10]]);
assert.deepEqual([row(full, 'width').count, row(full, 'width').minutes, row(full, 'width').sessions, row(full, 'width').percentage],
  [3, 45, 2, 60]);
for (const id of ['switch', 'support']) {
  assert.deepEqual([row(full, id).count, row(full, id).minutes, row(full, id).sessions], [1, 20, 1]);
}
assert.equal(row(full, 'pressure').unknownMinutes, 1);
assert.equal(row(full, 'pressure').minutes, 15);
assert.equal(row(full, 'exclude'), undefined);
assert.equal(row(full, 'width').activities.some(entry => entry.activity.id === 'empty'), false);

const primary = aggregateTrainingObjectives(analysis.activities, assignments, { priority: 'primary' });
assert.deepEqual(primary.rows.map(entry => entry.id), ['width']);
assert.equal(row(primary, 'width').percentage, 20, 'el denominador mantiene todas las actividades del intervalo');
const secondary = aggregateTrainingObjectives(analysis.activities, assignments, { priority: 'secondary' });
assert.equal(row(secondary, 'width').minutes, 30);
assert.equal(row(secondary, 'width').count, 2, 'sin prioridad explícita computa como secundario');
const defense = aggregateTrainingObjectives(analysis.activities, assignments, { familyId: 'defense' });
assert.deepEqual(defense.rows.map(entry => entry.id), ['pressure']);
assert.equal(defense.objectiveCount, full.objectiveCount, 'las tarjetas describen el periodo completo');
const dateRange = aggregateGroupTraining(data, 'cts', { from: '2026-12-01', to: '2026-12-04', mc: '2' });
const filtered = aggregateTrainingObjectives(dateRange.activities, assignments);
assert.equal(filtered.total, 2);
assert.equal(row(filtered, 'width').percentage, 50);
assert.equal(row(filtered, 'pressure').minutes, null, 'sin duración acreditada no se introduce un cero');
assert.deepEqual(aggregateTrainingObjectives(dateRange.activities, new Map()).rows, []);
assert.equal(aggregateTrainingObjectives([], assignments).total, 0);
assert.equal(aggregateTrainingObjectives([...analysis.activities, analysis.activities[0]], assignments).total, 5);
assert.deepEqual(row(aggregateTrainingObjectives(analysis.activities, new Map(assignments).set('b', {
  effective_selection: [], correction: [], revision: 2,
})), 'width').activities.map(entry => entry.activity.id), ['a', 'c'], 'refleja una nueva corrección sin reconstruir el snapshot');
console.log('Objetivos: correcciones, prioridades, filtros, sesiones distintas, minutos y denominador correctos');
