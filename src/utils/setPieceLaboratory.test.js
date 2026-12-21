import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  SET_PIECE_LAB_CATEGORY,
  SET_PIECE_LAB_BASE_TYPES,
  SET_PIECE_LAB_MARKINGS,
  SET_PIECE_LAB_MECHANISMS,
  SET_PIECE_LAB_TYPES,
  SET_PIECE_LAB_ZONES,
  SET_PIECE_PHASES,
  TRAINING_LIBRARY_SECTIONS,
  buildSetPieceLaboratoryPayload,
  createSetPieceLaboratoryDraft,
  duplicateSetPieceLaboratoryItem,
  filterAndSortSetPieceLaboratoryItems,
  getSetPieceClassificationLabel,
  getSetPieceLaboratoryMeta,
  getSetPiecePhase,
  getSetPieceType,
  getTrainingLibrarySection,
  hasStoredSetPieceTacticalMeta,
  isSetPieceLibraryItem,
  isSetPieceLaboratoryItem,
  mergeSetPieceLaboratoryEditorChange,
  normalizeTrainingLibraryClassification,
  partitionTrainingLibraryItems,
  prepareSetPieceLaboratoryItem,
  saveSetPieceLaboratoryDraft,
  upsertSetPieceLaboratoryItem,
  validateSetPieceLaboratoryMeta,
} from './setPieceLaboratory.js';
import { getSetPieceTacticalMeta, setSetPieceTacticalMeta } from './setPieceProfessional.js';

assert.deepEqual(SET_PIECE_LAB_ZONES, ['Primer palo', 'Zona media', 'Segundo palo', 'En corto', 'Frontal']);
assert.deepEqual(SET_PIECE_LAB_MECHANISMS, ['Bloqueo', 'Arrastre', 'Ataque de zona']);
assert.deepEqual(SET_PIECE_LAB_MARKINGS, ['Zonal', 'Individual', 'Mixto']);
assert.equal(SET_PIECE_LAB_CATEGORY, 'ABP Laboratorio');
assert.equal([...SET_PIECE_LAB_ZONES, ...SET_PIECE_LAB_MECHANISMS, ...SET_PIECE_LAB_MARKINGS].some((value) => ['Segundo balón', 'Pantalla', 'Rechace', 'Liberación', 'Otro', 'Sin clasificar'].includes(value)), false);
assert.equal(isSetPieceLaboratoryItem({ categoria: 'ABP Laboratorio' }), true);
assert.equal(isSetPieceLaboratoryItem({ categoria: 'ABP Ofensiva' }), true);
assert.equal(isSetPieceLaboratoryItem({ categoria: 'ABP Defensiva' }), true);
assert.equal(isSetPieceLaboratoryItem({ categoria: '  ABP\u200B OFENSIVA.  ' }), true, 'la clasificación tolera Unicode invisible, caja, espacios y puntuación sin usar parciales');
assert.equal(normalizeTrainingLibraryClassification('  Acción  a balón parado. '), 'accion a balon parado');
assert.equal(isSetPieceLibraryItem({ categoria: 'Estrategia', tipo: 'Ejercicio táctico' }), false, 'Estrategia no se convierte en ABP por una coincidencia ambigua');
assert.equal(isSetPieceLibraryItem({ categoria: 'Estrategia', tipo: 'corner_ofensivo' }), true, 'el legacy Estrategia solo entra por un tipo ABP exacto');
assert.equal(isSetPieceLibraryItem({ categoria: 'Trabajo ABP ofensiva en transición', tipo: 'Ejercicio' }), false, 'no se aceptan coincidencias parciales');
assert.deepEqual(SET_PIECE_LAB_TYPES.map((entry) => entry.id), [
  'corner_ofensivo',
  'falta_lateral_ofensiva',
  'saque_banda_ofensivo',
  'saque_inicio_ofensivo',
  'corner_defensivo',
  'falta_lateral_defensiva',
  'saque_banda_defensivo',
], 'el catálogo central contiene exclusivamente los siete tipos reales de APPCAUDAL');
assert.deepEqual(SET_PIECE_LAB_BASE_TYPES.map((entry) => entry.id), ['corner', 'wide_free_kick', 'throw_in', 'kickoff']);
assert.equal(getSetPiecePhase('CORNER-DEFENSIVO'), SET_PIECE_PHASES.DEFENSIVE, 'el adaptador tolera variantes legacy de caja y separadores');
assert.equal(getSetPieceType('falta_lateral_ofensiva'), 'wide_free_kick');
assert.equal(getSetPieceClassificationLabel({ tipo: 'saque_banda_defensivo' }), 'Defensiva · Saque de banda');
assert.equal(getSetPiecePhase({ categoria: 'ABP Ofensiva', tipo: 'tipo_legacy' }), SET_PIECE_PHASES.OFFENSIVE, 'una categoría histórica solo aporta la fase que realmente contiene');
assert.equal(getSetPieceType({ categoria: 'ABP Ofensiva', tipo: 'tipo_legacy' }), SET_PIECE_PHASES.UNCLASSIFIED);
assert.equal(getSetPieceClassificationLabel({ categoria: 'ABP Ofensiva', tipo: 'tipo_legacy' }), 'Sin clasificar', 'no se inventa un tipo cuando el dato legacy no basta');

const classificationFixtures = [
  { id: 'A', nombre: 'Técnica de pase', categoria: 'Ejercicios técnicos', tipo: 'Ejercicio' },
  { id: 'B', nombre: 'ABP ofensiva nueva', categoria: 'ABP Ofensiva', tipo: 'corner_ofensivo' },
  { id: 'C', nombre: 'ABP defensiva nueva', categoria: 'ABP Defensiva', tipo: 'corner_defensivo' },
  { id: 'D', nombre: 'ABP ofensiva nueva copia', categoria: 'ABP Ofensiva', tipo: 'corner_ofensivo' },
  { id: 'F', nombre: 'Desde atrás', categoria: 'ABP OFENSIVA', tipo: 'saque_inicio_ofensivo' },
  { id: 'G', nombre: 'Acumulación', categoria: 'ABP OFENSIVA', tipo: 'corner_ofensivo' },
];
const classified = partitionTrainingLibraryItems(classificationFixtures);
assert.deepEqual(classified[TRAINING_LIBRARY_SECTIONS.EXERCISES].map((item) => item.id), ['A']);
assert.deepEqual(classified[TRAINING_LIBRARY_SECTIONS.SET_PIECES].map((item) => item.id), ['B', 'C', 'D', 'F', 'G']);
assert.equal(new Set([...classified.exercises, ...classified['set-pieces']].map((item) => item.id)).size, classificationFixtures.length, 'cada fila se presenta una sola vez');
assert.equal(getTrainingLibrarySection(classificationFixtures[4]), TRAINING_LIBRARY_SECTIONS.SET_PIECES, 'Desde atrás se abre en ABP');
assert.equal(getTrainingLibrarySection(classificationFixtures[5]), TRAINING_LIBRARY_SECTIONS.SET_PIECES, 'Acumulación se abre en ABP');
const afterDeletingAbp = partitionTrainingLibraryItems(classificationFixtures.filter((item) => item.id !== 'C'));
assert.equal(afterDeletingAbp[TRAINING_LIBRARY_SECTIONS.SET_PIECES].some((item) => item.id === 'C'), false, 'eliminar una ABP no la desplaza a Ejercicios');
assert.deepEqual(afterDeletingAbp[TRAINING_LIBRARY_SECTIONS.EXERCISES].map((item) => item.id), ['A']);

const draft = createSetPieceLaboratoryDraft('corner_ofensivo');
assert.match(draft.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i, 'el id maestro es compatible con la columna uuid existente');
assert.equal(getSetPieceLaboratoryMeta(draft).libraryStatus, 'draft');
assert.deepEqual(validateSetPieceLaboratoryMeta({ ...getSetPieceLaboratoryMeta(draft), libraryStatus: 'ready' }), ['Zona objetivo', 'Mecanismo principal', 'Marcaje rival']);
assert.deepEqual(validateSetPieceLaboratoryMeta({ ...getSetPieceLaboratoryMeta(draft), libraryStatus: 'ready' }, 'corner_defensivo'), ['Tipo de defensa'], 'una defensiva no exige campos ofensivos ocultos');
assert.deepEqual(validateSetPieceLaboratoryMeta({ ...getSetPieceLaboratoryMeta(draft), libraryStatus: 'ready', libraryMarking: 'Mixto' }, 'corner_defensivo'), [], 'Tipo de defensa basta para validar la clasificación defensiva');

const tacticalMeta = {
  ...getSetPieceTacticalMeta(draft.elements),
  signal: 'MANO ARRIBA',
  objective: 'Liberar segundo palo',
  generalInstruction: 'Bloquear y atacar',
  libraryZone: 'Segundo palo',
  libraryMechanism: 'Bloqueo',
  libraryMarking: 'Zonal',
  libraryStatus: 'ready',
  libraryFavorite: true,
};
draft.nombre = 'Córner bloqueo segundo palo';
draft.elements = setSetPieceTacticalMeta([
  { id: 'player-1', type: 'player', x: 42, y: 31, label: '1', roles: ['Bloqueador'], targetId: 'arrow-1' },
  { id: 'arrow-1', type: 'arrow', x1: 42, y1: 31, x2: 62, y2: 18, sourceId: 'player-1' },
], tacticalMeta);
assert.deepEqual(validateSetPieceLaboratoryMeta(getSetPieceLaboratoryMeta(draft)), []);

const payload = buildSetPieceLaboratoryPayload(draft);
assert.equal(payload.id, draft.id);
assert.equal(payload.categoria, SET_PIECE_LAB_CATEGORY);
assert.equal(payload.objetivo, 'Liberar segundo palo');
assert.equal(getSetPieceTacticalMeta(payload.elements).signal, 'MANO ARRIBA', 'SEÑAL persiste en elements/tactical_meta sin columna nueva');
assert.equal(getSetPieceTacticalMeta(payload.elements).linkStatus, 'master');
const offensivePayload = buildSetPieceLaboratoryPayload({ ...draft, categoria: 'ABP Ofensiva' });
assert.equal(offensivePayload.categoria, 'ABP Ofensiva', 'editar una ABP histórica conserva su categoría y no crea otra fila');
const closedDeliveryPayload = buildSetPieceLaboratoryPayload({
  ...draft,
  elements: setSetPieceTacticalMeta(draft.elements, { ...getSetPieceLaboratoryMeta(draft), deliveryType: 'closed' }),
});
assert.equal(getSetPieceLaboratoryMeta(closedDeliveryPayload).deliveryType, 'closed', 'Tipo de golpeo se persiste en tactical_meta');
assert.equal(getSetPieceLaboratoryMeta(duplicateSetPieceLaboratoryItem(closedDeliveryPayload)).deliveryType, 'closed', 'duplicar conserva Tipo de golpeo');
assert.equal(getSetPieceLaboratoryMeta(prepareSetPieceLaboratoryItem({ ...payload, id: 'legacy-delivery', elements: [] })).deliveryType, '', 'una ABP antigua abre como Sin definir');

const preparedLegacy = prepareSetPieceLaboratoryItem({
  ...payload,
  id: 'legacy-lab-item',
  descripcion: 'Consigna antigua',
  objetivo: 'Objetivo antiguo',
  variantes: 'Alternativa antigua',
  elements: [],
});
assert.equal(getSetPieceLaboratoryMeta(preparedLegacy).objective, 'Objetivo antiguo', 'los campos existentes se incorporan una sola vez a la fuente maestra');
const clearedLegacyMeta = {
  ...getSetPieceLaboratoryMeta(preparedLegacy),
  objective: '',
  generalInstruction: '',
  alternative: '',
};
const clearedPayload = buildSetPieceLaboratoryPayload({
  ...preparedLegacy,
  elements: setSetPieceTacticalMeta(preparedLegacy.elements, clearedLegacyMeta),
});
assert.equal(clearedPayload.objetivo, '', 'vaciar el objetivo no recupera un valor antiguo de la columna legacy');
assert.equal(clearedPayload.descripcion, '', 'vaciar la consigna no recupera un valor antiguo de la columna legacy');
assert.equal(clearedPayload.variantes, '', 'vaciar la alternativa no recupera un valor antiguo de la columna legacy');
const unknownLegacy = prepareSetPieceLaboratoryItem({ ...payload, tipo: 'tipo_inexistente', categoria: 'ABP Laboratorio' });
assert.equal(unknownLegacy.tipo, 'tipo_inexistente', 'un tipo antiguo se conserva y no se convierte en córner ofensivo');
assert.equal(buildSetPieceLaboratoryPayload(unknownLegacy).tipo, 'tipo_inexistente', 'guardar otros cambios no destruye el valor legacy sin clasificar');
assert.equal(getSetPieceClassificationLabel(unknownLegacy), 'Sin clasificar');

const legacyOnlyRow = {
  ...payload,
  id: 'legacy-only-row',
  descripcion: 'Consigna desde columna legacy',
  objetivo: 'Objetivo desde columna legacy',
  variantes: 'Alternativa desde columna legacy',
  elements: [{ id: 'legacy-ball', type: 'ball', x: 8, y: 8 }],
};
assert.equal(hasStoredSetPieceTacticalMeta(legacyOnlyRow.elements), false);
const migratedLegacyOnlyRow = prepareSetPieceLaboratoryItem(legacyOnlyRow);
assert.equal(getSetPieceLaboratoryMeta(migratedLegacyOnlyRow).generalInstruction, 'Consigna desde columna legacy', 'una fila realmente legacy se migra una sola vez a tactical_meta');
assert.equal(hasStoredSetPieceTacticalMeta(migratedLegacyOnlyRow.elements), true);

const canonicalEmptyRow = {
  ...legacyOnlyRow,
  id: 'canonical-empty-row',
  elements: setSetPieceTacticalMeta(legacyOnlyRow.elements, {
    ...getSetPieceTacticalMeta([]),
    objective: '',
    generalInstruction: '',
    alternative: '',
  }),
};
const preparedCanonicalEmptyRow = prepareSetPieceLaboratoryItem(canonicalEmptyRow);
assert.equal(getSetPieceLaboratoryMeta(preparedCanonicalEmptyRow).objective, '', 'un objetivo vacío canónico no revive la columna legacy');
assert.equal(getSetPieceLaboratoryMeta(preparedCanonicalEmptyRow).generalInstruction, '', 'una consigna vacía canónica no revive la columna legacy');
assert.equal(getSetPieceLaboratoryMeta(preparedCanonicalEmptyRow).alternative, '', 'una alternativa vacía canónica no revive la columna legacy');
assert.equal(preparedCanonicalEmptyRow.objetivo, '', 'el estado React no conserva una copia legacy obsoleta del objetivo');
assert.equal(preparedCanonicalEmptyRow.descripcion, '', 'el estado React se sincroniza con la fuente canónica');
assert.equal(preparedCanonicalEmptyRow.variantes, '', 'las columnas de compatibilidad quedan sincronizadas');

const createSaveDouble = ({ responseId, error, stale = false } = {}) => {
  const trace = { table: '', operation: '', payload: null, filters: [], selected: false, single: false };
  const builder = {
    insert(value) { trace.operation = 'insert'; trace.payload = value; return builder; },
    update(value) { trace.operation = 'update'; trace.payload = value; return builder; },
    eq(column, value) { trace.filters.push([column, value]); return builder; },
    is(column, value) { trace.filters.push([column, value]); return builder; },
    select() { trace.selected = true; return builder; },
    async maybeSingle() { return builder.single(); },
    async single() {
      trace.single = true;
      if (error) return { data: null, error };
      if (stale) return { data: null, error: null };
      const filterId = trace.filters.find(([column]) => column === 'id')?.[1];
      const id = responseId ?? trace.payload?.id ?? filterId;
      return {
        data: {
          ...trace.payload,
          id,
          created_at: '2026-08-01T10:00:00.000Z',
          updated_at: '2026-08-12T10:00:00.000Z',
        },
        error: null,
      };
    },
  };
  return {
    trace,
    client: { from(table) { trace.table = table; return builder; } },
  };
};

const persistenceRowId = '11111111-1111-4111-8111-111111111111';
const persistenceElements = [
  { id: 'participant-5', type: 'player', x: 22, y: 31, label: '5', player_id: 'player-a', roles: ['Bloqueador'], note: 'Consigna A', sequenceOrder: 1, primaryResponsibility: true },
  { id: 'ball-persist', type: 'ball', x: 8, y: 9 },
  { id: 'arrow-persist', type: 'arrow', x1: 22, y1: 31, x2: 58, y2: 14 },
  { id: 'curve-persist', type: 'curved_arrow', x1: 30, y1: 48, x2: 65, y2: 18, controlX: 58, controlY: 46 },
  { id: 'curve-dashed-persist', type: 'curved_arrow', dashed: true, x1: 18, y1: 50, x2: 70, y2: 22, controlX: 51, controlY: 54 },
  { id: 'dash-persist', type: 'dashed_arrow', x1: 28, y1: 45, x2: 62, y2: 20 },
  { id: 'block-persist', type: 'block', x: 43, y: 24, width: 8, label: 'BLOQUEO' },
  { id: 'zone-old', type: 'zone', x: 60, y: 10, width: 20, height: 15, label: 'ZONA ANTIGUA' },
  { id: 'text-delete', type: 'text', x: 16, y: 18, label: 'BORRAR' },
];
const persistenceMetaA = {
  ...getSetPieceTacticalMeta([]),
  signal: '',
  objective: 'DEFENSA MIXTA',
  saqueType: 'Saque largo',
  whenToUse: 'Primeros córners',
  generalInstruction: 'Texto antiguo',
  risk: 'Riesgo A',
  alternative: 'Alternativa A',
  observations: 'Observación A',
  tags: ['a'],
  rating: 2,
  libraryZone: 'Primer palo',
  libraryMechanism: 'Bloqueo',
  libraryMarking: 'Mixto',
  deliveryType: 'open',
  libraryStatus: 'draft',
  libraryFavorite: false,
  displayLayers: { dorsals: true, abbreviations: true, roles: true, chronology: true, zones: true, texts: true },
};
const existingPersistenceDraft = prepareSetPieceLaboratoryItem({
  id: persistenceRowId,
  nombre: 'Versión A',
  tipo: 'corner_ofensivo',
  categoria: SET_PIECE_LAB_CATEGORY,
  descripcion: persistenceMetaA.generalInstruction,
  objetivo: persistenceMetaA.objective,
  variantes: persistenceMetaA.alternative,
  elements: setSetPieceTacticalMeta(persistenceElements, persistenceMetaA),
  created_at: '2026-08-01T10:00:00.000Z',
  updated_at: '2026-08-10T10:00:00.000Z',
});
assert.equal(existingPersistenceDraft.isNew, false, 'una fila cargada de Supabase se trata inequívocamente como edición');

const persistenceElementsB = existingPersistenceDraft.elements
  .filter((element) => element.id !== 'text-delete' && element.id !== 'zone-old')
  .map((element) => element.id === 'participant-5' ? {
    ...element,
    x: 44,
    y: 37,
    player_id: 'player-b',
    roles: ['Rematador', 'Segundo palo'],
    note: 'Consigna individual B',
    sequenceOrder: 3,
    primaryResponsibility: false,
  } : element)
  .concat(
    { id: 'curve-new', type: 'curved_arrow', dashed: true, x1: 15, y1: 55, x2: 73, y2: 19, controlX: 56, controlY: 52 },
    { id: 'zone-new', type: 'zone', x: 19, y: 12, width: 25, height: 18, label: 'ZONA NUEVA' },
  );
const persistenceMetaB = {
  ...getSetPieceLaboratoryMeta(existingPersistenceDraft),
  signal: 'MANO ARRIBA',
  objective: 'DEFENSA ZONAL',
  saqueType: '',
  whenToUse: 'Tras cambio rival',
  generalInstruction: 'Texto nuevo',
  risk: '',
  alternative: 'Alternativa B',
  observations: '',
  tags: ['b', 'persistencia'],
  rating: 5,
  libraryZone: 'Zona media',
  libraryMechanism: 'Arrastre',
  libraryMarking: 'Zonal',
  deliveryType: 'closed',
  libraryStatus: 'ready',
  libraryFavorite: true,
  displayLayers: { dorsals: false, abbreviations: true, roles: false, chronology: true, zones: true, texts: false },
  displayLayersBeforeStructure: { dorsals: true, abbreviations: true, roles: true, chronology: true, zones: true, texts: true },
};
const draftB = {
  ...existingPersistenceDraft,
  nombre: 'Versión B',
  tipo: 'corner_defensivo',
  elements: setSetPieceTacticalMeta(persistenceElementsB, persistenceMetaB),
};
const updateDoubleB = createSaveDouble();
const savedBResult = await saveSetPieceLaboratoryDraft(updateDoubleB.client, draftB);
assert.equal(savedBResult.inserted, false);
assert.equal(savedBResult.rowId, persistenceRowId);
assert.equal(updateDoubleB.trace.table, 'training_library');
assert.equal(updateDoubleB.trace.operation, 'update', 'editar una ABP nunca ejecuta insert');
assert.deepEqual(updateDoubleB.trace.filters, [['id', persistenceRowId], ['updated_at', existingPersistenceDraft.updated_at]],
  'el UPDATE exige el UUID de la fila y la versión abierta al editar');
assert.equal('id' in updateDoubleB.trace.payload, false, 'el id de fila no se mezcla con los campos actualizados');
assert.equal(updateDoubleB.trace.selected && updateDoubleB.trace.single, true, 'el guardado exige una única fila devuelta');

const savedB = savedBResult.saved;
const savedMetaB = getSetPieceLaboratoryMeta(savedB);
assert.equal(savedMetaB.libraryId, persistenceRowId, 'libraryId se sincroniza con la fila maestra, pero no se usa para construir el WHERE');
assert.deepEqual({
  nombre: savedB.nombre,
  tipo: savedB.tipo,
  zone: savedMetaB.libraryZone,
  mechanism: savedMetaB.libraryMechanism,
  marking: savedMetaB.libraryMarking,
  status: savedMetaB.libraryStatus,
  favorite: savedMetaB.libraryFavorite,
  delivery: savedMetaB.deliveryType,
  signal: savedMetaB.signal,
  objective: savedMetaB.objective,
  whenToUse: savedMetaB.whenToUse,
  instruction: savedMetaB.generalInstruction,
  risk: savedMetaB.risk,
  alternative: savedMetaB.alternative,
  observations: savedMetaB.observations,
  tags: savedMetaB.tags,
  rating: savedMetaB.rating,
  layers: savedMetaB.displayLayers,
  previousLayers: savedMetaB.displayLayersBeforeStructure,
}, {
  nombre: 'Versión B',
  tipo: 'corner_defensivo',
  zone: 'Zona media',
  mechanism: 'Arrastre',
  marking: 'Zonal',
  status: 'ready',
  favorite: true,
  delivery: 'closed',
  signal: 'MANO ARRIBA',
  objective: 'DEFENSA ZONAL',
  whenToUse: 'Tras cambio rival',
  instruction: 'Texto nuevo',
  risk: '',
  alternative: 'Alternativa B',
  observations: '',
  tags: ['b', 'persistencia'],
  rating: 5,
  layers: { dorsals: false, abbreviations: true, roles: false, chronology: true, zones: true, texts: false },
  previousLayers: { dorsals: true, abbreviations: true, roles: true, chronology: true, zones: true, texts: true },
}, 'todos los campos de ficha sobreviven a update → respuesta → reconstrucción');
const savedParticipantB = savedB.elements.find((element) => element.id === 'participant-5');
assert.deepEqual(savedParticipantB, persistenceElementsB.find((element) => element.id === 'participant-5'), 'vínculo, roles, consigna, orden, responsable y x/y persisten exactamente');
['ball-persist', 'arrow-persist', 'curve-persist', 'curve-dashed-persist', 'dash-persist', 'block-persist', 'curve-new', 'zone-new'].forEach((id) => {
  assert.deepEqual(savedB.elements.find((element) => element.id === id), persistenceElementsB.find((element) => element.id === id), `el elemento de dibujo ${id} sobrevive al round-trip`);
});
assert.equal(savedB.elements.some((element) => element.id === 'text-delete' || element.id === 'zone-old'), false, 'los elementos borrados no reaparecen');
assert.equal(savedB.descripcion, 'Texto nuevo');
assert.equal(savedB.objetivo, 'DEFENSA ZONAL');
assert.equal(savedB.variantes, 'Alternativa B');

const persistenceMetaC = {
  ...savedMetaB,
  signal: '',
  objective: '',
  generalInstruction: '',
  alternative: '',
  libraryStatus: 'draft',
};
const draftC = {
  ...savedB,
  nombre: 'Versión C',
  elements: setSetPieceTacticalMeta(savedB.elements.map((element) => element.id === 'participant-5' ? {
    ...element,
    player_id: 'player-c',
    roles: ['Zona 1'],
    note: '',
  } : element), persistenceMetaC),
};
const mergedDraftC = mergeSetPieceLaboratoryEditorChange(savedB, {
  titulo: 'Versión C',
  consigna: '',
  elements: draftC.elements,
});
assert.equal(mergedDraftC.descripcion, '', 'el estado React toma la consigna de tactical_meta, no de una copia anterior');
assert.equal(mergedDraftC.objetivo, '', 'el estado React sincroniza también el objetivo vacío');
assert.equal(mergedDraftC.variantes, '', 'el estado React sincroniza la alternativa vacía');
assert.equal(mergedDraftC.id, persistenceRowId, 'fusionar cambios del editor no altera la identidad de la fila');
const updateDoubleC = createSaveDouble();
const savedC = (await saveSetPieceLaboratoryDraft(updateDoubleC.client, mergedDraftC)).saved;
const reopenedC = prepareSetPieceLaboratoryItem(JSON.parse(JSON.stringify(savedC)));
const reopenedMetaC = getSetPieceLaboratoryMeta(reopenedC);
assert.equal(reopenedC.nombre, 'Versión C', 'tres estados sucesivos A → B → C terminan en C');
assert.equal(reopenedMetaC.signal, '', 'valor → vacío permanece vacío tras cerrar, serializar y reabrir');
assert.equal(reopenedMetaC.objective, '');
assert.equal(reopenedMetaC.generalInstruction, '');
assert.equal(reopenedMetaC.alternative, '');
assert.equal(reopenedC.descripcion, '', 'la columna legacy sincronizada tampoco revive la consigna');
assert.deepEqual(reopenedC.elements.find((element) => element.id === 'participant-5').roles, ['Zona 1'], 'los roles C sustituyen exactamente a los anteriores');
assert.equal(reopenedC.elements.find((element) => element.id === 'participant-5').player_id, 'player-c', 'Jugador A → B → C termina vinculado únicamente a C');
assert.equal(reopenedC.elements.find((element) => element.id === 'participant-5').note, '', 'la consigna individual se puede borrar');
assert.deepEqual(upsertSetPieceLaboratoryItem([existingPersistenceDraft], savedB), [savedB], 'la colección local sustituye la fila vieja por la respuesta guardada');

const insertDraft = createSetPieceLaboratoryDraft('corner_ofensivo');
const insertDouble = createSaveDouble();
const insertResult = await saveSetPieceLaboratoryDraft(insertDouble.client, insertDraft);
assert.equal(insertResult.inserted, true);
assert.equal(insertDouble.trace.operation, 'insert', 'solo una jugada nueva ejecuta insert');
assert.deepEqual(insertDouble.trace.filters, [], 'insert no usa IDs internos de elementos como filtro');

const failureDraftSnapshot = JSON.stringify(draftC);
await assert.rejects(
  saveSetPieceLaboratoryDraft(createSaveDouble({ error: new Error('fallo de update') }).client, draftC),
  /fallo de update/,
  'un error real de Supabase se propaga y no se anuncia como guardado',
);
assert.equal(JSON.stringify(draftC), failureDraftSnapshot, 'un update fallido no muta ni pierde el borrador local');
await assert.rejects(saveSetPieceLaboratoryDraft(createSaveDouble({ stale: true }).client, draftC), /El elemento cambió/);
const legacyDouble = createSaveDouble();
await saveSetPieceLaboratoryDraft(legacyDouble.client, { ...draftC, updated_at: null });
assert.deepEqual(legacyDouble.trace.filters, [['id', persistenceRowId], ['updated_at', null]]);
await assert.rejects(
  saveSetPieceLaboratoryDraft(createSaveDouble({ responseId: '22222222-2222-4222-8222-222222222222' }).client, draftC),
  /fila distinta/,
  'una respuesta de otra fila se rechaza explícitamente',
);

const invalidClassification = getSetPieceLaboratoryMeta(setSetPieceTacticalMeta([], {
  libraryZone: 'Segundo balón',
  libraryMechanism: 'Pantalla',
  libraryMarking: 'Otro',
  libraryStatus: 'publicada',
}));
assert.equal(invalidClassification.libraryZone, '');
assert.equal(invalidClassification.libraryMechanism, '');
assert.equal(invalidClassification.libraryMarking, '');
assert.equal(invalidClassification.libraryStatus, 'draft');

const duplicate = duplicateSetPieceLaboratoryItem(payload);
assert.notEqual(duplicate.id, payload.id);
assert.equal(duplicate.nombre, payload.nombre, 'duplicar una jugada conserva exactamente su nombre');
const originalIds = new Set(payload.elements.map((element) => element.id));
assert.equal(duplicate.elements.some((element) => originalIds.has(element.id)), false, 'la copia no comparte IDs internos');
const duplicatePlayer = duplicate.elements.find((element) => element.type === 'player');
const duplicateArrow = duplicate.elements.find((element) => element.type === 'arrow');
assert.equal(duplicatePlayer.targetId, duplicateArrow.id);
assert.equal(duplicateArrow.sourceId, duplicatePlayer.id);

const older = { ...payload, id: 'older', nombre: 'Arrastre frontal', updated_at: '2026-01-01T00:00:00Z', elements: setSetPieceTacticalMeta(payload.elements, { ...tacticalMeta, libraryZone: 'Frontal', libraryMechanism: 'Arrastre', libraryFavorite: false }) };
const newer = { ...payload, id: 'newer', updated_at: '2026-02-01T00:00:00Z' };
assert.deepEqual(filterAndSortSetPieceLaboratoryItems([older, newer], { search: 'segundo', zone: 'Segundo palo' }).map((item) => item.id), ['newer']);
assert.deepEqual(filterAndSortSetPieceLaboratoryItems([older, newer], { favorites: true }).map((item) => item.id), ['newer']);
assert.deepEqual(filterAndSortSetPieceLaboratoryItems([older, newer], { sort: 'updated' }).map((item) => item.id), ['newer', 'older']);

const filterFixtures = [
  { ...older, id: 'oc', nombre: 'Córner zona dos', tipo: 'corner_ofensivo', updated_at: '2026-01-04T00:00:00Z' },
  { ...older, id: 'dc', nombre: 'Córner defensivo zona', tipo: 'corner_defensivo', updated_at: '2026-01-03T00:00:00Z', elements: setSetPieceTacticalMeta(payload.elements, { ...tacticalMeta, libraryFavorite: true }) },
  { ...older, id: 'of', nombre: 'Falta lateral ataque', tipo: 'falta_lateral_ofensiva', updated_at: '2026-01-02T00:00:00Z' },
  { ...older, id: 'dt', nombre: 'Banda defensiva', tipo: 'saque_banda_defensivo', updated_at: '2026-01-01T00:00:00Z' },
  unknownLegacy,
];
assert.equal(filterAndSortSetPieceLaboratoryItems(filterFixtures).length, 5, 'Todas conserva también las jugadas legacy');
assert.deepEqual(filterAndSortSetPieceLaboratoryItems(filterFixtures, { phase: SET_PIECE_PHASES.OFFENSIVE }).map((item) => item.id), ['oc', 'of']);
assert.deepEqual(filterAndSortSetPieceLaboratoryItems(filterFixtures, { phase: SET_PIECE_PHASES.DEFENSIVE }).map((item) => item.id), ['dc', 'dt']);
assert.deepEqual(filterAndSortSetPieceLaboratoryItems(filterFixtures, { phase: SET_PIECE_PHASES.OFFENSIVE, types: ['corner'] }).map((item) => item.id), ['oc']);
assert.deepEqual(filterAndSortSetPieceLaboratoryItems(filterFixtures, { phase: SET_PIECE_PHASES.DEFENSIVE, types: ['corner'] }).map((item) => item.id), ['dc']);
assert.deepEqual(filterAndSortSetPieceLaboratoryItems(filterFixtures, { phase: SET_PIECE_PHASES.OFFENSIVE, types: ['wide_free_kick'] }).map((item) => item.id), ['of']);
assert.deepEqual(filterAndSortSetPieceLaboratoryItems(filterFixtures, { phase: SET_PIECE_PHASES.DEFENSIVE, types: ['throw_in'] }).map((item) => item.id), ['dt']);
assert.deepEqual(filterAndSortSetPieceLaboratoryItems(filterFixtures, { search: 'zona' }).map((item) => item.id), ['oc', 'dc']);
assert.deepEqual(filterAndSortSetPieceLaboratoryItems(filterFixtures, { search: 'zona', phase: SET_PIECE_PHASES.DEFENSIVE, types: ['corner'], favorites: true }).map((item) => item.id), ['dc'], 'búsqueda, fase, tipo y favoritas se combinan');
assert.deepEqual(filterAndSortSetPieceLaboratoryItems(filterFixtures, { phase: SET_PIECE_PHASES.OFFENSIVE, sort: 'name' }).map((item) => item.id), ['oc', 'of'], 'la ordenación se aplica después de filtrar');

const component = fs.readFileSync(new URL('../components/library/SetPieceLaboratory.jsx', import.meta.url), 'utf8');
const editor = fs.readFileSync(new URL('../components/print/SetPieceDiagramEditor.jsx', import.meta.url), 'utf8');
const toolbar = fs.readFileSync(new URL('../components/print/SetPieceDiagramToolbar.jsx', import.meta.url), 'utf8');
const canvas = fs.readFileSync(new URL('../components/print/SetPieceDiagramCanvas.jsx', import.meta.url), 'utf8');
const library = fs.readFileSync(new URL('../components/library/LibrarySection.jsx', import.meta.url), 'utf8');
const matchPrint = fs.readFileSync(new URL('../components/print/MatchPrintTab.jsx', import.meta.url), 'utf8');
['Abrir', 'Duplicar', 'Archivar', 'Eliminar', 'Vista previa', 'Imprimir / Exportar PDF'].forEach((action) => assert.ok(component.includes(`>${action}<`) || component.includes(`'${action}'`), `acción ${action} disponible`));
assert.ok(component.includes('players={[]}') && component.includes('roleOnly'), 'el Laboratorio usa participantes por roles, no jugadores reales');
assert.ok(component.includes('window.confirm'), 'el borrado exige confirmación');
assert.ok(component.includes('.filter(isSetPieceLibraryItem)'), 'ABP usa el clasificador central sobre la fuente compartida');
assert.ok(library.includes('partitionTrainingLibraryItems') && library.includes('TRAINING_LIBRARY_SECTIONS.EXERCISES'), 'Ejercicios usa la partición complementaria del mismo clasificador');
assert.equal(component.includes(".eq('categoria'"), false, 'ABP no depende de una única etiqueta de categoría');
assert.equal(component.includes("from('match_"), false, 'el Laboratorio no escribe en datos de partidos');
assert.equal(matchPrint.includes(SET_PIECE_LAB_CATEGORY), false, 'las plantillas maestras de esta fase no aparecen en el consumidor de partido');
assert.match(library, /export default function LibrarySection\(\{ clubId \}\)\s*\{\s*return <SetPieceLaboratory clubId=\{clubId\}/);
const tasks = fs.readFileSync(new URL('../components/training/TrainingTasksSection.jsx', import.meta.url), 'utf8');
assert.match(tasks, /Ejercicios anteriores[\s\S]*<ExerciseLibrarySection/);
assert.match(tasks, /Gestionar objetivos[\s\S]*<TrainingObjectivesCatalog/);
assert.ok(component.includes('closeButtonRef.current?.focus()'), 'la vista previa recibe foco al abrirse');
assert.ok(component.includes('aria-modal="true"') && component.includes('aria-label="Jugadas del Laboratorio ABP"'), 'diálogo y galería exponen nombres accesibles');
assert.ok(component.includes('min-h-11'), 'las acciones principales mantienen un objetivo táctil mínimo de 44 px');
assert.ok(component.includes('md:grid-cols-2'), 'la galería adapta sus columnas sin ancho global fijo');
assert.ok(component.includes('galleryScrollRef') && component.includes('window.scrollTo'), 'volver del editor conserva la posición de la galería');
assert.ok(editor.includes('w-full min-w-0 max-w-full space-y-3 overflow-x-hidden'), '375/430/768/1024 no generan scroll horizontal global');
assert.ok(editor.includes('overflow-auto rounded-[28px]') && editor.includes("minWidth: '100%'"), 'el campo conserva scroll interno al aplicar zoom');
assert.ok(editor.includes("xl:grid-cols-[minmax(0,6.6fr)_minmax(320px,3.4fr)]"), 'a 1366/1920 el panel ABP se coloca junto al campo y en anchos menores queda debajo');
assert.ok(component.includes('renderMode="abp"') && component.includes('renderMode="thumbnail"'), 'ABP aplica escala específica en editor y miniatura');
assert.ok(component.includes('createSetPieceThumbnailLayers(meta.displayLayers)'), 'la miniatura conserva estructura y simplifica etiquetas secundarias');
assert.ok(component.includes('AbpLaboratoryPrintSheet') && component.includes('Incluir vídeos de referencia'), 'ABP imprime fichas individuales con referencias opcionales');
assert.ok(component.includes('Tipo de golpeo') && component.includes('SET_PIECE_DELIVERY_TYPES') && component.includes('deliveryType'), 'Laboratorio permite Sin definir, Abierto y Cerrado desde tactical_meta');
assert.ok(component.includes('getSetPieceDeliveryTypeLabel(meta.deliveryType)'), 'la tarjeta y preview muestran el golpeo solo cuando está definido');
assert.ok(component.includes('const defensive = getSetPiecePhase(draft) === SET_PIECE_PHASES.DEFENSIVE') && component.includes('Tipo de defensa'), 'la ficha de Biblioteca reutiliza la fase normalizada');
assert.ok(component.includes("label: 'Todas'") && component.includes("label: 'Ofensivas'") && component.includes("label: 'Defensivas'") && component.includes('phaseCounts'), 'la cabecera ofrece el filtro rápido con contadores reales');
assert.ok(component.includes('SET_PIECE_LAB_BASE_TYPES.map') && component.includes('toggleTypeFilter'), 'Filtros permite combinar los tipos reales mediante selección múltiple');
assert.ok(component.includes('getSetPieceClassificationLabel(item)'), 'las tarjetas muestran fase y tipo con el adaptador central');
assert.ok(matchPrint.includes('.filter(isSetPieceLibraryItem).filter') && matchPrint.includes('getSetPiecePhase(item)'), 'el selector de partido reutiliza el mismo clasificador sin depender de categorías antiguas');
assert.ok(component.includes('validateSetPieceLaboratoryMeta(meta, draft.tipo)'), 'la validación depende del tipo real de ABP');
assert.ok(component.includes('getSetPieceDefensiveStructure(item.elements)') && component.includes('defensiveStructure'), 'tarjeta y preview pueden mostrar la estructura derivada sin persistir una copia');
assert.ok(editor.includes("{defensive && !roleOnly ?") && editor.includes("{!defensive ? <TacticalField label=\"Tipo de saque\""), 'los campos ofensivos se ocultan en defensivas y no se duplican dentro del Laboratorio');
['Duración', 'Jugadores', 'Dimensiones', 'Material', 'Variantes futuras / progresiones'].forEach((field) => {
  assert.equal(component.includes(field), false, `ABP no muestra el campo genérico ${field}`);
  assert.ok(library.includes(field), `Ejercicios conserva el campo ${field}`);
});

assert.ok(component.includes('aria-haspopup="menu"') && component.includes('role="menu"') && component.includes('menuItemId'), 'las acciones secundarias viven en un menú accesible de tres puntos');
assert.ok(component.includes('Escape') && component.includes("window.addEventListener('pointerdown', closeMenu)"), 'el menú de tarjeta se cierra con Escape o clic exterior');
assert.ok(component.includes('Guardar y volver') && component.includes('Vista previa') && component.includes('Cancelar'), 'las tres acciones del editor siguen visibles');
assert.ok(component.includes('aria-pressed={meta.libraryFavorite}') && component.includes('statusLabel(meta.libraryStatus)'), 'favorita y estado se expresan también mediante texto/estado accesible');

const objectsIndex = toolbar.indexOf("label: 'OBJETOS'");
const tracingIndex = toolbar.indexOf("label: 'TRAZADO'");
const annotationsIndex = toolbar.indexOf("label: 'ANOTACIONES'");
const blockIndex = toolbar.indexOf("['block', 'Bloqueo']");
const curvedIndex = toolbar.indexOf("['curved_arrow', 'Flecha curva']");
const curvedDashedIndex = toolbar.indexOf("['curved_dashed_arrow', 'Curva discont.']");
const doubleIndex = toolbar.indexOf("['double_arrow', 'Flecha doble']");
assert.ok(objectsIndex >= 0 && tracingIndex > objectsIndex && annotationsIndex > tracingIndex, 'la toolbar respeta la jerarquía Objetos, Trazado y Anotaciones');
assert.ok(blockIndex > tracingIndex && blockIndex < annotationsIndex, 'Bloqueo permanece dentro de Trazado');
assert.ok(curvedIndex < curvedDashedIndex && curvedDashedIndex < doubleIndex, 'Curva discontinua ocupa el orden solicitado dentro de Trazado');
assert.ok(toolbar.includes('aria-label={`Añadir ${label.toLowerCase()}`}') && toolbar.includes('title={`Añadir ${label.toLowerCase()}`}') && toolbar.includes('min-h-11'), 'herramientas con nombre accesible, tooltip y objetivo táctil');
assert.ok(toolbar.includes('w-full min-w-0 max-w-full overflow-hidden') && toolbar.includes('flex flex-wrap gap-1.5'), 'la herramienta nueva queda accesible por wrap en 375–1920 px sin scroll global');

['dorsals', 'abbreviations', 'roles', 'chronology', 'zones', 'texts'].forEach((layer) => assert.ok(editor.includes(`key: '${layer}'`), `capa ${layer} disponible`));
assert.ok(editor.includes('Solo estructura') && editor.includes('Restaurar capas'), 'Solo estructura persiste la decisión y permite restaurar la selección anterior');
assert.ok(editor.includes('displayLayersBeforeStructure') && editor.includes('toggleDisplayLayer'), 'las capas se guardan en tactical_meta y no en localStorage');
assert.equal(editor.includes('setVisibleLayers'), false, 'el editor usa la configuración persistida como única fuente de verdad');
assert.ok(editor.includes('Identidad en dossier') && editor.includes('updateIdentityMode'), 'se mantienen los modos Dorsal, Abreviatura y Dorsal + abreviatura sincronizados con las capas');
assert.ok(editor.includes('label="Señal de la jugada"') && editor.includes('placeholder="Ej. Mano arriba"'), 'Laboratorio y Dossier comparten el campo manual SEÑAL dentro de Ficha');
assert.ok(component.includes('meta.signal') && component.includes('>Señal<'), 'la vista previa del Laboratorio presenta SEÑAL sin reutilizar Objetivo');
assert.ok(editor.includes('EditorAccordion') && editor.includes('aria-expanded={open}') && editor.includes('openSections'), 'el panel usa acordeones accesibles y recuerda su estado durante la edición');
assert.ok(editor.includes("setPanel(['player', 'opponent'].includes(element?.type) ? 'player' : 'tactic')"), 'la selección de un participante abre Rol y el resto conserva Ficha');
assert.ok(editor.includes("disabled={disabled}") && editor.includes("id === 'player' && !isSelectedPlayer"), 'Rol no se muestra sin participante seleccionado');
assert.ok(editor.includes('Empieza añadiendo participantes, balón o trazados.'), 'el campo vacío ofrece una ayuda discreta');
assert.ok(editor.includes('lg:flex-row') && editor.includes('aria-current={selectedId === step.id'), 'la cronología es horizontal en escritorio, vertical en móvil y mantiene el vínculo seleccionable');
assert.ok(canvas.includes('stroke="#3DD9FF"') && canvas.includes('selected && !readOnly'), 'la selección tiene halo de alto contraste sin alterar las coordenadas tácticas');
assert.ok(canvas.includes('usesAbpLayerOrder ? sortSetPieceElementsForRender(visibleElements) : visibleElements'), 'el orden de capas nuevo queda limitado al render ABP/miniatura/impresión');
assert.ok(canvas.includes('playerRadius: 1.75') && canvas.includes('playerRadius: 1.45') && canvas.includes('playerRadius: 1.65'), 'editor ABP, miniatura e impresión usan marcadores menores que el editor genérico');
assert.ok(canvas.includes('const usesOptimizedLabels = printOptimized || optimizeLabels') && canvas.includes('usesOptimizedLabels && showAbbreviation && element.printLabelLeader'), 'ABP y PDF aplican offsets visuales solo a identidades de participantes sin moverlos');
assert.ok(canvas.includes('const labelX = Number(element.x || 0);') && canvas.includes('const labelY = Number(element.y || 0);'), 'las anotaciones de texto mantienen la posición normalizada del editor');
assert.ok(editor.includes("renderMode === 'abp' && crowdedParticipants.length") && editor.includes('Elementos muy próximos'), 'el editor ABP avisa de proximidad sin recolocar participantes');

console.log('setPieceLaboratory tests passed');
