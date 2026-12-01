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
  Object.freeze({ key: 'acceleration-braking', label: 'Arrancadas y frenadas' }),
  Object.freeze({ key: 'mobility', label: 'Movilidad y apoyos' }),
  Object.freeze({ key: 'width', label: 'Amplitud' }),
  Object.freeze({ key: 'depth', label: 'Profundidad' }),
  Object.freeze({ key: 'high-speed', label: 'Carreras a alta velocidad' }),
  Object.freeze({ key: 'sprint', label: 'Sprint' }),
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
  const formattedArea = Number.isFinite(profile.spaceAreaM2)
    ? formatTrainingTaskMetricValue(profile.spaceAreaM2, 1, locale)
    : null;
  const interpretation = profile.playerCount === 0
    ? 'No hay jugadores dentro del espacio para describir la densidad ni la superficie relativa.'
    : spacePerPlayerM2 === null
      ? 'No se puede calcular el espacio relativo con los datos actuales.'
      : `Hay ${profile.playerCount} participantes en ${formattedArea || 'el espacio seleccionado'}: ${formatTrainingTaskMetricValue(spacePerPlayerM2, 1, locale)} m² por participante. Menos espacio por persona describe mayor densidad y puede favorecer interacciones cercanas; más espacio ofrece mayor margen geométrico para recorridos amplios. Son posibilidades, no resultados: influyen las reglas, la oposición y las decisiones.`;
  const goal = TRAINING_TASK_CONDITIONAL_GOALS.find(({ key }) => key === goalKey) || null;
  const teamCounts = Array.isArray(profile.fieldTeamCounts) ? profile.fieldTeamCounts : [];
  const balancedTeams = profile.teamCount === 2 &&
    teamCounts.length === 2 &&
    teamCounts[0] === teamCounts[1] &&
    profile.neutralCount === 0;
  const teamFormat = balancedTeams ? `${teamCounts[0]} contra ${teamCounts[1]}` : '';
  const referenceGoal = goal?.key === 'high-speed' || goal?.key === 'sprint';
  const targetKey = goal?.key === 'high-speed' ? 'hsr' : 'sprint';
  const reference = referenceGoal && profile.referencesApplicable
    ? profile.spatialComparisons?.find(({ key }) => key === targetKey)
    : null;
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
      recommendation: 'Coloca jugadores dentro del espacio para valorar su configuración y orientar posibles ajustes.',
      proposal: referenceGoal
        ? { type: 'unavailable', text: 'No se puede calcular una propuesta sin jugadores.' }
        : null,
    };
  }
  if (goal.key === 'short-play') {
    return {
      ...view,
      recommendation: 'Para concentrar la interacción, puedes reducir las dimensiones o aumentar jugadores manteniendo equipos equilibrados. Las reglas y la dinámica determinan cómo se juega; una superficie menor no lo garantiza.',
    };
  }
  if (goal.key === 'acceleration-braking') {
    return {
      ...view,
      recommendation: 'Propón situaciones con oposición, cambios de ritmo y dirección, y transiciones. Reducir la superficie relativa no garantiza más arrancadas ni frenadas: influyen las acciones y las reglas.',
    };
  }
  if (goal.key === 'mobility') {
    return {
      ...view,
      recommendation: 'Comprueba que haya espacio para ofrecer apoyos y desmarques; puedes facilitar la movilidad y los desplazamientos sin balón mediante las reglas. La superficie por sí sola no asegura que ocurran.',
    };
  }
  if (goal.key === 'width' || goal.key === 'depth') {
    return {
      ...view,
      recommendation: goal.key === 'width'
        ? 'Define primero el sentido del ataque. Después, puedes ampliar la dimensión perpendicular y proponer referencias exteriores u ocupación de carriles.'
        : 'Define primero el sentido del ataque. Después, puedes ampliar la dimensión paralela y proponer avances y desmarques en profundidad.',
    };
  }

  if (!reference) {
    return {
      ...view,
      recommendation: 'No se confirma una referencia espacial aplicable a esta tarea. Si buscas carreras rápidas o sprint, facilita recorridos largos mediante la orientación y las reglas.',
      proposal: { type: 'unavailable', text: 'No se calculan alternativas numéricas para este formato.' },
    };
  }
  if (!validDimensions || profile.fieldPlayerCount <= 0 || profile.areaPerFieldPlayer === null ||
      !balancedTeams) {
    return {
      ...view,
      recommendation: 'No hay suficientes datos espaciales o una composición equilibrada para comparar alternativas.',
      proposal: { type: 'unavailable', text: 'No se pueden calcular alternativas para esta configuración.' },
    };
  }
  if (isReferenceReached(profile.areaPerFieldPlayer, reference)) {
    return {
      ...view,
      recommendation: goal.key === 'high-speed'
        ? 'La superficie por jugador de campo alcanza la referencia espacial aproximada de 200 m². No garantiza carreras a alta velocidad ni exposición real.'
        : 'La superficie por jugador de campo supera la referencia espacial de más de 365 m². Comprueba también si las reglas y el recorrido permiten carreras largas; no garantiza exposición al sprint.',
      proposal: { type: 'already-reached', text: 'No se propone ampliar más el espacio.' },
    };
  }

  const totalParticipants = profile.playerCount;
  const goalkeeperFormat = profile.goalkeeperCount === 2
    ? ' + 1 portero por equipo'
    : profile.goalkeeperCount ? ` + ${profile.goalkeeperCount} porteros` : '';
  const currentFormat = `${teamFormat}${goalkeeperFormat}`;
  const minimumWidthM = reference.reference * profile.fieldPlayerCount / heightM;
  const maximumWidthM = getMaximumWidthForTerrain(space, bounds, heightM, coordinateScale);
  const proposedWidthM = maximumWidthM === null
    ? null : getRoundedProposalWidth(minimumWidthM, maximumWidthM, reference.comparator);
  const alternatives = [];
  if (proposedWidthM !== null) {
    const proposedHeightCoordinates = heightM / scaleY;
    const proposedWidthCoordinates = proposedWidthM / scaleX;
    const radians = (Number(space.rotation) || 0) * Math.PI / 180;
    const cosine = Math.abs(Math.cos(radians));
    const sine = Math.abs(Math.sin(radians));
    const rotatedWidth = cosine * proposedWidthCoordinates + sine * proposedHeightCoordinates;
    const rotatedHeight = sine * proposedWidthCoordinates + cosine * proposedHeightCoordinates;
    const presetSpace = space.type === 'preset_space';
    const centerX = presetSpace
      ? Number(space.x) + Number(space.width) / 2
      : Number(space.x) + rotatedWidth / 2;
    const centerY = presetSpace
      ? Number(space.y) + Number(space.height) / 2
      : Number(space.y) + rotatedHeight / 2;
    const fitsAtCurrentPosition = centerX - rotatedWidth / 2 >= 0 &&
      centerY - rotatedHeight / 2 >= 0 &&
      centerX + rotatedWidth / 2 <= Number(bounds.width) &&
      centerY + rotatedHeight / 2 <= Number(bounds.height);
    const proposalAreaM2 = proposedWidthM * heightM;
    alternatives.push({
      key: 'dimensions',
      type: 'dimensions',
      available: true,
      label: 'A · Mantener jugadores',
      dimensionsM: { widthM: proposedWidthM, heightM },
      fieldPlayerCount: profile.fieldPlayerCount,
      goalkeeperCount: profile.goalkeeperCount,
      participantCount: totalParticipants,
      areaPerFieldPlayerM2: proposalAreaM2 / profile.fieldPlayerCount,
      format: currentFormat,
      requiresRepositioning: !fitsAtCurrentPosition,
    });
  } else {
    alternatives.push({
      key: 'dimensions',
      type: 'dimensions',
      available: false,
      label: 'A · Mantener jugadores',
      reason: 'Las dimensiones necesarias no caben dentro de los límites del terreno con esta orientación.',
    });
  }

  const maximumFieldPlayers = reference.comparator === 'more-than'
    ? Math.ceil(profile.spaceAreaM2 / reference.reference) - 1
    : Math.floor(profile.spaceAreaM2 / reference.reference);
  const minimumPlayersPerTeam = profile.goalkeeperCount ? 4 : 3;
  const maximumPlayersPerTeam = profile.goalkeeperCount ? 9 : 10;
  const boundedFieldPlayers = Math.min(
    maximumFieldPlayers,
    profile.fieldPlayerCount,
    maximumPlayersPerTeam * 2,
  );
  const proposedFieldPlayers = Math.floor(boundedFieldPlayers / 2) * 2;
  if (proposedFieldPlayers >= minimumPlayersPerTeam * 2 &&
      proposedFieldPlayers < profile.fieldPlayerCount) {
    const playersPerTeam = proposedFieldPlayers / 2;
    alternatives.push({
      key: 'players',
      type: 'players',
      available: true,
      label: 'B · Mantener dimensiones',
      dimensionsM: { widthM, heightM },
      fieldPlayerCount: proposedFieldPlayers,
      fieldPlayersPerTeam: [playersPerTeam, playersPerTeam],
      goalkeeperCount: profile.goalkeeperCount,
      participantCount: proposedFieldPlayers + profile.goalkeeperCount,
      areaPerFieldPlayerM2: profile.spaceAreaM2 / proposedFieldPlayers,
      format: `${playersPerTeam} contra ${playersPerTeam}${goalkeeperFormat}`,
    });
  } else {
    alternatives.push({
      key: 'players',
      type: 'players',
      available: false,
      label: 'B · Mantener dimensiones',
      reason: profile.goalkeeperCount
        ? 'Para alcanzar la referencia habría que salir del número equilibrado de jugadores de campo admitido para este formato con porteros.'
        : 'Para alcanzar la referencia habría que salir del número equilibrado de jugadores de campo admitido para este formato.',
    });
  }

  const recommendation = goal.key === 'high-speed'
    ? 'Para favorecer posibles recorridos a alta velocidad, puedes ampliar el espacio o reducir jugadores. La orientación y las reglas también influyen; la referencia espacial no garantiza esa exposición.'
    : 'Para favorecer posibles carreras de sprint, considera recorridos largos y reglas que permitan acelerarlos. La superficie no garantiza exposición real.';
  const proposalMessage = alternatives.some(({ available }) => available)
    ? `Comparación espacial orientativa con la referencia de ${reference.comparator === 'more-than' ? 'más de ' : 'aprox. '}${formatTrainingTaskMetricValue(reference.reference, 0, locale)} m² por jugador de campo.`
    : goal.key === 'sprint'
      ? 'No hay una alternativa equilibrada viable en este terreno para alcanzar la referencia; considera tareas complementarias específicas de sprint.'
      : 'No hay una alternativa equilibrada viable en este terreno para alcanzar la referencia espacial.';
  return {
    ...view,
    recommendation,
    proposal: {
      type: 'spatial-alternatives',
      reference: {
        valueM2PerFieldPlayer: reference.reference,
        comparator: reference.comparator,
      },
      current: {
        dimensionsM: { widthM, heightM },
        fieldPlayerCount: profile.fieldPlayerCount,
        goalkeeperCount: profile.goalkeeperCount,
        participantCount: totalParticipants,
        areaPerFieldPlayerM2: profile.areaPerFieldPlayer,
        format: currentFormat,
      },
      alternatives,
      message: proposalMessage,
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
