import {
  formatTrainingTaskInteractionValue,
  formatTrainingTaskMetricValue,
  getTrainingTaskExternalBoxPlacement,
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

export const TRAINING_TASK_CONDITIONAL_GOALS = Object.freeze([
  Object.freeze({ key: 'short-play', label: 'Juego en espacios cortos' }),
  Object.freeze({ key: 'mobility', label: 'Movilidad y desplazamientos' }),
  Object.freeze({ key: 'high-speed', label: 'Carreras a alta velocidad' }),
  Object.freeze({ key: 'sprint', label: 'Exposición al sprint' }),
]);

const SENIOR_STAGE = 'senior';
const POSSESSION_TASK_TYPE = 'possession_games';
const REDUCED_GAME_TASK_TYPE = 'small_sided_games';
const SUPPORTED_TASK_TYPES = new Set([POSSESSION_TASK_TYPE, REDUCED_GAME_TASK_TYPE]);
const UNSUPPORTED_RULE_TERMS = /\b(?:comodin(?:es)?|joker(?:s)?|superioridad|inferioridad|ventaja|desventaja|toques?|restriccion(?:es)?|limite(?:s)?|zona condicionada|bonus)\b/;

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

const normalizeRulesText = (rulesText) => (
  String(rulesText || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\bsin\s+(?:ningun[oa]?|los|las|un|una)?\s*(?:comodin(?:es)?|joker(?:s)?|restriccion(?:es)?|limite(?:s)?)\b/g, '')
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

const getFormatLimitation = ({ taskType, format, seniorOnly, rulesText }) => {
  if (!SUPPORTED_TASK_TYPES.has(taskType)) {
    return 'Tipo o formato no identificable como posesión o juego reducido compatible; no se aplican referencias espaciales.';
  }
  if (!seniorOnly) {
    return 'Las referencias numéricas proceden de estudios en adultos; solo se aplican cuando la tarea está marcada exclusivamente como sénior.';
  }
  const normalizedRules = normalizeRulesText(rulesText);
  if (!normalizedRules.trim()) {
    return 'Las reglas no están descritas; las referencias se muestran solo como comparación espacial.';
  }
  if (UNSUPPORTED_RULE_TERMS.test(normalizedRules)) {
    return 'Las reglas incluyen comodines, restricciones o condiciones que impiden confirmar la compatibilidad; se muestran solo comparaciones espaciales.';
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
      label: 'Dist. total',
      reference: TRAINING_TASK_CONDITIONAL_REFERENCES.totalDistanceM2PerFieldPlayer.possessionWithoutGoalkeepers,
      comparator: 'around',
    }]
    : format === 'reduced-game-with-goalkeepers'
      ? [{
        key: 'total-distance',
        label: 'Dist. total',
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

const getSpatialOrientationComparisons = () => [
  {
    key: 'total-distance-possession',
    label: 'Dist. · posesión',
    reference: TRAINING_TASK_CONDITIONAL_REFERENCES.totalDistanceM2PerFieldPlayer.possessionWithoutGoalkeepers,
    comparator: 'around',
  },
  {
    key: 'total-distance-goalkeepers',
    label: 'Dist. · con porteros',
    reference: TRAINING_TASK_CONDITIONAL_REFERENCES.totalDistanceM2PerFieldPlayer.reducedGamesWithGoalkeepers,
    comparator: 'around',
  },
  ...TRAINING_TASK_CONDITIONAL_REFERENCES.speedExposureM2PerFieldPlayer.map((reference) => ({
    ...reference,
    reference: reference.threshold,
    comparator: reference.comparator || 'around',
  })),
];

export const getTrainingTaskConditionalProfilePanelLayout = (
  profile,
  bounds,
  locale = 'es-ES',
) => {
  if (!profile || !bounds) return null;
  const isCompatible = profile.mode === 'reference-compatible';
  const comparisonValue = isCompatible
    ? profile.areaPerFieldPlayer
    : profile.geometricEiiM2;
  const comparisonText = comparisonValue === null
    ? '—' : formatTrainingTaskInteractionValue(comparisonValue, locale);
  const eiiText = profile.geometricEiiM2 === null
    ? '—' : `${formatTrainingTaskInteractionValue(profile.geometricEiiM2, locale)} m²/jug.`;
  const comparisons = (profile.spatialComparisons || []).map((comparison) => {
    const target = `${comparison.comparator === 'more-than' ? '>' : ''}${formatTrainingTaskInteractionValue(comparison.reference, locale)}`;
    const progress = comparisonValue === null
      ? 0
      : Math.max(0, Math.min(1, comparisonValue / comparison.reference));
    return {
      ...comparison,
      text: `${comparison.label} · ${comparisonText} / ${target} m²/jug.`,
      progress,
      barLabel: comparisonValue === null
        ? '—'
        : comparisonValue > comparison.reference
          ? 'Por encima de la referencia'
          : `${Math.round(progress * 100)}% de superficie ref.`,
    };
  });
  const status = 'Comparación espacial orientativa · % espacial, no carga física';
  const acceleration = 'Acel./fren. · No estimable';
  const maximumSpeed = `Vel. máxima · ${profile.maximumSpeed || 'No estimable'}`;
  const belowSpeedReference = comparisonValue !== null &&
    TRAINING_TASK_CONDITIONAL_REFERENCES.speedExposureM2PerFieldPlayer.some(({ threshold, comparator }) => (
      comparator === 'more-than' ? comparisonValue <= threshold : comparisonValue < threshold
    ));
  const aboveSpeedReference = comparisonValue !== null &&
    TRAINING_TASK_CONDITIONAL_REFERENCES.speedExposureM2PerFieldPlayer.some(({ threshold }) => (
      comparisonValue > threshold
    ));
  const recommendations = [
    ...(belowSpeedReference
      ? ['Más espacio o menos jugadores puede favorecer desplazamientos largos, si ese es el objetivo.']
      : []),
    ...(aboveSpeedReference
      ? ['Superar referencias espaciales no garantiza exposición real a esas velocidades.']
      : []),
  ];
  const longestText = [
    status,
    `EII actual · ${eiiText}`,
    ...comparisons.map(({ text }) => text),
    ...comparisons.map(({ barLabel }) => barLabel),
    acceleration,
    maximumSpeed,
    ...recommendations,
  ].reduce((longest, text) => Math.max(longest, text.length), 0);
  const width = Math.max(34, Math.min(44, longestText * .62 + 3));
  const titleY = 2;
  const statusY = 3.8;
  const eiiY = 5.8;
  const comparisonsStartY = 7.1;
  const comparisonRowHeight = 3.1;
  const afterComparisonsY = comparisonsStartY + comparisons.length * comparisonRowHeight;
  const accelerationY = afterComparisonsY + .6;
  const maximumSpeedY = accelerationY + 1.4;
  const recommendationsY = maximumSpeedY + 1.5;
  const recommendationsLineHeight = 1.35;
  const height = recommendationsY +
    recommendations.length * recommendationsLineHeight + 1;
  return {
    width,
    height,
    title: { text: 'PERFIL CONDICIONAL', y: titleY },
    status: { text: status, y: statusY },
    eii: { text: `EII actual · ${eiiText}`, y: eiiY },
    comparisons: comparisons.map((comparison, index) => ({
      ...comparison,
      y: comparisonsStartY + index * comparisonRowHeight,
      rowHeight: comparisonRowHeight,
    })),
    acceleration: { text: acceleration, y: accelerationY },
    maximumSpeed: { text: maximumSpeed, y: maximumSpeedY },
    recommendations: recommendations.map((text, index) => ({
      text,
      y: recommendationsY + index * recommendationsLineHeight,
    })),
  };
};

export const getTrainingTaskConditionalProfilePanelPlacement = (
  space,
  bounds,
  layout,
  obstacles = [],
) => {
  if (!layout) return null;
  const placement = getTrainingTaskExternalBoxPlacement(space, bounds, layout, obstacles);
  const fitsCanvas = layout.width <= Number(bounds?.width) &&
    layout.height <= Number(bounds?.height);
  return placement ? { ...placement, clear: placement.clear && fitsCanvas } : null;
};

const isReferenceReached = (value, reference) => (
  reference.comparator === 'more-than' ? value > reference.reference : value >= reference.reference
);

const getMaximumWidthForTerrain = (space, bounds, fixedHeight, coordinateScale) => {
  const widthLimit = Number(bounds?.width);
  const heightLimit = Number(bounds?.height);
  const scaleX = Number(coordinateScale?.x) || 1;
  const scaleY = Number(coordinateScale?.y) || 1;
  if (!(widthLimit > 0) || !(heightLimit > 0) || !(fixedHeight > 0)) return null;

  const radians = (Number(space?.rotation) || 0) * Math.PI / 180;
  const cosine = Math.abs(Math.cos(radians));
  const sine = Math.abs(Math.sin(radians));
  const fixedHeightCoordinates = fixedHeight / scaleY;
  const maxFromWidth = cosine
    ? (widthLimit - fixedHeightCoordinates * sine) / cosine
    : Infinity;
  const maxFromHeight = sine
    ? (heightLimit - fixedHeightCoordinates * cosine) / sine
    : Infinity;
  const maxWidthCoordinates = Math.min(maxFromWidth, maxFromHeight);
  return maxWidthCoordinates > 0 ? maxWidthCoordinates * scaleX : null;
};

const getRoundedProposalWidth = (minimumWidth, maximumWidth, comparator) => {
  const isStrict = comparator === 'more-than';
  const roundedWidths = [1, .1].map((step) => {
    let rounded = Math.ceil((minimumWidth - 1e-9) / step) * step;
    if (isStrict && rounded <= minimumWidth + 1e-9) rounded += step;
    return Number(rounded.toFixed(1));
  });
  return roundedWidths.find((width) => width <= maximumWidth + 1e-8) ?? null;
};

export const getTrainingTaskConditionalCoachView = ({
  profile = null,
  goalKey = '',
  space = null,
  bounds = null,
  coordinateScale = { x: 1, y: 1 },
  locale = 'es-ES',
} = {}) => {
  if (!profile || !space || !bounds) return null;
  const scaleX = Number(coordinateScale?.x) || 1;
  const scaleY = Number(coordinateScale?.y) || 1;
  const widthM = Number(space.width) * scaleX;
  const heightM = Number(space.height) * scaleY;
  const validDimensions = Number.isFinite(widthM) && widthM > 0 &&
    Number.isFinite(heightM) && heightM > 0;
  const spacePerPlayerM2 = profile.geometricEiiM2;
  const interpretation = profile.playerCount === 0
    ? 'No hay jugadores dentro del espacio para calcular la superficie disponible por jugador.'
    : 'Una cifra menor concentra más jugadores por superficie; una mayor deja más espacio relativo. Es una descripción geométrica, no una predicción de la tarea.';
  const goal = TRAINING_TASK_CONDITIONAL_GOALS.find(({ key }) => key === goalKey) || null;
  const view = {
    dimensions: validDimensions
      ? `${formatTrainingTaskMetricValue(widthM, 1, locale)} × ${formatTrainingTaskMetricValue(heightM, 1, locale)} m`
      : '—',
    playerCount: profile.playerCount,
    spacePerPlayer: spacePerPlayerM2 === null
      ? '—' : `${formatTrainingTaskMetricValue(spacePerPlayerM2, 1, locale)} m²/jugador`,
    interpretation,
    goal,
    recommendation: '',
    proposal: null,
  };
  if (!goal) return view;

  if (profile.playerCount === 0) {
    return {
      ...view,
      recommendation: 'Coloca jugadores en el espacio para orientar cambios relacionados con la densidad.',
      proposal: ['high-speed', 'sprint'].includes(goal.key)
        ? { type: 'unavailable', text: 'No se puede calcular una propuesta sin jugadores.' }
        : null,
    };
  }
  if (goal.key === 'short-play') {
    return {
      ...view,
      recommendation: 'Si buscas más juego en espacios cortos, reduce dimensiones o aumenta jugadores. Las reglas y consignas también influyen.',
    };
  }
  if (goal.key === 'mobility') {
    return {
      ...view,
      recommendation: 'Si buscas más movilidad, puedes ampliar el espacio o reducir jugadores y facilitar recorridos con la orientación y las reglas.',
    };
  }

  const targetKey = goal.key === 'high-speed' ? 'hsr' : 'sprint';
  const reference = profile.referencesApplicable
    ? profile.spatialComparisons?.find(({ key }) => key === targetKey)
    : null;
  if (!reference) {
    return {
      ...view,
      recommendation: 'No se confirma una referencia aplicable a esta tarea. Si buscas carreras rápidas, muy rápidas o sprint, facilita recorridos largos con dimensiones, orientación y reglas.',
      proposal: { type: 'unavailable', text: 'No se calcula una propuesta numérica para este formato.' },
    };
  }
  if (!validDimensions || profile.fieldPlayerCount <= 0 || profile.areaPerFieldPlayer === null) {
    return {
      ...view,
      recommendation: 'No hay suficientes datos espaciales o jugadores de campo para proponer dimensiones.',
      proposal: { type: 'unavailable', text: 'No se puede calcular una propuesta para esta configuración.' },
    };
  }
  if (isReferenceReached(profile.areaPerFieldPlayer, reference)) {
    return {
      ...view,
      recommendation: goal.key === 'high-speed'
        ? 'La superficie actual alcanza la referencia espacial para alta velocidad; las referencias de velocidad muy elevada son mayores. Ninguna garantiza exposición real.'
        : 'La superficie actual alcanza la referencia espacial seleccionada; esto no garantiza exposición real al sprint.',
      proposal: { type: 'already-reached', text: 'No se propone ampliar más el espacio.' },
    };
  }

  const minimumWidthM = reference.reference * profile.fieldPlayerCount / heightM;
  const maximumWidthM = getMaximumWidthForTerrain(space, bounds, heightM, coordinateScale);
  const proposedWidthM = maximumWidthM === null
    ? null : getRoundedProposalWidth(minimumWidthM, maximumWidthM, reference.comparator);
  if (proposedWidthM !== null) {
    const proposedWidthCoordinates = proposedWidthM / scaleX;
    const proposedHeightCoordinates = heightM / scaleY;
    const radians = (Number(space.rotation) || 0) * Math.PI / 180;
    const cosine = Math.abs(Math.cos(radians));
    const sine = Math.abs(Math.sin(radians));
    const rotatedWidth = cosine * proposedWidthCoordinates + sine * proposedHeightCoordinates;
    const rotatedHeight = sine * proposedWidthCoordinates + cosine * proposedHeightCoordinates;
    const presetSpace = space.type === 'preset_space';
    const centerX = presetSpace
      ? Number(space.x) + Number(space.width) / 2 : Number(space.x) + rotatedWidth / 2;
    const centerY = presetSpace
      ? Number(space.y) + Number(space.height) / 2 : Number(space.y) + rotatedHeight / 2;
    const fitsAtCurrentPosition = centerX - rotatedWidth / 2 >= 0 &&
      centerY - rotatedHeight / 2 >= 0 &&
      centerX + rotatedWidth / 2 <= Number(bounds.width) &&
      centerY + rotatedHeight / 2 <= Number(bounds.height);
    const dimensions = `${formatTrainingTaskMetricValue(proposedWidthM, 1, locale)} × ${formatTrainingTaskMetricValue(heightM, 1, locale)} m`;
    return {
      ...view,
      recommendation: goal.key === 'high-speed'
        ? 'Si buscas velocidad alta o muy alta, más espacio o menos jugadores puede favorecer recorridos largos; la orientación y las reglas también influyen. No garantiza exposición real.'
        : 'Si buscas sprint, más espacio o menos jugadores puede ayudar; la orientación y las reglas también influyen. No garantiza exposición real.',
      proposal: {
        type: 'dimensions',
        dimensions,
        text: `Dimensiones orientativas: ${dimensions}. Se mantienen ${profile.fieldPlayerCount} jugadores de campo y la segunda dimensión.`,
        placementNote: fitsAtCurrentPosition ? '' : 'El tamaño cabe en el terreno, pero puede requerir recolocar el espacio.',
      },
    };
  }

  const viableWidthM = maximumWidthM === null
    ? 0 : Math.floor(maximumWidthM * 10 + 1e-8) / 10;
  const maximumAreaM2 = viableWidthM * heightM;
  const maximumFieldPlayers = reference.comparator === 'more-than'
    ? Math.ceil(maximumAreaM2 / reference.reference) - 1
    : Math.floor(maximumAreaM2 / reference.reference);
  const viableDimensions = viableWidthM > 0
    ? `${formatTrainingTaskMetricValue(viableWidthM, 1, locale)} × ${formatTrainingTaskMetricValue(heightM, 1, locale)} m`
    : '';
  return {
    ...view,
    recommendation: 'La dimensión objetivo no cabe en este terreno manteniendo la segunda dimensión.',
    proposal: maximumFieldPlayers > 0 && maximumFieldPlayers < profile.fieldPlayerCount
      ? {
        type: 'player-count',
        dimensions: viableDimensions,
        text: `Alternativa geométricamente viable: hasta ${viableDimensions}. Para alcanzar la referencia con ese máximo serían necesarios ${maximumFieldPlayers} o menos jugadores de campo.`,
        placementNote: 'No se modifica la tarea automáticamente.',
      }
      : {
        type: 'complementary-task',
        text: 'La referencia no cabe en este terreno con estas dimensiones. Considera una tarea complementaria de carreras lineales con recorridos amplios.',
      },
  };
};

export const calculateTrainingTaskConditionalProfile = ({
  taskType = '',
  stageKeys = [],
  exerciseRules = '',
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
  const normalizedRules = normalizeRulesText(exerciseRules);
  const rulesProvided = Boolean(normalizedRules.trim());
  const rulesIncompatible = rulesProvided && UNSUPPORTED_RULE_TERMS.test(normalizedRules);
  const rulesConfirmed = rulesProvided && !rulesIncompatible;
  const format = classifyFormat(taskType, composition);
  const referencesApplicable = seniorOnly && rulesConfirmed && format !== null;
  const mode = referencesApplicable ? 'reference-compatible' : 'spatial-orientation';
  const spatialComparisons = referencesApplicable
    ? getSpatialComparisons(format, areaPerFieldPlayer)
    : getSpatialOrientationComparisons();

  return {
    spaceAreaM2,
    playerCount: players.length,
    fieldPlayerCount: composition.fieldPlayerCount,
    fieldTeamCounts: [...composition.fieldPlayersByTeam.values()].sort((first, second) => first - second),
    goalkeeperCount: composition.goalkeeperCount,
    neutralCount: composition.neutralCount,
    teamCount: new Set(players.map(getParticipantTeam).filter(Boolean)).size,
    areaPerFieldPlayer,
    geometricEiiM2: global.eii,
    format,
    mode,
    referencesApplicable,
    rulesProvided,
    rulesConfirmed,
    rulesIncompatible,
    limitation: getFormatLimitation({ taskType, format, seniorOnly, rulesText: exerciseRules }),
    spatialComparisons,
    maximumSpeed: 'No estimable',
  };
};
