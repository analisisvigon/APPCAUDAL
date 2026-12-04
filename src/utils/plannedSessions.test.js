import assert from 'node:assert/strict';
import {
  buildPlannedSavePayload,
  createEmptyPlannedEditor,
  deriveSessionMaterial,
  composeSessionMaterial,
  sessionMaterialStateFromInput,
  readSessionMaterialState,
  getPlannedDuration,
  createPlannedLibraryItem,
  plannedSeriesDuration,
  plannedExerciseTaskDuration,
  plannedExerciseTaskDurationPreservingManual,
  hydratePlannedEditor,
  getPlannedEditorIssues,
  isPlannedMicrocycle,
  plannedMicrocycleDisplay,
  PLANNED_MICROCYCLE_OPTIONS,
  validatePlannedEditor,
} from './plannedSessions.js';

const season = { starts_on: '2026-07-01', ends_on: '2027-06-30' };
const seriesItem = createPlannedLibraryItem('series-item', {
  id: 'library-task', series_count: 2, minutes_per_series: 6, duration_minutes: 12,
});
assert.equal(seriesItem.minutes, '12', 'la copia propuesta conserva la duración original');
assert.equal(seriesItem.preview.series_count, 2);
assert.equal(plannedSeriesDuration(2, 6), 12);
assert.equal(plannedSeriesDuration(2, 0), null);
assert.equal(plannedExerciseTaskDuration([seriesItem, { minutes: '9' }]), '12', 'dos tareas simultáneas no suman tiempos');
assert.equal(plannedExerciseTaskDuration([], '15'), '15');
assert.equal(plannedExerciseTaskDurationPreservingManual([{ minutes: '12' }], '20'), '20',
  'una duración manual válida no se reduce al cambiar la dosificación');
assert.equal(plannedExerciseTaskDurationPreservingManual([{ minutes: '24' }], '10'), '24',
  'una duración manual inferior se eleva para cubrir la tarea');
const session = {
  id: 'session-1', revision: 3, planning_state: 'draft', session_number: null,
  session_date: '2026-10-18', starts_at: '10:00:00', objectives: 'Trabajo actual',
  staff_observations: 'Mantener esta nota',
};
const slots = [
  { id: 'slot-1', phase: 'main', sort_order: 0, duration_minutes: 20 },
  { id: 'slot-2', phase: 'main', sort_order: 1, duration_minutes: 25 },
];
const items = [
  { id: 'item-1', session_id: 'session-1', slot_id: 'slot-1', sort_order: 0,
    kind: 'free', free_title: 'Actividad 1', activity_minutes: 15 },
  { id: 'item-2', session_id: 'session-1', slot_id: 'slot-1', sort_order: 1,
    kind: 'free', free_title: 'Actividad 2', activity_minutes: 20 },
  { id: 'item-3', session_id: 'session-1', slot_id: 'slot-2', sort_order: 0,
    kind: 'free', free_title: 'Actividad 3', activity_minutes: 10 },
];
const original = hydratePlannedEditor(session, slots, items);
assert.equal(hydratePlannedEditor({ ...session, cancelled_at: '2026-10-26T10:00:00Z' }, slots, items).cancelled_at,
  '2026-10-26T10:00:00Z', 'la ficha y la impresión conservan la marca de anulación');
assert.equal(original.cancelled_at, null, 'una sesión antigua sin columnas nuevas sigue siendo legible');
assert.deepEqual(PLANNED_MICROCYCLE_OPTIONS.map(([value]) => value),
  ['', 'MD-7', 'MD-6', 'MD-5', 'MD-4', 'MD-3', 'MD-2', 'MD-1', 'MD',
    'MD+1', 'MD+2', 'MD+3', 'MD+4', 'MD+5', 'MD+6', 'MD+7']);
assert.equal(isPlannedMicrocycle('MD-3'), true);
assert.equal(isPlannedMicrocycle('MD-6'), true);
assert.equal(isPlannedMicrocycle('MD-8'), false);
assert.equal(plannedMicrocycleDisplay('Patrón anterior'), 'Valor anterior: Patrón anterior');
const legacy = hydratePlannedEditor({ ...session, morphology_pattern: 'Patrón anterior' }, slots, items);
assert.equal(legacy.header.morphology_pattern, 'Patrón anterior');
assert.deepEqual(buildPlannedSavePayload({ ...legacy, header: { ...legacy.header, objectives: 'Nuevo' } }, legacy).p_header,
  { objectives: 'Nuevo' }, 'editar otra cabecera no reescribe el valor histórico');
assert.deepEqual(buildPlannedSavePayload({ ...legacy, header: { ...legacy.header, morphology_pattern: 'MD-3' } }, legacy).p_header,
  { morphology_pattern: 'MD-3' }, 'un MD elegido reemplaza expresamente el texto anterior');
assert.deepEqual(buildPlannedSavePayload({ ...legacy, header: { ...legacy.header, morphology_pattern: '' } }, legacy).p_header,
  { morphology_pattern: null }, 'Sin asignar borra expresamente el valor anterior');
const reloaded = hydratePlannedEditor({ ...session, morphology_pattern: 'MD-3' }, slots, items);
assert.equal(reloaded.header.morphology_pattern, 'MD-3', 'el MD persiste tras la lectura del modelo');
assert.equal(deriveSessionMaterial([{ items: [
  { kind: 'library_task', snapshot: { source: { material: 'Conos, Petos' } }, working: {} },
  { kind: 'library_task', snapshot: { source: { material: 'balones' } }, working: { material: 'petos; Picas' } },
  { kind: 'free', description: 'Material: no estructurado' },
] }]), 'Conos, Petos, Picas', 'deduplica material explícito y respeta cambios de la copia');
const copiedMaterials = [{ items: [
  { kind: 'library_task', snapshot: { source: { material: 'Conos, Petos' } }, working: {} },
  { kind: 'library_task', snapshot: { source: { material: '  conos ; Balones' } }, working: {} },
] }];
assert.equal(deriveSessionMaterial(copiedMaterials), 'Conos, Petos, Balones');
const materialState = sessionMaterialStateFromInput('Petos, Picas', copiedMaterials);
assert.deepEqual(materialState, { version: 1, manual: ['Picas'], excluded: ['conos', 'balones'] });
assert.equal(composeSessionMaterial(copiedMaterials, materialState), 'Petos, Picas');
assert.equal(composeSessionMaterial([{ items: [copiedMaterials[0].items[0]] }], materialState),
  'Petos, Picas', 'retirar un ejercicio conserva el aporte manual');
assert.equal(composeSessionMaterial([], { version: 1, manual: ['Conos'], excluded: [] }),
  'Conos', 'un aporte marcado manualmente permanece al retirar su tarea de origen');
assert.deepEqual(sessionMaterialStateFromInput('Conos', copiedMaterials,
  { version: 1, manual: ['Conos'], excluded: [] }).manual, ['Conos'],
  'editar el listado no pierde una procedencia manual explícita');
assert.equal(composeSessionMaterial([{ items: [{ kind: 'library_task',
  snapshot: { source: { material: 'Conos, Petos' } }, working: { material: 'Conos, Cintas' } }] }], materialState),
  'Cintas, Picas', 'editar la copia recalcula sin reintroducir lo excluido');
assert.deepEqual(readSessionMaterialState(JSON.parse(JSON.stringify(materialState))), materialState,
  'el estado se puede hidratar tras cerrar y reabrir');
assert.equal(composeSessionMaterial(copiedMaterials,
  readSessionMaterialState(JSON.parse(JSON.stringify(materialState)))), 'Petos, Picas',
  'guardar y recargar no duplica materiales');
assert.equal(readSessionMaterialState(null), null, 'una sesión histórica no se activa automáticamente');
assert.equal(original.header.starts_at, '10:00');
assert.equal(getPlannedDuration(original.slots), 45,
  'la duración suma ejercicios, no tareas paralelas');
assert.deepEqual(validatePlannedEditor(original, season), []);

const unchanged = buildPlannedSavePayload(original, original);
assert.deepEqual(unchanged.p_header, {}, 'una cabecera sin cambios no borra datos');
assert.deepEqual(unchanged.p_removed_item_ids, []);
assert.deepEqual(unchanged.p_removed_slot_ids, []);
assert.deepEqual(Object.keys(unchanged).sort(), [
  'p_expected_revision', 'p_header', 'p_removed_item_ids', 'p_removed_slot_ids',
  'p_requested_number', 'p_session_date', 'p_session_id', 'p_slots',
].sort());
assert.equal(unchanged.p_slots[0].items[0].kind, 'free');

const pendingLibrary = createPlannedLibraryItem('pending-item', {
  id: 'library-task', name: 'Rondo', duration_minutes: 12,
  series_count: 2, minutes_per_series: 6,
});
pendingLibrary.working = { series_count: 3, minutes_per_series: 5, duration_minutes: 15 };
const pendingPayload = buildPlannedSavePayload({
  ...createEmptyPlannedEditor(), id: 'session-pending', revision: 1,
  session_date: '2026-10-18',
  slots: [{ id: 'pending-slot', phase: 'main', duration: '20', items: [pendingLibrary] }],
}, { ...createEmptyPlannedEditor(), id: 'session-pending', revision: 1,
  session_date: '2026-10-18', slots: [] });
assert.deepEqual(pendingPayload.p_slots[0].items[0].working,
  { series_count: 3, minutes_per_series: 5, duration_minutes: 15 },
  'la dosificación editada antes del snapshot viaja como parche de la copia');
assert.deepEqual(Object.keys(unchanged.p_slots[0].items[0]).sort(), [
  'id', 'sort_order', 'kind', 'free_title', 'free_description',
  'free_comments', 'free_url', 'activity_minutes', 'statistical_classification', 'statistical_classification_expected',
].sort());

const changed = {
  ...original,
  header: { ...original.header, objectives: 'Nuevo objetivo', staff_observations: '' },
  slots: [
    { ...original.slots[1], items: [original.slots[1].items[0], original.slots[0].items[1]] },
    { ...original.slots[0], items: [original.slots[0].items[0]] },
  ],
};
const payload = buildPlannedSavePayload(changed, original);
assert.deepEqual(payload.p_header, {
  objectives: 'Nuevo objetivo', staff_observations: null,
}, 'PATCH diferencia valor, borrado explícito y clave omitida');
assert.equal(payload.p_slots[0].id, 'slot-2', 'reordenar conserva el UUID');
assert.equal(payload.p_slots[0].sort_order, 0);
assert.equal(payload.p_slots[0].items[1].id, 'item-2', 'mover conserva el UUID');
assert.deepEqual(payload.p_removed_item_ids, [], 'mover no elimina la actividad');

const removed = { ...original, slots: [{ ...original.slots[1], items: [] }] };
const removedPayload = buildPlannedSavePayload(removed, original);
assert.deepEqual(removedPayload.p_removed_slot_ids, ['slot-1']);
assert.deepEqual(removedPayload.p_removed_item_ids, ['item-1', 'item-2', 'item-3']);
assert.ok(validatePlannedEditor({ ...removed, planning_state: 'confirmed' }, season)
  .some((message) => message.includes('Tarea A es obligatoria')));
assert.ok(validatePlannedEditor({ ...original, session_date: '2027-07-01' }, season).length);
assert.ok(validatePlannedEditor({ ...original, slots: [{ ...original.slots[0], duration: '10' }] }, season)
  .some((message) => message.includes('no superar el ejercicio')));
const missingTitle = { ...original, slots: [{ ...original.slots[0], items: [
  original.slots[0].items[0], { ...original.slots[0].items[1], title: '' },
] }, original.slots[1]] };
assert.deepEqual(getPlannedEditorIssues(missingTitle, season).filter((issue) => issue.field === 'title'), [
  { message: 'Ejercicio 1, Tarea B: escribe un título de hasta 160 caracteres.',
    field: 'title', slotId: 'slot-1', itemId: 'item-2' },
]);
assert.equal(getPlannedDuration([original.slots[0]]), 20, 'dos tareas no duplican el tiempo');
for (const invalidMinutes of ['-1', '0', '1.5', '2e2']) {
  const invalid = { ...original, slots: [{ ...original.slots[0], items: [
    { ...original.slots[0].items[0], minutes: invalidMinutes }, original.slots[0].items[1],
  ] }, original.slots[1]] };
  assert.ok(getPlannedEditorIssues(invalid, season).some((issue) =>
    issue.field === 'minutes' && issue.itemId === 'item-1'),
  `el tiempo propio ${invalidMinutes} no puede llegar al guardado`);
}
assert.ok(!getPlannedEditorIssues({ ...original, slots: [{ ...original.slots[0], items: [
  { ...original.slots[0].items[0], minutes: '' }, original.slots[0].items[1],
] }, original.slots[1]] }, season).some((issue) => issue.field === 'minutes'),
'el tiempo propio vacío sigue siendo válido');
assert.ok(getPlannedEditorIssues({ ...original, slots: [{ ...original.slots[0], items: [
  ...original.slots[0].items, { ...original.slots[1].items[0], id: 'item-4' },
] }, original.slots[1]] }, season).some((issue) => issue.message.includes('máximo de dos tareas')));
assert.equal(createEmptyPlannedEditor().session_date, '', 'no se inventa una fecha deportiva');

console.log('planned sessions model tests passed');
