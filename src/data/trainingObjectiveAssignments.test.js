import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  activityObjectiveState, attachSessionObjectives, EMPTY_OBJECTIVES, filterRealizedActivities, objectiveSelection, omitActivityObjectives,
  plannedObjectiveChanges, readObjectiveScope, saveActivityObjectives, verifyPlannedObjectiveChanges,
} from './trainingObjectiveAssignments.js';
import { createTrainingTaskDraft } from '../utils/trainingTasks.js';
import { saveTrainingTask } from '../utils/trainingTaskStore.js';
import { createPlannedLibraryItem, hydratePlannedEditor, reconcilePlannedDoseSave } from '../utils/plannedSessions.js';
import { savePlannedSession } from './plannedSessionsStore.js';
import { aggregateGroupTraining } from '../utils/groupTrainingAnalysis.js';
import { composeTrainingObjectiveText, splitTrainingObjectiveText, trainingObjectiveNames } from '../utils/trainingObjectiveText.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const entries = [
  { id: 'transition', name: 'Transición', family_id: 'tactical', primary: false },
  { id: 'press', name: 'Presión', family_id: 'tactical', primary: true },
];
const selection = objectiveSelection(entries);
const emptyDraft = { ...createTrainingTaskDraft(), name: 'Rondo', objective: 'Descripción libre' };
const context = { clubId: 'club', clubTeamSeasonId: 'cts', authorUserId: 'owner', draftTaskId: 'task' };
const calls = [];
const taskClient = { rpc: async (name, args) => {
  calls.push({ name, args });
  return { data: { id: 'task', objective_entries: args.p_objective_ids?.length ? entries : [], updated_at: 'revision' } };
} };
await saveTrainingTask(taskClient, emptyDraft, context);
assert.equal(calls.at(-1).name, 'create_shared_training_task_v1');
const saved = await saveTrainingTask(taskClient, { ...emptyDraft, objectiveSelection: selection }, context);
assert.deepEqual(saved.objective_entries, entries);
assert.equal(calls.at(-1).name, 'save_training_task_objectives_v1');
assert.equal(calls.at(-1).args.p_task_payload.objective, 'Descripción libre');
assert.equal(calls.at(-1).args.p_task_payload.author_user_id, undefined);
assert.equal(calls.at(-1).args.p_expected_updated_at, null);
await saveTrainingTask(taskClient, { ...emptyDraft, objectiveSelection: EMPTY_OBJECTIVES }, context, saved);
assert.equal(calls.at(-1).args.p_expected_updated_at, 'revision');
assert.deepEqual(calls.at(-1).args.p_objective_ids, []);

const source = { id: 'task', name: 'Rondo', duration_minutes: 30, series_count: 1, minutes_per_series: 30, objectiveEntries: entries };
const newCopy = createPlannedLibraryItem('copy', source);
const editor = { id: 'session', slots: [{ id: 'slot', items: [newCopy, { id: 'free', kind: 'free' }] }] };
assert.deepEqual(plannedObjectiveChanges(editor), []);
const edited = { ...editor, revision: 1, slots: [{ ...editor.slots[0], items: [
  { ...newCopy, objectiveSelection: EMPTY_OBJECTIVES },
  { id: 'free', kind: 'free', objectiveSelection: selection },
] }] };
const changes = plannedObjectiveChanges(edited);
assert.deepEqual(changes, [
  { item_id: 'copy', objective_ids: [], primary_id: null },
  { item_id: 'free', objective_ids: ['transition', 'press'], primary_id: 'press' },
]);

const payload = { p_session_id: 'session', p_expected_revision: 1, p_slots: [{ id: 'slot', duration_minutes: 20,
  items: [{ id: 'copy', kind: 'library_task', source_task_id: 'task', activity_minutes: 20,
    working: { series_count: 2, minutes_per_series: 10, duration_minutes: 20 } }, { id: 'free', kind: 'free' }],
}] };
const sessionClient = { rpc: async (name, args) => {
  calls.push({ name, args });
  return { data: args.p_payload.p_expected_revision + 1 };
} };
assert.equal(await savePlannedSession(sessionClient, payload, true, [newCopy], changes), 3);
const [initial, dosage] = calls.slice(-2);
assert.equal(initial.name, 'save_planned_session_objectives_v1');
assert.deepEqual(initial.args.p_changes, changes);
assert.equal(initial.args.p_payload.p_slots[0].duration_minutes, 30);
assert.equal(initial.args.p_payload.p_slots[0].items[0].source_task_id, 'task');
assert.equal(dosage.name, 'save_planned_session_classification_v2');
assert.equal(dosage.args.p_payload.p_expected_revision, 2);
assert.equal(dosage.args.p_payload.p_slots[0].duration_minutes, 20);
assert.equal(dosage.args.p_payload.p_slots[0].items[0].source_task_id, undefined);
assert.equal(dosage.args.p_changes, undefined);

const correctionRow = { item_id: 'copy', effective_selection: [], correction: [], revision: 3 };
const sourceSnapshot = { source: { name: 'Rondo', task_type: 'Rondo' } };
const data = { session: { id: 'session', revision: 2, session_date: '2026-12-10', club_team_season_id: 'cts', mc_number: 1 },
  slots: [{ id: 'slot', session_id: 'session', duration_minutes: 30 }],
  items: [
    { id: 'copy', kind: 'library_task', session_id: 'session', slot_id: 'slot', source_task_uuid_snapshot: 'task', task_snapshot: sourceSnapshot },
    { id: 'free', kind: 'free', session_id: 'session', slot_id: 'slot', free_title: 'Activación' },
  ] };
const reader = { from: table => ({ select: () => ({ in: async (column, ids) => {
  assert.equal(table, 'planned_session_item_objectives');
  assert.equal(column, 'item_id');
  assert.deepEqual(ids, ['copy', 'free']);
  return { data: [correctionRow, { item_id: 'free', effective_selection: entries }] };
} }) }) };
const reloaded = await attachSessionObjectives(reader, data);
const hydrated = hydratePlannedEditor(reloaded.session, reloaded.slots, reloaded.items);
assert.deepEqual(hydrated.slots[0].items[0].objectiveEntries, []);
verifyPlannedObjectiveChanges(changes, hydrated);
const resumed = reconcilePlannedDoseSave(edited, hydrated, 2);
assert.ok(resumed);
assert.deepEqual(plannedObjectiveChanges(resumed, hydrated), []);
assert.equal(source.objectiveEntries, entries);
assert.equal(data.items[0].task_snapshot, sourceSnapshot);
assert.throws(() => verifyPlannedObjectiveChanges(changes.slice(1), { slots: [] }), /no coinciden/);

const report = aggregateGroupTraining({ ...data, sessions: [data.session], realizations: [{ session_id: 'session' }] }, 'cts');
assert.equal(report.activities.length, 2);
assert.equal(report.minutes, 30);
const assignments = new Map([['copy', correctionRow], ['free', { effective_selection: entries }]]);
assert.deepEqual(filterRealizedActivities(report.activities, assignments, { selection: 'without' }).map(x => x.id), ['copy']);
assert.deepEqual(filterRealizedActivities(report.activities, assignments, {
  selection: 'with', objective: 'press', name: 'activacion', mc: '1', from: '2026-12-10', to: '2026-12-10',
}).map(x => x.id), ['free']);
assert.deepEqual(filterRealizedActivities(report.activities, assignments, { from: '2026-12-11' }), []);
const corrector = { rpc: async (name, args) => {
  assert.equal(name, 'correct_planned_activity_objectives_v1');
  assert.deepEqual(args, { p_cts_id: 'cts', p_item_id: 'copy', p_expected_revision: 2, p_objective_ids: [], p_primary: null });
  return { data: correctionRow };
} };
assert.equal(await saveActivityObjectives(corrector, 'cts', 'copy', 2, EMPTY_OBJECTIVES), correctionRow);
assert.equal(activityObjectiveState(null), 'pending');
assert.equal(activityObjectiveState({ effective_selection: [], correction: null }), 'pending');
assert.equal(activityObjectiveState(correctionRow), 'omitted');
assert.equal(activityObjectiveState({ effective_selection: entries, correction: entries, revision: 4 }), 'classified');
assert.deepEqual(filterRealizedActivities(report.activities, assignments, { status: 'omitted' }).map(x => x.id), ['copy']);
assert.deepEqual(filterRealizedActivities(report.activities, assignments, { status: 'pending' }), []);
const batchCalls = [], accepted = [];
let inFlight = 0;
const result = await omitActivityObjectives({ async rpc(name, args) {
  assert.equal(name, 'correct_planned_activity_objectives_v1');
  assert.equal(args.p_cts_id, 'cts'); assert.deepEqual(args.p_objective_ids, []);
  assert.equal(++inFlight, 1);
  await Promise.resolve();
  inFlight--;
  batchCalls.push([args.p_item_id, args.p_expected_revision]);
  return args.p_item_id === 'conflict' ? { error: { code: 'PT409' } } : {
    data: { item_id: args.p_item_id, revision: args.p_expected_revision + 1, effective_selection: [], correction: [] },
  };
} }, 'cts', [{ id: 'ok', revision: 0 }, { id: 'conflict', revision: 1 }, { id: 'last', revision: 0 }], row => accepted.push(row.item_id));
assert.deepEqual(batchCalls, [['ok', 0], ['conflict', 1], ['last', 0]]);
assert.deepEqual(accepted, ['ok', 'last']);
assert.equal(result.failed[0].error.code, 'PT409');
await assert.rejects(saveActivityObjectives({ rpc: async () => ({ error: { code: 'PT409' } }) }, 'cts', 'copy', 2, EMPTY_OBJECTIVES), { code: 'PT409' });
await assert.rejects(saveActivityObjectives({ rpc: async () => ({ error: { code: '42501' } }) }, 'closed', 'copy', 2, EMPTY_OBJECTIVES), { code: '42501' });
assert.equal(await readObjectiveScope({ rpc: async () => ({ error: { code: 'PGRST202' } }) }, 'cts'), null);

const sql = read('../../supabase_training_objectives_phase2.sql');
assert.match(sql, /coalesce\(correction, original_selection\)\) stored/i);
assert.match(sql, /for update of season;[\s\S]*return public\.lock_training_objective_scope_v1\(v_cts, false\)/i);
assert.match(sql, /p_expected_revision is distinct from coalesce\(v_row.revision, 0\)[\s\S]*errcode = 'PT409'/i);
assert.match(sql, /v_revision := public\.save_planned_session_classification_v2[\s\S]*planned_session_realizations[\s\S]*on conflict \(item_id\) do nothing/i);
assert.doesNotMatch(sql, /update public\.(planned_session_items|planned_training_sessions|planned_session_realizations)\b/i);
assert.match(sql, /planned_session_delete_contract_v1\(\) is not true[\s\S]*planned_session_delete_contract_v1\(\) is not true/);
const taskForm = read('../components/training/TrainingTasksSection.jsx');
assert.match(taskForm, /Objetivo principal[\s\S]*Descripción[\s\S]*col-span-2">\{objectiveField\}[\s\S]*Fase del juego/);
const sessionForm = read('../components/training/PlannedSessionDocument.jsx');
assert.match(sessionForm, /<PlannedSessionPrint[\s\S]*<dialog[\s\S]*<TrainingObjectiveSelector/);
assert.equal((sessionForm.match(/<TrainingObjectiveSelector/g) || []).length, 1);
const originalText = 'Orientar la presión.\nMantener las ayudas.';
assert.deepEqual(splitTrainingObjectiveText(originalText), { generated: '', manual: originalText });
const catalogEntries = [
  { id: 'a', name: 'Coberturas' }, { id: 'b', name: 'Centros laterales', primary: true },
  { id: 'c', name: ' coberturas ' },
];
assert.deepEqual(trainingObjectiveNames(), []);
assert.deepEqual(trainingObjectiveNames([catalogEntries[0]]), ['Coberturas']);
assert.deepEqual(trainingObjectiveNames(catalogEntries), ['Centros laterales', 'Coberturas']);
assert.deepEqual(trainingObjectiveNames(catalogEntries, { objectiveIds: ['a'], primaryObjectiveId: null }), ['Coberturas']);
const descriptive = composeTrainingObjectiveText(trainingObjectiveNames(catalogEntries).join(' · '), originalText);
const decoded = splitTrainingObjectiveText(descriptive);
assert.equal(composeTrainingObjectiveText(decoded.generated, decoded.manual), descriptive);
assert.equal(composeTrainingObjectiveText('', decoded.manual), originalText);
const rollback = read('../../supabase_training_objectives_phase2_rollback.sql');
assert.match(rollback, /access exclusive mode[\s\S]*if exists[\s\S]*raise exception[\s\S]*drop table/);
assert.doesNotMatch(rollback, /drop .* cascade/i);
console.log('Objetivos fase 2: guardado, CAS, recarga, corrección vacía, filtros y contratos SQL estáticos correctos');
