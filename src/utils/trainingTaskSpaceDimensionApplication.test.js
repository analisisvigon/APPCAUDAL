import assert from 'node:assert/strict';
import { createDiagramHistory, moveDiagramHistory, pushDiagramHistory } from './diagramEditorState.js';
import {
  getTrainingTaskSpaceMembership,
} from './trainingTaskBoardElements.js';
import {
  createTrainingTaskEditorSceneV1,
  readTrainingTaskEditorPayload,
  serializeTrainingTaskEditorScene,
} from './trainingTaskEditorPayload.js';
import {
  getTrainingTaskSpaceResizeSnapshotKey,
  prepareTrainingTaskSpaceDimensionApplication,
} from './trainingTaskSpaceDimensionApplication.js';

const player = (id, x, y, role = 'player') => ({
  id,
  type: 'participant',
  role,
  teamKey: id.startsWith('home') ? 'home' : 'away',
  x,
  y,
});
const scale = { x: 1, y: 1 };

const manualSpace = {
  id: 'manual',
  type: 'zone',
  x: 10,
  y: 10,
  width: 40,
  height: 20,
  colorKey: 'red',
  opacity: 0.3,
  borderStyle: 'dashed',
};
const manualPlan = prepareTrainingTaskSpaceDimensionApplication({
  space: manualSpace,
  targetDimensionsM: { widthM: 60, heightM: 30 },
  bounds: { width: 100, height: 72 },
  coordinateScale: scale,
  elements: [manualSpace],
});
assert.equal(manualPlan.valid, true);
assert.deepEqual(
  { x: manualPlan.space.x + manualPlan.space.width / 2, y: manualPlan.space.y + manualPlan.space.height / 2 },
  { x: 30, y: 20 },
  'el redimensionamiento manual conserva el centro cuando cabe',
);
assert.equal(manualPlan.space.colorKey, 'red');
assert.equal(manualPlan.space.opacity, 0.3);
assert.equal(manualPlan.space.borderStyle, 'dashed');
assert.equal(manualPlan.repositioned, false);

const players = [
  player('home-inside', 15, 15),
  player('away-inside', 65, 45),
  player('home-center', 40, 30),
  player('away-goalkeeper', 42, 31, 'goalkeeper'),
  player('home-outside', 90, 60),
];
const reductionPlan = prepareTrainingTaskSpaceDimensionApplication({
  space: { ...manualSpace, x: 10, y: 10, width: 60, height: 40 },
  targetDimensionsM: { widthM: 30, heightM: 20 },
  bounds: { width: 100, height: 72 },
  coordinateScale: scale,
  elements: [...players],
});
assert.equal(reductionPlan.valid, true);
assert.equal(reductionPlan.playersOutside.length, 2, 'identifica jugadores que salen tras reducir');
assert.equal(reductionPlan.resultingParticipantCount, 2, 'cuenta a quienes quedan dentro, incluido el portero');
assert.equal(reductionPlan.resultingFieldPlayerCount, 1, 'separa porteros de jugadores de campo');
assert.deepEqual(players.map(({ x, y }) => [x, y]), [[15, 15], [65, 45], [40, 30], [42, 31], [90, 60]], 'el plan no mueve fichas');

const edgePlan = prepareTrainingTaskSpaceDimensionApplication({
  space: { ...manualSpace, x: 0, y: 0 },
  targetDimensionsM: { widthM: 50, heightM: 30 },
  bounds: { width: 100, height: 72 },
  coordinateScale: scale,
  elements: [],
});
assert.equal(edgePlan.valid, true);
assert.equal(edgePlan.repositioned, true, 'recoloca solo cuando el centro actual no permite la propuesta');
assert.deepEqual(
  { x: edgePlan.space.x + edgePlan.space.width / 2, y: edgePlan.space.y + edgePlan.space.height / 2 },
  { x: 50, y: 36 },
);

const preset = {
  id: 'preset',
  type: 'preset_space',
  presetKey: 'outer_lanes',
  x: 20,
  y: 20,
  width: 40,
  height: 20,
  rotation: 45,
  divisionsX: [0.3, 0.7],
  divisionsY: [],
  colorKey: 'blue',
  opacity: 0.2,
};
const presetPlan = prepareTrainingTaskSpaceDimensionApplication({
  space: preset,
  targetDimensionsM: { widthM: 50, heightM: 25 },
  bounds: { width: 100, height: 72 },
  coordinateScale: scale,
  elements: [],
});
assert.equal(presetPlan.valid, true);
assert.equal(presetPlan.space.rotation, 45, 'conserva el giro');
assert.deepEqual(presetPlan.space.divisionsX, preset.divisionsX, 'conserva las divisiones interiores relativas');
assert.deepEqual(presetPlan.space.divisionsY, preset.divisionsY);
assert.equal(presetPlan.space.colorKey, preset.colorKey);
assert.equal(presetPlan.repositioned, false, 'el campo girado conserva el centro cuando su contorno cabe');
assert.equal(getTrainingTaskSpaceMembership(presetPlan.space, { x: 45, y: 30 }).inside, true);

const halfPitchPlan = prepareTrainingTaskSpaceDimensionApplication({
  space: { ...manualSpace, x: 15, y: 8, width: 30, height: 20 },
  targetDimensionsM: { widthM: 40, heightM: 24 },
  bounds: { width: 100, height: 36 },
  coordinateScale: scale,
  elements: [],
});
assert.equal(halfPitchPlan.valid, true, 'valida con los límites de medio campo');
assert.equal(prepareTrainingTaskSpaceDimensionApplication({
  space: manualSpace,
  targetDimensionsM: { widthM: 101, heightM: 20 },
  bounds: { width: 100, height: 72 },
  coordinateScale: scale,
  elements: [],
}).valid, false, 'rechaza dimensiones que no caben ni centradas');

const scaledPlan = prepareTrainingTaskSpaceDimensionApplication({
  space: manualSpace,
  targetDimensionsM: { widthM: 25, heightM: 12 },
  bounds: { width: 100, height: 72 },
  coordinateScale: { x: 0.5, y: 0.5 },
  elements: [],
});
assert.equal(scaledPlan.space.width, 50);
assert.equal(scaledPlan.space.height, 24);
assert.equal(prepareTrainingTaskSpaceDimensionApplication({
  space: manualSpace,
  targetDimensionsM: { widthM: 20, heightM: 10 },
  bounds: { width: 100, height: 72 },
  coordinateScale: null,
  elements: [],
}).valid, false, 'rechaza una escala métrica ausente');

const historyBefore = createDiagramHistory([manualSpace, ...players]);
const historyAfter = pushDiagramHistory(historyBefore, [manualPlan.space, ...players]);
assert.deepEqual(moveDiagramHistory(historyAfter, 'undo').elements, [manualSpace, ...players]);
assert.deepEqual(moveDiagramHistory(moveDiagramHistory(historyAfter, 'undo').history, 'redo').elements, [manualPlan.space, ...players]);

const scene = createTrainingTaskEditorSceneV1({ pitchType: 'half', elements: [manualPlan.space, ...players] });
const recovered = readTrainingTaskEditorPayload(serializeTrainingTaskEditorScene(scene));
assert.equal(recovered.kind, 'v1');
assert.deepEqual(recovered.scene.board.elements, [manualPlan.space, ...players], 'el cambio se conserva en el payload V1 existente');

const snapshot = (space, allPlayers, revision = 0) => getTrainingTaskSpaceResizeSnapshotKey({
  selectedSpaceId: 'manual',
  space,
  elements: [space, ...allPlayers],
  profile: { areaPerFieldPlayer: 150 },
  goalKey: 'high-speed-running',
  bounds: { width: 100, height: 72 },
  coordinateScale: scale,
  pitchType: 'full',
  revision,
});
const originalSnapshot = snapshot(manualSpace, players);
assert.notEqual(snapshot({ ...manualSpace, width: 41 }, players), originalSnapshot, 'invalida la vista previa si cambian las dimensiones');
assert.notEqual(snapshot(manualSpace, [...players, player('home-added', 30, 20)]), originalSnapshot, 'invalida si cambian los jugadores');
assert.notEqual(snapshot(manualSpace, players, 1), originalSnapshot, 'invalida tras cualquier cambio de escena');
