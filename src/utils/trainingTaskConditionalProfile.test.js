import assert from 'node:assert/strict';
import {
  calculateTrainingTaskConditionalProfile,
  getTrainingTaskConditionalCoachView,
  getTrainingTaskConditionalProfilePanelLayout,
  getTrainingTaskConditionalProfilePanelPlacement,
  TRAINING_TASK_CONDITIONAL_GOALS,
  TRAINING_TASK_CONDITIONAL_REFERENCES,
  TRAINING_TASK_CONDITIONAL_SOURCES,
} from './trainingTaskConditionalProfile.js';
import { calculateTrainingTaskInteractionSummary } from './trainingTaskBoardElements.js';
import {
  calculateTrainingTaskExternalLoadMetrics,
  getTrainingTaskExternalLoadAssessment,
  TRAINING_TASK_EXTERNAL_LOAD_MODEL,
} from './trainingTaskExternalLoad.js';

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
assert.equal(unknownRules.format, possession.format, 'tipo y composición identifican el formato aunque falten reglas');
assert.equal(unknownRules.rulesProvided, false);
assert.equal(unknownRules.mode, 'spatial-orientation');
assert.match(unknownRules.limitation, /reglas no están descritas/);

const modifiedRules = profile(possessionPlayers, { exerciseRules: 'Se añade un comodín ofensivo y una regla de dos toques.' });
assert.equal(modifiedRules.referencesApplicable, false, 'las reglas con comodines o restricciones no se clasifican como compatibles');
assert.equal(modifiedRules.rulesIncompatible, true);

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

const coachGeneral = getTrainingTaskConditionalCoachView({
  profile: possession,
  space,
  bounds: { width: 105, height: 60 },
});
assert.equal(coachGeneral.dimensions, '30 × 20 m');
assert.equal(coachGeneral.playerCount, 6);
assert.equal(coachGeneral.spacePerPlayer, '100 m²/jugador');
assert.ok(coachGeneral.interpretation.includes('mayor densidad'));
assert.ok(coachGeneral.interpretation.includes('Son posibilidades, no resultados'));
assert.equal(coachGeneral.goal, null);
assert.equal(coachGeneral.recommendation, '', 'sin objetivo seleccionado solo aparece la interpretación general');
assert.equal(coachGeneral.proposal, null);
assert.doesNotMatch(
  `${coachGeneral.interpretation} ${coachGeneral.recommendation}`,
  /\b(?:EII|HSR|VHSR)\b/,
  'el modo entrenador evita siglas técnicas',
);
assert.deepEqual(
  TRAINING_TASK_CONDITIONAL_GOALS.map(({ key }) => key),
  ['short-play', 'acceleration-braking', 'mobility', 'width', 'depth', 'high-speed', 'sprint'],
);
assert.ok(getTrainingTaskConditionalCoachView({
  profile: possession,
  goalKey: 'short-play',
  space,
  bounds: { width: 105, height: 60 },
}).recommendation.includes('aumentar jugadores'));
assert.match(getTrainingTaskConditionalCoachView({
  profile: possession,
  goalKey: 'acceleration-braking',
  space,
  bounds: { width: 105, height: 60 },
}).recommendation, /oposición, cambios de ritmo y dirección, y transiciones/);
assert.match(getTrainingTaskConditionalCoachView({
  profile: possession,
  goalKey: 'mobility',
  space,
  bounds: { width: 105, height: 60 },
}).recommendation, /apoyos y desmarques.*reglas/);
const widthGoal = getTrainingTaskConditionalCoachView({
  profile: possession,
  goalKey: 'width',
  space,
  bounds: { width: 105, height: 60 },
});
assert.match(widthGoal.recommendation, /Define primero el sentido del ataque/);
assert.match(widthGoal.recommendation, /perpendicular/);
const depthGoal = getTrainingTaskConditionalCoachView({
  profile: possession,
  goalKey: 'depth',
  space,
  bounds: { width: 105, height: 60 },
});
assert.match(depthGoal.recommendation, /Define primero el sentido del ataque/);
assert.match(depthGoal.recommendation, /dimensión paralela/);

const eightPlayerSpace = { id: 'eight-player-space', type: 'zone', x: 10, y: 15, width: 40, height: 30 };
const eightPlayers = [
  ...[12, 20, 30, 40].map((x, index) => player(`home-${index}`, x, 20, 'team-1')),
  ...[12, 20, 30, 40].map((x, index) => player(`away-${index}`, x, 40, 'team-2')),
];
const eightPlayerProfile = profile(eightPlayers, { selectedSpace: eightPlayerSpace });
const coachHighSpeed = getTrainingTaskConditionalCoachView({
  profile: eightPlayerProfile,
  goalKey: 'high-speed',
  space: eightPlayerSpace,
  bounds: { width: 105, height: 60 },
});
assert.equal(eightPlayerProfile.areaPerFieldPlayer, 150);
assert.equal(coachHighSpeed.proposal.type, 'spatial-alternatives');
assert.equal(coachHighSpeed.proposal.alternatives.length, 2);
const coachHighSpeedDimensions = coachHighSpeed.proposal.alternatives[0];
assert.equal(coachHighSpeedDimensions.dimensionsM.widthM, 54, 'la propuesta alcanza aproximadamente 200 m² por jugador');
assert.equal(coachHighSpeedDimensions.dimensionsM.heightM, 30);
assert.equal(coachHighSpeedDimensions.areaPerFieldPlayerM2, 202.5);
assert.equal(coachHighSpeedDimensions.fieldPlayerCount, 8);
assert.equal(coachHighSpeedDimensions.requiresRepositioning, false);
const coachHighSpeedPlayers = coachHighSpeed.proposal.alternatives[1];
assert.equal(coachHighSpeedPlayers.fieldPlayerCount, 6);
assert.deepEqual(coachHighSpeedPlayers.fieldPlayersPerTeam, [3, 3]);
assert.equal(coachHighSpeedPlayers.areaPerFieldPlayerM2, 200);
assert.equal(coachHighSpeedPlayers.format, '3 contra 3');
assert.equal(coachHighSpeedPlayers.participantCount, 6);
assert.doesNotMatch(
  `${coachHighSpeed.recommendation} ${coachHighSpeed.proposal.message}`,
  /\b(?:EII|HSR|VHSR)\b/,
);

const repositionedSpace = { ...eightPlayerSpace, x: 55 };
const repositionedProposal = getTrainingTaskConditionalCoachView({
  profile: eightPlayerProfile,
  goalKey: 'high-speed',
  space: repositionedSpace,
  bounds: { width: 105, height: 60 },
});
assert.equal(repositionedProposal.proposal.alternatives[0].requiresRepositioning, true);
assert.equal(repositionedProposal.proposal.alternatives[1].available, true, 'la alternativa de plantilla mantiene la posición y dimensiones');
const halfFieldProposal = getTrainingTaskConditionalCoachView({
  profile: eightPlayerProfile,
  goalKey: 'high-speed',
  space: eightPlayerSpace,
  bounds: { width: 52.5, height: 60 },
});
assert.equal(halfFieldProposal.proposal.alternatives[0].available, false, 'la ampliación respeta los límites de medio campo');
assert.equal(halfFieldProposal.proposal.alternatives[1].available, true, 'se ofrece una alternativa equilibrada viable en medio campo');
const rotatedProposal = getTrainingTaskConditionalCoachView({
  profile: eightPlayerProfile,
  goalKey: 'high-speed',
  space: { ...eightPlayerSpace, type: 'preset_space', rotation: 90 },
  bounds: { width: 105, height: 60 },
});
assert.equal(rotatedProposal.proposal.alternatives[0].available, true);
assert.equal(rotatedProposal.proposal.alternatives[0].requiresRepositioning, false, 'la viabilidad considera el giro del espacio');

const updatedSixPlayerProfile = profile([
  ...eightPlayers.slice(0, 3),
  ...eightPlayers.slice(4, 7),
], { selectedSpace: eightPlayerSpace });
const updatedCoachView = getTrainingTaskConditionalCoachView({
  profile: updatedSixPlayerProfile,
  goalKey: 'high-speed',
  space: eightPlayerSpace,
  bounds: { width: 105, height: 60 },
});
assert.equal(updatedCoachView.proposal.type, 'already-reached', 'la propuesta se actualiza al cambiar el número de jugadores');

const coachSprint = getTrainingTaskConditionalCoachView({
  profile: eightPlayerProfile,
  goalKey: 'sprint',
  space: eightPlayerSpace,
  bounds: { width: 160, height: 60 },
});
assert.equal(coachSprint.proposal.alternatives[0].dimensionsM.widthM, 98);
assert.equal(coachSprint.proposal.alternatives[0].areaPerFieldPlayerM2, 367.5);
assert.ok(coachSprint.proposal.alternatives[0].areaPerFieldPlayerM2 > 365, 'las propuestas de sprint superan estrictamente los 365 m² por jugador');
assert.equal(coachSprint.proposal.alternatives[1].available, false, 'no se propone un formato no equilibrado para alcanzar sprint');

const goalkeeperCoachView = getTrainingTaskConditionalCoachView({
  profile: gameWithKeepers,
  goalKey: 'high-speed',
  space,
  bounds: { width: 160, height: 60 },
});
assert.equal(goalkeeperCoachView.proposal.alternatives[0].goalkeeperCount, 2, 'la propuesta dimensional conserva a los porteros');
assert.equal(goalkeeperCoachView.proposal.alternatives[1].available, false, 'no reduce jugadores por debajo del formato equilibrado con porteros');
assert.match(goalkeeperCoachView.proposal.alternatives[1].reason, /con porteros/);

const compactTerrain = { id: 'compact-terrain', type: 'zone', x: 0, y: 0, width: 20, height: 20 };
const compactPlayers = [
  ...[2, 6, 10, 14].map((x, index) => player(`compact-home-${index}`, x, 5, 'team-1')),
  ...[2, 6, 10, 14].map((x, index) => player(`compact-away-${index}`, x, 15, 'team-2')),
];
const compactProfile = profile(compactPlayers, { selectedSpace: compactTerrain });
const constrainedProposal = getTrainingTaskConditionalCoachView({
  profile: compactProfile,
  goalKey: 'high-speed',
  space: compactTerrain,
  bounds: { width: 50, height: 25 },
});
assert.equal(constrainedProposal.proposal.type, 'spatial-alternatives');
assert.ok(constrainedProposal.proposal.alternatives.every(({ available }) => !available));
assert.match(constrainedProposal.proposal.message, /no hay una alternativa equilibrada viable/i);
const rotatedConstrainedProposal = getTrainingTaskConditionalCoachView({
  profile: compactProfile,
  goalKey: 'high-speed',
  space: { ...compactTerrain, type: 'preset_space', x: 15, y: 2.5, rotation: 90 },
  bounds: { width: 50, height: 25 },
});
assert.equal(rotatedConstrainedProposal.proposal.type, 'spatial-alternatives');
assert.ok(rotatedConstrainedProposal.proposal.alternatives.every(({ available }) => !available));

const compatibleWideSpace = { ...space, width: 105, height: 24 };
const compatibleWideProfile = profile(possessionPlayers, { selectedSpace: compatibleWideSpace });
const alreadyReachedView = getTrainingTaskConditionalCoachView({
  profile: compatibleWideProfile,
  goalKey: 'high-speed',
  space: compatibleWideSpace,
  bounds: { width: 105, height: 60 },
});
assert.equal(alreadyReachedView.proposal.type, 'already-reached');
assert.doesNotMatch(alreadyReachedView.recommendation, /ampliar|más espacio/);

const unknownCoach = getTrainingTaskConditionalCoachView({
  profile: unknownType,
  goalKey: 'high-speed',
  space,
  bounds: { width: 105, height: 60 },
});
assert.equal(unknownCoach.proposal.type, 'unavailable', 'los formatos desconocidos no producen propuestas científicas');
assert.match(unknownCoach.recommendation, /no se confirma una referencia espacial aplicable/i);
const unbalancedProfile = profile([
  ...[12, 20, 30].map((x, index) => player(`unbalanced-home-${index}`, x, 20, 'team-1')),
  ...[12, 20, 30, 40].map((x, index) => player(`unbalanced-away-${index}`, x, 40, 'team-2')),
], { selectedSpace: eightPlayerSpace });
assert.equal(getTrainingTaskConditionalCoachView({
  profile: unbalancedProfile,
  goalKey: 'high-speed',
  space: eightPlayerSpace,
  bounds: { width: 105, height: 60 },
}).proposal.type, 'unavailable', 'los equipos desequilibrados no generan propuestas numéricas');
assert.equal(getTrainingTaskConditionalCoachView({
  profile: withJoker,
  goalKey: 'sprint',
  space,
  bounds: { width: 105, height: 60 },
}).proposal.type, 'unavailable', 'los comodines no generan propuestas basadas en referencias incompatibles');
const noPlayerCoach = getTrainingTaskConditionalCoachView({
  profile: noPlayers,
  goalKey: 'sprint',
  space,
  bounds: { width: 105, height: 60 },
});
assert.equal(noPlayerCoach.spacePerPlayer, '—');
assert.match(getTrainingTaskConditionalCoachView({
  profile: noPlayers,
  goalKey: 'short-play',
  space,
  bounds: { width: 105, height: 60 },
}).recommendation, /coloca jugadores/i);

const narrowTerrain = { id: 'narrow-terrain', type: 'zone', x: 0, y: 0, width: 8, height: 14 };
const narrowPlayers = [
  ...[1, 3, 5, 7].map((x, index) => player(`narrow-home-${index}`, x, 3, 'team-1')),
  ...[1, 3, 5, 7].map((x, index) => player(`narrow-away-${index}`, x, 11, 'team-2')),
];
const narrowProfile = profile(narrowPlayers, { selectedSpace: narrowTerrain });
const complementaryProposal = getTrainingTaskConditionalCoachView({
  profile: narrowProfile,
  goalKey: 'sprint',
  space: narrowTerrain,
  bounds: { width: 20, height: 15 },
});
assert.equal(complementaryProposal.proposal.type, 'spatial-alternatives');
assert.ok(complementaryProposal.proposal.alternatives.every(({ available }) => !available));
assert.match(complementaryProposal.proposal.message, /tareas complementarias específicas de sprint/);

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

const expectedExcelMetrics = [
  951.532062372354,
  187.2440371684432,
  7.151999999999999,
  0.40800000000000003,
  61.91588621285035,
  8.387875758610354,
  55.824057795812166,
  4.322027672034613,
];
assert.equal(TRAINING_TASK_EXTERNAL_LOAD_MODEL.metrics.length, 8, 'el modo avanzado conserva los ocho indicadores del modelo PF V1');
const excelCaseOne = calculateTrainingTaskExternalLoadMetrics({
  surfacePerParticipantM2: 80,
  totalWorkMinutes: 12,
});
assert.equal(excelCaseOne.status, 'estimated');
excelCaseOne.metrics.forEach((metric, index) => {
  assert.ok(Math.abs(metric.perPlayerEstimate - expectedExcelMetrics[index]) < 1e-10, `${metric.key} reproduces Excel case 1`);
});
const excelCaseTwo = calculateTrainingTaskExternalLoadMetrics({
  surfacePerParticipantM2: 1520 / 21,
  totalWorkMinutes: 15,
});
assert.ok(Math.abs(excelCaseTwo.metrics[0].perPlayerEstimate - 1160.5264880702623) < 1e-10);
const excelCaseThree = calculateTrainingTaskExternalLoadMetrics({
  surfacePerParticipantM2: 150,
  totalWorkMinutes: 18,
});
assert.ok(Math.abs(excelCaseThree.metrics[0].perPlayerEstimate - 1645.0317893572965) < 1e-10);
assert.equal(TRAINING_TASK_EXTERNAL_LOAD_MODEL.referenceSequenceMinutes, 8);
assert.deepEqual(
  TRAINING_TASK_EXTERNAL_LOAD_MODEL.densityRangeM2PerParticipant,
  { minimum: 7, maximum: 319 },
);

const excelCompatibleProfile = {
  ...possession,
  spaceAreaM2: 1520,
  playerCount: 19,
};
const externalLoadAssessment = getTrainingTaskExternalLoadAssessment({
  profile: excelCompatibleProfile,
  taskType: 'possession_games',
  stageKeys: ['senior'],
  widthM: 40,
  lengthM: 38,
  seriesCount: 3,
  minutesPerSeries: 4,
});
assert.equal(externalLoadAssessment.status, 'compatible');
assert.equal(externalLoadAssessment.surfacePerParticipantM2, 80);
assert.equal(externalLoadAssessment.totalWorkMinutes, 12);
assert.equal(externalLoadAssessment.temporalBasis, 'temporal-extrapolation');
assert.equal(externalLoadAssessment.metrics[0].perPlayerEstimate, expectedExcelMetrics[0]);
const longerExternalLoadAssessment = getTrainingTaskExternalLoadAssessment({
  profile: excelCompatibleProfile,
  taskType: 'possession_games',
  stageKeys: ['senior'],
  widthM: 40,
  lengthM: 38,
  seriesCount: 3,
  minutesPerSeries: 5,
});
assert.equal(longerExternalLoadAssessment.totalWorkMinutes, 15, 'series × minutos/serie se interpreta en minutos');
assert.equal(
  longerExternalLoadAssessment.metrics[0].perPlayerEstimate,
  externalLoadAssessment.metrics[0].perPlayerEstimate * 15 / 12,
  'cambiar el tiempo actualiza la estimación acumulada sin multiplicarla por los jugadores',
);
const moreParticipantsAssessment = getTrainingTaskExternalLoadAssessment({
  profile: { ...excelCompatibleProfile, playerCount: 20 },
  taskType: 'possession_games',
  stageKeys: ['senior'],
  widthM: 40,
  lengthM: 38,
  seriesCount: 3,
  minutesPerSeries: 4,
});
assert.equal(moreParticipantsAssessment.surfacePerParticipantM2, 76);
assert.notEqual(moreParticipantsAssessment.metrics[0].perPlayerEstimate, externalLoadAssessment.metrics[0].perPlayerEstimate);
const eightMinuteSeriesAssessment = getTrainingTaskExternalLoadAssessment({
  profile: excelCompatibleProfile,
  taskType: 'possession_games',
  stageKeys: ['senior'],
  widthM: 40,
  lengthM: 38,
  seriesCount: 2,
  minutesPerSeries: 8,
});
assert.equal(eightMinuteSeriesAssessment.temporalBasis, 'eight-minute-series');

const perMinuteOnlyAssessment = getTrainingTaskExternalLoadAssessment({
  profile: excelCompatibleProfile,
  taskType: 'possession_games',
  stageKeys: ['senior'],
  widthM: 40,
  lengthM: 38,
  seriesCount: 3,
  minutesPerSeries: '',
  durationMinutes: 120,
});
assert.equal(perMinuteOnlyAssessment.totalWorkMinutes, null, 'no se deduce T de la duración total, que puede incluir recuperaciones');
assert.equal(perMinuteOnlyAssessment.hasTemporalInput, true);
assert.equal(perMinuteOnlyAssessment.metrics[0].perPlayerEstimate, null);
assert.ok(Number.isFinite(perMinuteOnlyAssessment.metrics[0].perMinuteEstimate));
const invalidTimeAssessment = getTrainingTaskExternalLoadAssessment({
  profile: excelCompatibleProfile,
  taskType: 'possession_games',
  stageKeys: ['senior'],
  widthM: 40,
  lengthM: 38,
  seriesCount: 2.5,
  minutesPerSeries: 8,
});
assert.equal(invalidTimeAssessment.totalWorkMinutes, null, 'series fraccionarias no se tratan como tiempos válidos');
assert.ok(invalidTimeAssessment.metrics.every(({ perPlayerEstimate }) => perPlayerEstimate === null));
const noTimeAssessment = getTrainingTaskExternalLoadAssessment({
  profile: excelCompatibleProfile,
  taskType: 'possession_games',
  stageKeys: ['senior'],
  widthM: 40,
  lengthM: 38,
});
assert.equal(noTimeAssessment.hasTemporalInput, false);
assert.ok(noTimeAssessment.metrics.every(({ perPlayerEstimate }) => perPlayerEstimate === null));

const unconfirmedRulesAssessment = getTrainingTaskExternalLoadAssessment({
  profile: unknownRules,
  taskType: 'possession_games',
  stageKeys: ['senior'],
  widthM: 30,
  lengthM: 20,
  seriesCount: 3,
  minutesPerSeries: 4,
});
assert.equal(unconfirmedRulesAssessment.status, 'unconfirmed');
assert.equal(unconfirmedRulesAssessment.simulationAvailable, true);
assert.equal(unconfirmedRulesAssessment.metrics.length, 8);
assert.ok(Number.isFinite(unconfirmedRulesAssessment.metrics[0].perPlayerEstimate));
const unknownFormatAssessment = getTrainingTaskExternalLoadAssessment({
  profile: unknownType,
  taskType: '',
  stageKeys: ['senior'],
  widthM: 30,
  lengthM: 20,
});
assert.equal(unknownFormatAssessment.status, 'unconfirmed');
assert.equal(unknownFormatAssessment.simulationAvailable, true);
const unsupportedRulesAssessment = getTrainingTaskExternalLoadAssessment({
  profile: modifiedRules,
  taskType: 'possession_games',
  stageKeys: ['senior'],
  exerciseRules: 'Se añade un comodín ofensivo y una regla de dos toques.',
  widthM: 30,
  lengthM: 20,
});
assert.equal(unsupportedRulesAssessment.status, 'incompatible');
assert.equal(unsupportedRulesAssessment.simulationAvailable, undefined);
const jokerAssessment = getTrainingTaskExternalLoadAssessment({
  profile: withJoker,
  taskType: 'possession_games',
  stageKeys: ['senior'],
  widthM: 30,
  lengthM: 20,
});
assert.equal(jokerAssessment.status, 'incompatible');
const outsideRangeAssessment = getTrainingTaskExternalLoadAssessment({
  profile: { ...possession, spaceAreaM2: 36 },
  taskType: 'possession_games',
  stageKeys: ['senior'],
  widthM: 6,
  lengthM: 6,
});
assert.equal(outsideRangeAssessment.status, 'outside-range');
assert.equal(outsideRangeAssessment.simulationAvailable, undefined);

const simulationSpace = { ...space, width: 40, height: 93.2 };
const twentyPlayerElements = [
  ...Array.from({ length: 10 }, (_, index) => player(`sim-home-${index}`, 2 + index * 3, 15, 'team-1')),
  ...Array.from({ length: 10 }, (_, index) => player(`sim-away-${index}`, 2 + index * 3, 75, 'team-2')),
];
const twentyPlayerUnconfirmedProfile = profile(twentyPlayerElements, {
  taskType: 'small_sided_games',
  exerciseRules: '',
  selectedSpace: simulationSpace,
});
assert.equal(twentyPlayerUnconfirmedProfile.format, 'reduced-game-without-goalkeepers');
assert.equal(twentyPlayerUnconfirmedProfile.rulesConfirmed, false);
const twentyPlayerSimulation = getTrainingTaskExternalLoadAssessment({
  profile: twentyPlayerUnconfirmedProfile,
  taskType: 'small_sided_games',
  stageKeys: ['senior'],
  exerciseRules: '',
  widthM: 40,
  lengthM: 93.2,
  seriesCount: 3,
  minutesPerSeries: 4,
});
assert.equal(twentyPlayerSimulation.status, 'unconfirmed');
assert.equal(twentyPlayerSimulation.participantCount, 20);
assert.equal(twentyPlayerSimulation.surfacePerParticipantM2, 186.4);
assert.equal(twentyPlayerSimulation.totalWorkMinutes, 12);
assert.equal(twentyPlayerSimulation.simulationAvailable, true);
assert.equal(twentyPlayerSimulation.metrics.length, 8);
assert.ok(Math.abs(twentyPlayerSimulation.metrics[0].perPlayerEstimate - 1146.8565792483053) < 1e-10);

const outsideRange = calculateTrainingTaskExternalLoadMetrics({ surfacePerParticipantM2: 6.99, totalWorkMinutes: 8 });
assert.equal(outsideRange.status, 'outside-range');
assert.ok(outsideRange.metrics.every(({ perMinuteEstimate, perPlayerEstimate }) => (
  perMinuteEstimate === null && perPlayerEstimate === null
)));
assert.equal(calculateTrainingTaskExternalLoadMetrics({ surfacePerParticipantM2: 320 }).status, 'outside-range');
const negativeEquations = calculateTrainingTaskExternalLoadMetrics({
  surfacePerParticipantM2: 7,
  totalWorkMinutes: 8,
});
assert.equal(negativeEquations.status, 'estimated');
assert.equal(negativeEquations.metrics[1].status, 'not-estimable');
assert.equal(negativeEquations.metrics[2].status, 'not-estimable');
assert.equal(negativeEquations.metrics[3].status, 'not-estimable');
assert.ok(negativeEquations.metrics.every(({ perMinuteEstimate, perPlayerEstimate }) => (
  perMinuteEstimate === null || Number.isFinite(perMinuteEstimate) &&
  (perPlayerEstimate === null || Number.isFinite(perPlayerEstimate))
)));
assert.equal(
  calculateTrainingTaskExternalLoadMetrics({ surfacePerParticipantM2: 0 }).status,
  'invalid-input',
  'la superficie cero no genera divisiones ni logaritmos inválidos',
);

const incompatibleTask = profile(possessionPlayers, { taskType: 'rondos' });
assert.equal(getTrainingTaskExternalLoadAssessment({
  profile: incompatibleTask,
  taskType: 'rondos',
  stageKeys: ['senior'],
  widthM: 30,
  lengthM: 20,
}).status, 'incompatible', 'los formatos de rondo no heredan la elegibilidad de un juego reducido');
assert.equal(getTrainingTaskExternalLoadAssessment({
  profile: possession,
  taskType: 'possession_games',
  stageKeys: ['senior'],
  exerciseRules: 'Actividad libre con balón.',
  widthM: 30,
  lengthM: 20,
}).status, 'incompatible', 'las actividades libres no reciben estimaciones automáticas');
assert.equal(getTrainingTaskExternalLoadAssessment({
  profile: possession,
  taskType: 'possession_games',
  stageKeys: ['senior'],
  exerciseRules: 'Rueda de pase analítica.',
  widthM: 30,
  lengthM: 20,
}).status, 'incompatible', 'las ruedas de pase y actividades analíticas se excluyen');
assert.equal(getTrainingTaskExternalLoadAssessment({
  profile: possession,
  taskType: 'possession_games',
  stageKeys: [],
  widthM: 30,
  lengthM: 20,
}).status, 'incompatible', 'una categoría desconocida no genera estimaciones');
assert.equal(getTrainingTaskExternalLoadAssessment({
  profile: possession,
  taskType: 'possession_games',
  stageKeys: ['juvenil'],
  widthM: 30,
  lengthM: 20,
}).status, 'incompatible', 'no se estiman cargas automáticamente para cantera');
assert.equal(getTrainingTaskExternalLoadAssessment({
  profile: noPlayers,
  taskType: 'possession_games',
  stageKeys: ['senior'],
  widthM: 30,
  lengthM: 20,
}).status, 'insufficient-data', 'cero participantes no produce una división entre cero');
assert.equal(getTrainingTaskExternalLoadAssessment({
  profile: possession,
  taskType: 'possession_games',
  stageKeys: ['senior'],
  widthM: 0,
  lengthM: 20,
}).status, 'insufficient-data', 'dimensiones inválidas no generan resultados');

const goalkeepersInPlay = [
  ...[player('gk-home', 2, 2, 'team-1', 'goalkeeper'), player('gk-away', 28, 18, 'team-2', 'goalkeeper')],
  ...[4, 8, 12, 16].map((x, index) => player(`home-field-${index}`, x, 5, 'team-1')),
  ...[4, 8, 12, 16].map((x, index) => player(`away-field-${index}`, x, 15, 'team-2')),
];
const goalkeeperProfile = profile(goalkeepersInPlay, { taskType: 'small_sided_games' });
const goalkeeperAssessment = getTrainingTaskExternalLoadAssessment({
  profile: goalkeeperProfile,
  taskType: 'small_sided_games',
  stageKeys: ['senior'],
  widthM: 30,
  lengthM: 20,
});
assert.equal(goalkeeperAssessment.status, 'compatible');
assert.equal(goalkeeperAssessment.participantCount, 10);
assert.equal(goalkeeperAssessment.surfacePerParticipantM2, 60, 'el denominador cuenta a todos los participantes en juego, incluidos los porteros');
console.log('training task conditional profile tests passed');
