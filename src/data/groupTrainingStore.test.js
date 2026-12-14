import assert from 'node:assert/strict';
import { loadGroupTraining, saveFreeActivityClassification } from './groupTrainingStore.js';
import { saveActivityClassificationCorrection } from './activityClassificationCorrections.js';
const calls = [];
const selections = [];
const db = {
  planned_training_sessions: Array.from({ length: 501 }, (_, n) => ({
    id: `s${String(n).padStart(4, '0')}`, club_team_season_id: 'cts', planning_state: n === 1 ? 'draft' : 'confirmed',
    cancelled_at: n === 2 ? '2026-12-10' : null,
  })),
  planned_session_realizations: [{ session_id: 's0000' }, { session_id: 's0001' }, { session_id: 's0002' }],
  planned_session_slots: [{ id: 'sl', session_id: 's0000', duration_minutes: 10 }],
  planned_session_items: [{ id: 'i', session_id: 's0000', slot_id: 'sl' }],
  planned_session_item_classification_corrections: [],
};
const client = { async rpc() { return { data: { canWrite: true } }; }, from(table) {
  assert.ok(Object.hasOwn(db, table), 'Only historical session tables may be read');
  let rows = db[table];
  const query = {
    select(fields) { selections.push([table, fields]); return this; },
    eq(key, value) { calls.push([table, key, value]); rows = rows.filter(r => r[key] === value); return this; },
    in(key, values) { rows = rows.filter(r => values.includes(r[key])); return this; },
    order() { return this; },
    async range(from, to) { calls.push([table, from, to]); return { data: rows.slice(from, to + 1) }; },
  }; return query;
} };
const result = await loadGroupTraining(client, 'cts');
const deniedProbe = await loadGroupTraining({ ...client, rpc: async () => ({ error: { code: '42501' } }) }, 'cts');
assert.equal(deniedProbe.canClassify, false);
assert.match(deniedProbe.classificationPermissionError, /Actualizar/);
assert.equal(deniedProbe.items.length, result.items.length);
assert.equal(result.sessions.length, 1); assert.equal(result.items.length, 1);
assert.ok(calls.some(c => c[0] === 'planned_training_sessions' && c[1] === 500));
assert.ok(calls.some(c => c[1] === 'club_team_season_id' && c[2] === 'cts'));
assert.ok(selections.some(([table, fields]) => table === 'planned_training_sessions' && fields.includes('session_number')));
await assert.rejects(() => loadGroupTraining(client, ''), /Selecciona/);
const failing = { from() { return { select() { return this; }, eq() { return this; }, order() { return this; }, async range() { return { error: new Error('RLS denied') }; } }; } };
await assert.rejects(() => loadGroupTraining(failing, 'cts'), /RLS denied/);
let saved;
await saveFreeActivityClassification({ rpc: async (name, args) => { saved = [name, args]; return {}; } }, 'cts',
  { id: 'i', statistical_classification: null }, { task_type: null, game_phase: null, game_moment: null, reviewed: true });
assert.equal(saved[0], 'classify_free_activity_v2');
assert.equal(saved[1].p_value.reviewed, true);
assert.equal(saved[1].p_expected, null);
const correction = { task_type: null, game_phase: null, game_moment: null };
for (const kind of ['free', 'library_task']) {
  const savedRow = await saveActivityClassificationCorrection({ rpc: async (name, args) => {
    assert.equal(name, 'correct_planned_activity_classification_v1');
    assert.deepEqual(args, { p_cts_id: 'cts', p_item_id: 'i', p_expected_revision: 0,
      p_expected_base: kind === 'free' ? correction : null, p_value: correction });
    const data = { item_id: 'i', revision: 1, correction };
    db.planned_session_item_classification_corrections = [data];
    return { data };
  } }, 'cts', { id: 'i', kind }, correction, 0, correction);
  assert.deepEqual((await loadGroupTraining(client, 'cts')).items[0].classificationCorrection, savedRow);
}
for (const code of ['PT409', '42501']) {
  await assert.rejects(saveActivityClassificationCorrection({ rpc: async () => ({ error: { code } }) },
    'cts', { id: 'i' }, correction, 0), { code });
}
assert.equal((await loadGroupTraining({ ...client, rpc: async () => ({ data: { canWrite: false } }) }, 'cts')).canClassify, false);
console.log('groupTrainingStore: OK (pagination, CTS, realized-only children, errors)');
