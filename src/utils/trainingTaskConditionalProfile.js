import {
  getTrainingTaskInteractionPlayers,
  getTrainingTaskSpaceMembership,
} from './trainingTaskBoardElements.js';

/**
 * Spatial references are comparative research values, not physiological
 * thresholds or estimates of GPS-measured external load.
 */
export const TRAINING_TASK_CONDITIONAL_SOURCES = Object.freeze([
  Object.freeze({
    id: 'clemente-2023',
    citation: 'Clemente et al. (2023)',
    url: 'https://pubmed.ncbi.nlm.nih.gov/36636192/',
    summary: 'Los campos mayores se asociaron con más distancia total y HSR; el tamaño no mostró diferencias concluyentes en el número de aceleraciones y desaceleraciones.',
  }),
  Object.freeze({
    id: 'riboli-2020',
    citation: 'Riboli et al. (2020)',
    url: 'https://doi.org/10.1371/journal.pone.0229194',
    summary: 'En jugadores adultos de élite: 115 m²/jugador para posesiones sin porteros y 187 m²/jugador de campo para juegos con porteros. Los porteros se excluyen del denominador de superficie relativa.',
  }),
  Object.freeze({
    id: 'dello-iacono-2023',
    citation: 'Dello Iacono et al. (2023)',
    url: 'https://doi.org/10.1007/s40279-022-01773-1',
    summary: 'Revisión de juegos reducidos en adultos; las barras se limitan a dos equipos equilibrados sin comodines y usan jugadores de campo. Los umbrales de velocidad varían entre estudios; las referencias de superficie son aproximadas.',
  }),
]);

export const TRAINING_TASK_CONDITIONAL_REFERENCES = Object.freeze({
  totalDistanceM2PerFieldPlayer: Object.freeze({
    possessionWithoutGoalkeepers: 115,
    reducedGamesWithGoalkeepers: 187,
  }),
  speedExposureM2PerFieldPlayer: Object.freeze([
    Object.freeze({ key: 'hsr', label: 'HSR', threshold: 200 }),
    Object.freeze({ key: 'vhsr', label: 'VHSR', threshold: 325 }),
    Object.freeze({ key: 'sprint', label: 'Sprint', threshold: 365, comparator: 'more-than' }),
  ]),
});

const SENIOR_STAGE = 'senior';
const POSSESSION_TASK_TYPE = 'possession_games';
const REDUCED_GAME_TASK_TYPE = 'small_sided_games';
const SUPPORTED_TASK_TYPES = new Set([POSSESSION_TASK_TYPE, REDUCED_GAME_TASK_TYPE]);

const getParticipantTeam = (player) => (
  typeof player?.teamKey === 'string' ? player.teamKey.trim() : ''
);

const getPlayerComposition = (players) => {
  const goalkeepers = players.filter((player) => player.role === 'goalkeeper');
  const fieldPlayers = players.filter((player) => player.role !== 'goalkeeper');
  const neutralPlayers = fieldPlayers.filter((player) => player.role === 'neutral');
  const fieldPlayersByTeam = new Map();
  const goalkeepersByTeam = new Map();

  fieldPlayers.filter((player) => player.role !== 'neutral').forEach((player) => {
    const teamKey = getParticipantTeam(player);
    if (!teamKey) return;
    fieldPlayersByTeam.set(teamKey, (fieldPlayersByTeam.get(teamKey) || 0) + 1);
  });
  goalkeepers.forEach((player) => {
    const teamKey = getParticipantTeam(player);
    if (!teamKey) return;
    goalkeepersByTeam.set(teamKey, (goalkeepersByTeam.get(teamKey) || 0) + 1);
  });

  return {
    fieldPlayers,
    fieldPlayerCount: fieldPlayers.length,
    goalkeeperCount: goalkeepers.length,
    neutralCount: neutralPlayers.length,
    teamKeys: [...fieldPlayersByTeam.keys()].sort(),
    fieldPlayersByTeam,
    goalkeepersByTeam,
  };
};

const isSeniorOnly = (stageKeys) => (
  Array.isArray(stageKeys) && stageKeys.length === 1 && stageKeys[0] === SENIOR_STAGE
);

const classifyFormat = (taskType, composition) => {
  if (composition.neutralCount || composition.teamKeys.length !== 2) return null;
  const [firstTeam, secondTeam] = composition.teamKeys;
  const firstCount = composition.fieldPlayersByTeam.get(firstTeam) || 0;
  const secondCount = composition.fieldPlayersByTeam.get(secondTeam) || 0;
  if (firstCount !== secondCount) return null;

  if (taskType === POSSESSION_TASK_TYPE && composition.goalkeeperCount === 0 &&
      firstCount >= 3 && firstCount <= 10) {
    return 'possession-without-goalkeepers';
  }
  if (taskType === REDUCED_GAME_TASK_TYPE && composition.goalkeeperCount === 0 &&
      firstCount >= 3 && firstCount <= 10) {
    return 'reduced-game-without-goalkeepers';
  }

  const goalkeeperTeams = [...composition.goalkeepersByTeam.keys()].sort();
  const hasOneKeeperPerTeam = composition.goalkeeperCount === 2 &&
    goalkeeperTeams.length === 2 &&
    goalkeeperTeams[0] === firstTeam && goalkeeperTeams[1] === secondTeam &&
    composition.goalkeepersByTeam.get(firstTeam) === 1 &&
    composition.goalkeepersByTeam.get(secondTeam) === 1;
  if (taskType === REDUCED_GAME_TASK_TYPE && hasOneKeeperPerTeam &&
      firstCount >= 4 && firstCount <= 9) {
    return 'reduced-game-with-goalkeepers';
  }
  return null;
};

const getFormatLimitation = ({ taskType, format, seniorOnly }) => {
  if (!SUPPORTED_TASK_TYPES.has(taskType)) {
    return 'Tipo o formato no identificable como posesión o juego reducido compatible; no se aplican referencias espaciales.';
  }
  if (!seniorOnly) {
    return 'Las referencias numéricas proceden de estudios en adultos; solo se aplican cuando la tarea está marcada exclusivamente como sénior.';
  }
  if (!format) {
    return 'La distribución colocada no coincide con los formatos estudiados; no se aplican referencias numéricas.';
  }
  return '';
};

const getSpatialComparisons = (format, areaPerFieldPlayer) => {
  if (!format || areaPerFieldPlayer === null) return [];
  const totalDistanceComparisons = format === 'possession-without-goalkeepers'
    ? [{
      key: 'total-distance',
      label: 'Distancia total',
      reference: TRAINING_TASK_CONDITIONAL_REFERENCES.totalDistanceM2PerFieldPlayer.possessionWithoutGoalkeepers,
      comparator: 'around',
    }]
    : format === 'reduced-game-with-goalkeepers'
      ? [{
        key: 'total-distance',
        label: 'Distancia total',
        reference: TRAINING_TASK_CONDITIONAL_REFERENCES.totalDistanceM2PerFieldPlayer.reducedGamesWithGoalkeepers,
        comparator: 'around',
      }]
      : [];
  return [
    ...totalDistanceComparisons,
    ...TRAINING_TASK_CONDITIONAL_REFERENCES.speedExposureM2PerFieldPlayer.map((reference) => ({
      ...reference,
      reference: reference.threshold,
      comparator: reference.comparator || 'around',
    })),
  ];
};

export const calculateTrainingTaskConditionalProfile = ({
  taskType = '',
  stageKeys = [],
  space = null,
  elements = [],
  interactionSummary = null,
} = {}) => {
  const global = interactionSummary?.global;
  if (!space || !global) return null;

  const players = getTrainingTaskInteractionPlayers(elements).filter((player) => (
    getTrainingTaskSpaceMembership(space, { x: Number(player.x), y: Number(player.y) }).inside
  ));
  const composition = getPlayerComposition(players);
  const spaceAreaM2 = Number(global.eit);
  const areaPerFieldPlayer = composition.fieldPlayerCount > 0
    ? spaceAreaM2 / composition.fieldPlayerCount : null;
  const seniorOnly = isSeniorOnly(stageKeys);
  const format = classifyFormat(taskType, composition);
  const referencesApplicable = seniorOnly && format !== null;
  const spatialComparisons = referencesApplicable
    ? getSpatialComparisons(format, areaPerFieldPlayer)
    : [];
  const supportedTaskType = SUPPORTED_TASK_TYPES.has(taskType);

  return {
    spaceAreaM2,
    playerCount: players.length,
    fieldPlayerCount: composition.fieldPlayerCount,
    goalkeeperCount: composition.goalkeeperCount,
    neutralCount: composition.neutralCount,
    teamCount: new Set(players.map(getParticipantTeam).filter(Boolean)).size,
    areaPerFieldPlayer,
    geometricEiiM2: global.eii,
    format,
    referencesApplicable,
    limitation: getFormatLimitation({ taskType, format, seniorOnly }),
    spatialComparisons,
    accelerationsGuidance: supportedTaskType
      ? 'El tamaño por sí solo no permite inferir el número de aceleraciones o frenadas; las reglas y el formato también influyen.'
      : '',
    recommendations: supportedTaskType ? [
      'Para aumentar el espacio por jugador, amplía la zona o reduce jugadores.',
      'Para buscar más densidad de interacción, reduce la zona; depende del objetivo.',
      'Para facilitar carreras largas, habilita recorridos amplios y reglas que las permitan.',
    ] : [],
    maximumSpeed: 'No estimable',
  };
};
