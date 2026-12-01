import assert from 'node:assert/strict';
import {
  calculateTrainingTaskConditionalProfile,
  getTrainingTaskConditionalProfilePanelLayout,
  getTrainingTaskConditionalProfilePanelPlacement,
  TRAINING_TASK_CONDITIONAL_REFERENCES,
  TRAINING_TASK_CONDITIONAL_SOURCES,
} from './trainingTaskConditionalProfile.js';
import { calculateTrainingTaskInteractionSummary } from './trainingTaskBoardElements.js';

const space = { id: 'space', type: 'zone', x: 0, y: 0, width: 30, height: 20 };
const player = (id, x, y, teamKey, role = 'player') => ({
  id, type: 'participant', x, y, teamKey, role,
});
const summarize = (players, selectedSpace = space) => calculateTrainingTaskInteractionSummary(
  selectedSpace,
  players,
  { x: 1, y: 1 },
);
const profile = (players, {
  taskType = 'possession_games',
  stageKeys = ['senior'],
  exerciseRules = 'Juego libre sin restricciones adicionales.',
  selectedSpace = space,
} = {}) => (
  calculateTrainingTaskConditionalProfile({
    taskType,
    stageKeys,
    exerciseRules,
    space: selectedSpace,
    elements: players,
    interactionSummary: summarize(players, selectedSpace),
  })
);

const possessionPlayers = [
  player('a1', 4, 4, 'team-1'),
  player('a2', 8, 4, 'team-1'),
  player('a3', 12, 4, 'team-1'),
  player('b1', 4, 12, 'team-2'),
  player('b2', 8, 12, 'team-2'),
  player('b3', 12, 12, 'team-2'),
];
const possession = profile(possessionPlayers);
assert.equal(possession.spaceAreaM2, 600);
assert.equal(possession.playerCount, 6);
assert.equal(possession.fieldPlayerCount, 6);
assert.equal(possession.areaPerFieldPlayer, 100);
assert.equal(possession.geometricEiiM2, 100);
assert.equal(possession.format, 'possession-without-goalkeepers');
assert.equal(possession.referencesApplicable, true);
assert.deepEqual(
  possession.spatialComparisons.map(({ reference }) => reference),
  [115, 200, 325, 365],
  'las comparaciones de superficie usan el denominador de jugadores de campo',
);
const twelvePlayerPossession = profile([
  ...Array.from({ length: 6 }, (_, index) => player(`home-${index}`, 2 + index * 3, 5, 'team-1')),
  ...Array.from({ length: 6 }, (_, index) => player(`away-${index}`, 2 + index * 3, 15, 'team-2')),
]);
assert.equal(twelvePlayerPossession.spaceAreaM2, 600);
assert.equal(twelvePlayerPossession.playerCount, 12);
assert.equal(twelvePlayerPossession.geometricEiiM2, 50);
assert.equal(twelvePlayerPossession.areaPerFieldPlayer, 50);

const gameWithKeepers = profile([
  player('a1', 4, 4, 'team-1'),
  player('a2', 8, 4, 'team-1'),
  player('a3', 12, 4, 'team-1'),
  player('a4', 16, 4, 'team-1'),
  player('b1', 4, 12, 'team-2'),
  player('b2', 8, 12, 'team-2'),
  player('b3', 12, 12, 'team-2'),
  player('b4', 16, 12, 'team-2'),
  player('gk1', 2, 10, 'team-1', 'goalkeeper'),
  player('gk2', 28, 10, 'team-2', 'goalkeeper'),
], { taskType: 'small_sided_games' });
assert.equal(gameWithKeepers.playerCount, 10);
assert.equal(gameWithKeepers.fieldPlayerCount, 8);
assert.equal(gameWithKeepers.goalkeeperCount, 2);
assert.equal(gameWithKeepers.areaPerFieldPlayer, 75);
assert.equal(gameWithKeepers.geometricEiiM2, 60, 'el EII geométrico conserva a los porteros en su denominador');
assert.equal(gameWithKeepers.format, 'reduced-game-with-goalkeepers');
assert.equal(gameWithKeepers.spatialComparisons[0].reference, 187);

const reducedGameWithoutKeepers = profile(possessionPlayers, { taskType: 'small_sided_games' });
assert.equal(reducedGameWithoutKeepers.format, 'reduced-game-without-goalkeepers');
assert.deepEqual(
  reducedGameWithoutKeepers.spatialComparisons.map(({ key }) => key),
  ['hsr', 'vhsr', 'sprint'],
  'los juegos reducidos sin porteros no reciben la referencia de distancia total de Riboli',
);

const unknownAge = profile(possessionPlayers, { stageKeys: [] });
assert.equal(unknownAge.referencesApplicable, false, 'no aplica referencias de estudios adultos si la categoría es desconocida');
assert.equal(unknownAge.mode, 'spatial-orientation');
assert.equal(unknownAge.spatialComparisons.length, 5, 'el modo espacial mantiene comparaciones sin atribuirles demanda física');
assert.match(unknownAge.limitation, /adultos/);

const unknownType = profile(possessionPlayers, { taskType: '' });
assert.equal(unknownType.referencesApplicable, false, 'no infiere el formato a partir de los jugadores');
assert.equal(unknownType.mode, 'spatial-orientation');
assert.deepEqual(
  unknownType.spatialComparisons.map(({ reference }) => reference),
  [115, 187, 200, 325, 365],
  'el formato desconocido compara el EII geométrico con cada referencia publicada',
);
assert.match(unknownType.limitation, /no se aplican referencias/);

const unknownRules = profile(possessionPlayers, { exerciseRules: '' });
assert.equal(unknownRules.referencesApplicable, false, 'sin reglas confirmadas no se extiende la evidencia');
assert.equal(unknownRules.mode, 'spatial-orientation');
assert.match(unknownRules.limitation, /reglas no están descritas/);

const modifiedRules = profile(possessionPlayers, { exerciseRules: 'Se añade un comodín ofensivo y una regla de dos toques.' });
assert.equal(modifiedRules.referencesApplicable, false, 'las reglas con comodines o restricciones no se clasifican como compatibles');

const jokerPlayers = [
  ...possessionPlayers,
  player('joker', 15, 10, '', 'neutral'),
  player('coach', 15, 18, 'team-1', 'coach'),
  { id: 'ball', type: 'ball', x: 15, y: 10 },
  { id: 'cone', type: 'cone', x: 15, y: 10 },
];
const withJoker = profile(jokerPlayers);
assert.equal(withJoker.playerCount, 7, 'el comodín se incluye y el entrenador se excluye');
assert.equal(withJoker.fieldPlayerCount, 7);
assert.equal(withJoker.neutralCount, 1);
assert.equal(withJoker.referencesApplicable, false, 'la referencia no se extiende a formatos con comodines');
assert.equal(withJoker.spatialComparisons.length, 5, 'los comodines conservan la comparación espacial sin aplicar evidencia');

const noPlayers = profile([]);
assert.equal(noPlayers.playerCount, 0);
assert.equal(noPlayers.areaPerFieldPlayer, null);
assert.equal(noPlayers.geometricEiiM2, null);
assert.equal(noPlayers.spatialComparisons.length, 5);
assert.equal(noPlayers.maximumSpeed, 'No estimable');

const rotatedSpace = {
  id: 'rotated',
  type: 'zone',
  x: 50,
  y: 36,
  width: 20,
  height: 10,
  rotation: 45,
  polygon: [
    { x: 53.5355339059, y: 25.3933982822 },
    { x: 67.6776695297, y: 39.5355339059 },
    { x: 60.6066017178, y: 46.6066017178 },
    { x: 46.4644660941, y: 32.4644660941 },
  ],
  area: 200,
};
const rotatedPlayers = [
  player('center', 57.0710678119, 36, 'team-1'),
  player('aabb-only', 50, 26, 'team-2'),
];
const rotated = profile(rotatedPlayers, { taskType: 'unknown', selectedSpace: rotatedSpace });
assert.equal(rotated.playerCount, 1, 'el perfil utiliza la geometría rotada y no el rectángulo delimitador');

const movedPlayer = { ...possessionPlayers[0], x: 35 };
const movedSummary = summarize([movedPlayer, ...possessionPlayers.slice(1)]);
const movedProfile = calculateTrainingTaskConditionalProfile({
  taskType: 'possession_games',
  stageKeys: ['senior'],
  exerciseRules: 'Juego libre sin restricciones adicionales.',
  space,
  elements: [movedPlayer, ...possessionPlayers.slice(1)],
  interactionSummary: movedSummary,
});
assert.equal(movedProfile.playerCount, 5, 'el perfil se recalcula al mover una ficha fuera del espacio');

const compatibleLayout = getTrainingTaskConditionalProfilePanelLayout(possession, { width: 105, height: 60 }, 'es-ES');
assert.equal(compatibleLayout.title.text, 'PERFIL CONDICIONAL');
assert.match(compatibleLayout.status.text, /Comparación espacial orientativa/);
assert.match(compatibleLayout.status.text, /no carga física/);
assert.match(compatibleLayout.eii.text, /100 m²\/jug\./);
assert.equal(compatibleLayout.comparisons.length, 4);
assert.equal(compatibleLayout.comparisons[0].barLabel, '87% de superficie ref.');
assert.ok(compatibleLayout.width <= 44 && compatibleLayout.height < 32, 'el panel compatible mantiene dimensiones compactas');
assert.ok(compatibleLayout.comparisons.every((row, index, rows) => (
  index === 0 || row.y + 1e-8 >= rows[index - 1].y + rows[index - 1].rowHeight
)), 'las filas de referencias tienen espacios verticales no solapados');

const orientationLayout = getTrainingTaskConditionalProfilePanelLayout(unknownType, { width: 105, height: 60 }, 'es-ES');
assert.match(orientationLayout.status.text, /Comparación espacial orientativa/);
assert.match(orientationLayout.comparisons[0].text, /100 \/ 115/);
assert.equal(orientationLayout.comparisons.length, 5);
assert.ok(orientationLayout.height < 32, 'el modo espacial mantiene un panel compacto');
assert.ok(orientationLayout.comparisons[0].y > orientationLayout.eii.y);
assert.ok(orientationLayout.comparisons.every(({ barLabel }) => /superficie ref/.test(barLabel)));
const noPlayerLayout = getTrainingTaskConditionalProfilePanelLayout(noPlayers, { width: 105, height: 60 }, 'es-ES');
assert.equal(noPlayerLayout.eii.text, 'EII actual · —');
assert.ok(noPlayerLayout.comparisons.every(({ progress }) => progress === 0), 'sin EII disponible, las barras no inventan una posición');
assert.ok(noPlayerLayout.comparisons.every(({ barLabel }) => barLabel === '—'));
assert.equal(noPlayerLayout.recommendations.length, 0);

const intermediateProfile = profile(possessionPlayers, {
  taskType: 'unknown',
  selectedSpace: { ...space, width: 100, height: 15 },
});
const intermediateLayout = getTrainingTaskConditionalProfilePanelLayout(intermediateProfile, { width: 105, height: 60 });
assert.equal(intermediateProfile.geometricEiiM2, 250);
assert.equal(intermediateLayout.comparisons.find(({ key }) => key === 'hsr').barLabel, 'Por encima de la referencia');
assert.equal(intermediateLayout.comparisons.find(({ key }) => key === 'vhsr').barLabel, '77% de superficie ref.');
assert.ok(intermediateLayout.recommendations.some(({ text }) => /más espacio o menos jugadores/i.test(text)));

const highSpaceProfile = profile(possessionPlayers, {
  taskType: 'unknown',
  selectedSpace: { ...space, width: 105, height: 24 },
});
const highSpaceLayout = getTrainingTaskConditionalProfilePanelLayout(highSpaceProfile, { width: 105, height: 60 });
assert.equal(highSpaceProfile.geometricEiiM2, 420);
assert.ok(highSpaceLayout.comparisons.filter(({ key }) => ['hsr', 'vhsr', 'sprint'].includes(key))
  .every(({ barLabel }) => barLabel === 'Por encima de la referencia'));
assert.equal(highSpaceLayout.recommendations.length, 1);
assert.match(highSpaceLayout.recommendations[0].text, /no garantiza exposición real/);
assert.doesNotMatch(highSpaceLayout.recommendations[0].text, /ampliar zona|más espacio/);

const sprintThresholdProfile = profile(possessionPlayers, {
  taskType: 'unknown',
  selectedSpace: { ...space, width: 73, height: 30 },
});
const sprintThresholdLayout = getTrainingTaskConditionalProfilePanelLayout(sprintThresholdProfile, { width: 105, height: 60 });
assert.equal(sprintThresholdProfile.geometricEiiM2, 365);
assert.equal(sprintThresholdLayout.comparisons.find(({ key }) => key === 'sprint').barLabel, '100% de superficie ref.');

const panelSpace = { ...space, x: 20, y: 15 };
const panelBounds = { width: 105, height: 72 };
const panelBlocker = { left: 24, top: 41.5, right: 60, bottom: 72 };
const panelPlacement = getTrainingTaskConditionalProfilePanelPlacement(
  panelSpace,
  panelBounds,
  compatibleLayout,
  [panelBlocker],
);
assert.ok(panelPlacement?.clear, 'el panel encuentra una ubicación externa libre entre las alternativas');
assert.equal(panelPlacement.placement, 'right', 'si debajo está ocupado, el panel se recoloca fuera del espacio');
assert.ok(panelPlacement.x >= panelSpace.x + panelSpace.width);
assert.ok(panelPlacement.x + panelPlacement.width <= panelBounds.width);
assert.ok(panelPlacement.y + panelPlacement.height <= panelBounds.height);
const orientationPlacement = getTrainingTaskConditionalProfilePanelPlacement(
  panelSpace,
  panelBounds,
  orientationLayout,
  [panelBlocker],
);
assert.ok(orientationPlacement?.clear, 'el panel orientativo también se recoloca en un espacio libre');
assert.ok(orientationPlacement.x >= panelSpace.x + panelSpace.width);
assert.ok(orientationPlacement.x + orientationPlacement.width <= panelBounds.width);
assert.ok(orientationPlacement.y + orientationPlacement.height <= panelBounds.height);

const smallSpace = { ...space, x: 20, y: 20, width: 20, height: 10 };
const mediumSpace = { ...space, x: 20, y: 15, width: 35, height: 30 };
const fullPitchSpace = { ...space, x: 0, y: 0, width: 105, height: 60 };
for (const [label, selectedSpace, expectedClear] of [
  ['small', smallSpace, true],
  ['medium', mediumSpace, true],
  ['very large', { ...space, x: 1, y: 1, width: 103, height: 58 }, false],
  ['full pitch', fullPitchSpace, false],
]) {
  const placement = getTrainingTaskConditionalProfilePanelPlacement(
    selectedSpace,
    { width: 105, height: 60 },
    orientationLayout,
  );
  assert.equal(placement?.clear, expectedClear, `${label} space placement chooses external or reserved area correctly`);
  if (placement?.clear) {
    const box = {
      left: placement.x,
      top: placement.y,
      right: placement.x + placement.width,
      bottom: placement.y + placement.height,
    };
    const selected = {
      left: selectedSpace.x,
      top: selectedSpace.y,
      right: selectedSpace.x + selectedSpace.width,
      bottom: selectedSpace.y + selectedSpace.height,
    };
    assert.ok(
      box.right <= selected.left || box.left >= selected.right ||
      box.bottom <= selected.top || box.top >= selected.bottom,
      `${label} space profile remains outside the selected space`,
    );
    assert.ok(box.left >= 0 && box.top >= 0 && box.right <= 105 && box.bottom <= 60);
  }
}
const undersizedCanvasPlacement = getTrainingTaskConditionalProfilePanelPlacement(
  smallSpace,
  { width: 30, height: 20 },
  orientationLayout,
);
assert.equal(undersizedCanvasPlacement?.clear, false, 'a clipped panel is delegated to the reserved interface area');

assert.deepEqual(
  TRAINING_TASK_CONDITIONAL_REFERENCES.speedExposureM2PerFieldPlayer.map(({ threshold }) => threshold),
  [200, 325, 365],
);
assert.equal(TRAINING_TASK_CONDITIONAL_SOURCES.length, 3);
console.log('training task conditional profile tests passed');
