import assert from 'node:assert/strict';
import {
  assertSafeTrainingTaskEditorPayload,
  createTrainingTaskEditorSceneV1,
  getTrainingTaskEditorPayloadSize,
  measureTrainingTaskEditorPayloadBytes,
  readTrainingTaskEditorPayload,
  serializeTrainingTaskEditorScene,
  TRAINING_TASK_EDITOR_PAYLOAD_LIMIT_BYTES,
} from './trainingTaskEditorPayload.js';
import { createTrainingTaskBoardElement } from './trainingTaskBoardElements.js';
import { createTrainingTaskMetricCalibration } from './trainingTaskSpatial.js';

assert.equal(readTrainingTaskEditorPayload({}).kind, 'empty', 'el objeto historico vacio significa sin pizarra');
assert.equal(readTrainingTaskEditorPayload(null).kind, 'empty', 'null permitido por frontend significa sin pizarra');

const v1 = createTrainingTaskEditorSceneV1({
  pitchType: 'full',
  elements: [
    { id: 'player-1', type: 'player', x: -4, y: 80, color: '#2563eb' },
    { id: 'arrow-1', type: 'curved_arrow', x1: 20, y1: 30, x2: 120, y2: 40, controlX: 50, controlY: 12 },
  ],
});
assert.equal(v1.schemaVersion, 1);
assert.equal(v1.board.elements.every((element) => Boolean(element.id)), true, 'todos los elementos tienen ids estables');
assert.deepEqual(
  { x: v1.board.elements[0].x, y: v1.board.elements[0].y, x2: v1.board.elements[1].x2 },
  { x: 0, y: 72, x2: 100 },
  'las coordenadas relativas se limitan al viewBox 100 x 72',
);
assert.deepEqual(serializeTrainingTaskEditorScene(v1), v1, 'una escena V1 completa hace round-trip');

const metricV1 = createTrainingTaskEditorSceneV1({
  pitchType: 'full',
  metricCalibration: createTrainingTaskMetricCalibration('full'),
  elements: [{ id: 'cone-metric', type: 'cone', x: 120, y: -5 }],
  measurements: [{ id: 'metric-line', from: { kind: 'point', x: -3, y: 10 }, to: { kind: 'element', elementId: 'cone-metric' } }],
});
assert.deepEqual(
  { x: metricV1.board.elements[0].x, y: metricV1.board.elements[0].y },
  { x: 105, y: 0 },
  'una escena calibrada se limita al campo 105 × 60 m',
);
assert.equal(metricV1.board.measurements[0].from.x, 0, 'los puntos de medida también se limitan al campo');
assert.deepEqual(serializeTrainingTaskEditorScene(metricV1), metricV1, 'calibración y mediciones hacen round-trip');
assert.equal(readTrainingTaskEditorPayload({ ...metricV1, board: { ...metricV1.board, measurements: [...metricV1.board.measurements, metricV1.board.measurements[0]] } }).kind, 'invalid', 'los ids de medición duplicados se rechazan');

const payloadWithExtensions = {
  schemaVersion: 1,
  vendor: { feature: 'future-safe' },
  board: {
    pitchType: 'penalty-area',
    background: { color: 'green' },
    elements: [{ id: 'ball-extended', type: 'ball', x: 20, y: 30, futureData: { value: 7 } }],
  },
};
const extended = readTrainingTaskEditorPayload(payloadWithExtensions);
assert.equal(extended.kind, 'v1');
assert.deepEqual(extended.scene.vendor, payloadWithExtensions.vendor, 'preserva claves desconocidas de raiz');
assert.deepEqual(extended.scene.board.background, payloadWithExtensions.board.background, 'preserva claves desconocidas del tablero');
assert.deepEqual(extended.scene.board.elements[0].futureData, { value: 7 }, 'preserva claves desconocidas de elementos conocidos');

const conditionalMaterial = createTrainingTaskEditorSceneV1({
  pitchType: 'full',
  elements: [{ id: 'conditional-1', type: 'conditional_material', materialKey: 'dumbbell', x: 54, y: 33, width: 10, height: 7, rotation: 90 }],
});
assert.equal(readTrainingTaskEditorPayload(conditionalMaterial).kind, 'v1', 'V1 admite material condicional sin migrar la escena');
assert.deepEqual(serializeTrainingTaskEditorScene(conditionalMaterial), conditionalMaterial, 'el material condicional persiste sin perder sus propiedades');

const presetSpace = {
  ...createTrainingTaskBoardElement('preset-space:outer_lanes', () => 'space-half'),
  x: 10,
  y: 20,
  width: 20,
  height: 15,
  rotation: 90,
  colorKey: 'purple',
  borderStyle: 'dashed',
  divisionsX: [.25, .75],
};
const presetSpacePayload = createTrainingTaskEditorSceneV1({
  pitchType: 'half',
  metricCalibration: createTrainingTaskMetricCalibration('half'),
  elements: [presetSpace],
});
assert.equal(presetSpacePayload.schemaVersion, 1, 'el espacio compuesto no migra el formato V1');
assert.equal(readTrainingTaskEditorPayload(presetSpacePayload).kind, 'v1', 'el espacio girado cabe y valida en medio campo métrico');
assert.deepEqual(serializeTrainingTaskEditorScene(presetSpacePayload), presetSpacePayload, 'geometría, divisiones y estilo hacen round-trip');
assert.equal(presetSpacePayload.board.elements[0].width, 20, 'el ancho métrico se conserva al guardar');
assert.equal(presetSpacePayload.board.elements[0].height, 15, 'el alto métrico se conserva al guardar');
assert.equal(presetSpacePayload.board.elements[0].rotation, 90);

const unknownElementPayload = { schemaVersion: 1, board: { pitchType: 'full', elements: [{ id: 'future-1', type: 'future-equipment', x: 20, y: 30, data: { keep: true } }] } };
const unknownElement = readTrainingTaskEditorPayload(unknownElementPayload);
assert.equal(unknownElement.kind, 'invalid', 'V1 no intenta renderizar tipos futuros con semantica incorrecta');
assert.deepEqual(unknownElement.sourcePayload, unknownElementPayload, 'un tipo futuro invalido para V1 se conserva sin destruir');

const futurePayload = { schemaVersion: 2, scenes: [{ id: 'scene-1' }], vendor: { opaque: true } };
const future = readTrainingTaskEditorPayload(futurePayload);
assert.equal(future.kind, 'unsupported');
assert.equal(future.scene, null, 'una version futura no se reinterpreta como V1');
assert.deepEqual(future.sourcePayload, futurePayload, 'una version futura queda intacta para preservarla');
assert.throws(() => serializeTrainingTaskEditorScene(futurePayload), /Solo se pueden serializar/, 'el escritor V1 rechaza versiones futuras');

assert.equal(readTrainingTaskEditorPayload({ schemaVersion: 1, board: { pitchType: 'full', elements: [{ id: 'same', type: 'ball' }, { id: 'same', type: 'ball' }] } }).kind, 'invalid', 'los ids duplicados se rechazan');
assert.throws(() => assertSafeTrainingTaskEditorPayload({ callback: () => {} }), /valores JSON/);
assert.throws(() => assertSafeTrainingTaskEditorPayload({ image: 'data:image/png;base64,AAAA' }), /base64/);
assert.throws(() => assertSafeTrainingTaskEditorPayload({ selectedId: 'player-1' }), /estado efimero/);
assert.throws(() => assertSafeTrainingTaskEditorPayload({ board: { history: [] } }), /estado efimero/);

const asciiPayload = { schemaVersion: 1, board: { pitchType: 'full', elements: [] }, note: 'abc' };
const unicodePayload = { ...asciiPayload, note: 'a⚽ñ' };
assert.equal(measureTrainingTaskEditorPayloadBytes({ text: 'abc' }), Buffer.byteLength('{"text": "abc"}', 'utf8'), 'la medida reproduce la serializacion jsonb::text del limite SQL');
assert.equal(measureTrainingTaskEditorPayloadBytes({ text: 'a⚽ñ' }), Buffer.byteLength('{"text": "a⚽ñ"}', 'utf8'), 'Unicode se mide en bytes UTF-8, no caracteres UTF-16');
assert.ok(measureTrainingTaskEditorPayloadBytes(unicodePayload) > measureTrainingTaskEditorPayloadBytes(asciiPayload));
assert.equal(measureTrainingTaskEditorPayloadBytes({ value: 1e21 }), Buffer.byteLength('{"value": 1000000000000000000000}', 'utf8'), 'los exponentes se expanden como numeric de jsonb');

const baseSize = measureTrainingTaskEditorPayloadBytes({ text: '' });
const nearLimit = { text: 'x'.repeat(TRAINING_TASK_EDITOR_PAYLOAD_LIMIT_BYTES - baseSize) };
assert.equal(measureTrainingTaskEditorPayloadBytes(nearLimit), TRAINING_TASK_EDITOR_PAYLOAD_LIMIT_BYTES, 'el limite exacto de 256 KiB es valido');
assert.equal(getTrainingTaskEditorPayloadSize(nearLimit).exceedsLimit, false);
assert.equal(getTrainingTaskEditorPayloadSize({ text: `${nearLimit.text}x` }).exceedsLimit, true, 'un byte adicional supera el limite');

console.log('training task editor payload tests passed');
