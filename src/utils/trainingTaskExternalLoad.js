import { getTrainingTaskTypeDefinition, TRAINING_TASK_TYPES } from './trainingTasks.js';

const INCOMPATIBLE_ACTIVITY_RULES = /\b(?:ruedas?\s+de\s+pase|analitic[oa]s?|(?:actividad(?:es)?|juegos?|tareas?)\s+libres?)\b/;

export const TRAINING_TASK_EXTERNAL_LOAD_MODEL = Object.freeze({
  version: 'Modelo PF V1 — adaptación de Sangnier et al.',
  citation: 'Sangnier et al. (2018/2019). Planning training workload in football using small-sided games density.',
  doi: 'https://doi.org/10.1519/JSC.0000000000002598',
  requiredStageKey: 'senior',
  compatibleFormats: Object.freeze([
    'possession-without-goalkeepers',
    'reduced-game-without-goalkeepers',
    'reduced-game-with-goalkeepers',
  ]),
  compatibleTaskTypes: Object.freeze(['possession_games', 'small_sided_games']),
  participantDenominator: 'Todos los participantes en juego contabilizados dentro del espacio, incluidos los porteros.',
  densityRangeM2PerParticipant: Object.freeze({ minimum: 7, maximum: 319 }),
  referenceSequenceMinutes: 8,
  recoveryIncluded: false,
  metrics: Object.freeze([
    Object.freeze({
      key: 'total-distance',
      label: 'Distancia total',
      equation: '19.243 × ln(X) − 5.029',
      rateUnit: 'm/min/jugador',
      cumulativeUnit: 'm/jugador',
      rSquared: 0.873,
      calculate: (x) => 19.243 * Math.log(x) - 5.029,
    }),
    Object.freeze({
      key: 'metabolic-power-distance',
      label: 'Distancia a potencia metabólica >20 W/kg',
      equation: '7.0421 × ln(X) − 15.255',
      rateUnit: 'm/min/jugador',
      cumulativeUnit: 'm/jugador',
      rSquared: 0.867,
      calculate: (x) => 7.0421 * Math.log(x) - 15.255,
    }),
    Object.freeze({
      key: 'distance-over-21-kmh',
      label: 'Distancia a más de 21 km/h',
      equation: '0.018 × X − 0.844',
      rateUnit: 'm/min/jugador',
      cumulativeUnit: 'm/jugador',
      rSquared: 0.867,
      calculate: (x) => 0.018 * x - 0.844,
    }),
    Object.freeze({
      key: 'efforts-over-21-kmh',
      label: 'N.º de esfuerzos a más de 21 km/h',
      equation: '0.001 × X − 0.046',
      rateUnit: 'n.º/min/jugador',
      cumulativeUnit: 'n.º/jugador',
      rSquared: 0.899,
      calculate: (x) => 0.001 * x - 0.046,
    }),
    Object.freeze({
      key: 'acceleration-distance',
      label: 'Distancia en aceleraciones >+2 m/s²',
      equation: '1.321 × ln(X) − 0.629',
      rateUnit: 'm/min/jugador',
      cumulativeUnit: 'm/jugador',
      rSquared: 0.515,
      calculate: (x) => 1.321 * Math.log(x) - 0.629,
    }),
    Object.freeze({
      key: 'accelerations-over-3',
      label: 'N.º de aceleraciones >+3 m/s²',
      equation: '0.212 × ln(X) − 0.230',
      rateUnit: 'n.º/min/jugador',
      cumulativeUnit: 'n.º/jugador',
      rSquared: 0.562,
      calculate: (x) => 0.212 * Math.log(x) - 0.230,
    }),
    Object.freeze({
      key: 'deceleration-distance',
      label: 'Distancia en desaceleraciones <−2 m/s²',
      equation: '1.157 × ln(X) − 0.418',
      rateUnit: 'm/min/jugador',
      cumulativeUnit: 'm/jugador',
      rSquared: 0.469,
      calculate: (x) => 1.157 * Math.log(x) - 0.418,
    }),
    Object.freeze({
      key: 'decelerations-over-3',
      label: 'N.º de desaceleraciones <−3 m/s²',
      equation: '0.1041 × ln(X) − 0.096',
      rateUnit: 'n.º/min/jugador',
      cumulativeUnit: 'n.º/jugador',
      rSquared: 0.347,
      calculate: (x) => 0.1041 * Math.log(x) - 0.096,
    }),
  ]),
});

const SUPPORTED_FORMATS = new Set(TRAINING_TASK_EXTERNAL_LOAD_MODEL.compatibleFormats);
const SUPPORTED_TASK_TYPES = new Set(TRAINING_TASK_EXTERNAL_LOAD_MODEL.compatibleTaskTypes);
const KNOWN_TASK_TYPES = new Set(TRAINING_TASK_TYPES.map(({ key }) => key));

const makeUnavailableMetrics = (status) => TRAINING_TASK_EXTERNAL_LOAD_MODEL.metrics.map((metric) => ({
  key: metric.key,
  label: metric.label,
  rateUnit: metric.rateUnit,
  cumulativeUnit: metric.cumulativeUnit,
  perMinuteEstimate: null,
  perPlayerEstimate: null,
  status,
}));

const getPositiveFiniteNumber = (value) => {
  if (value === '' || value === null || value === undefined) return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? numeric : null;
};

const getWorkTime = (seriesCount, minutesPerSeries) => {
  const hasTimeInput = (value) => value !== '' && value !== null && value !== undefined;
  const hasTemporalInput = hasTimeInput(seriesCount) || hasTimeInput(minutesPerSeries);
  const parsePositiveInteger = (value) => {
    if (value === '' || value === null || value === undefined) return null;
    const numeric = Number(value);
    return Number.isSafeInteger(numeric) && numeric > 0 ? numeric : null;
  };
  const series = parsePositiveInteger(seriesCount);
  const minutes = parsePositiveInteger(minutesPerSeries);
  const totalMinutes = series !== null && minutes !== null ? series * minutes : null;
  const validTotal = Number.isSafeInteger(totalMinutes) && totalMinutes > 0;

  return {
    seriesCount: series,
    minutesPerSeries: minutes,
    totalWorkMinutes: validTotal ? totalMinutes : null,
    hasTemporalInput,
    temporalBasis: !validTotal
      ? 'per-minute-only'
      : minutes === TRAINING_TASK_EXTERNAL_LOAD_MODEL.referenceSequenceMinutes
        ? 'eight-minute-series'
        : 'temporal-extrapolation',
  };
};

const getExplicitIncompatibility = ({ profile, taskType, exerciseRules }) => {
  const taskTypeKey = getTrainingTaskTypeDefinition(taskType).key;
  if (taskTypeKey && KNOWN_TASK_TYPES.has(taskTypeKey) && !SUPPORTED_TASK_TYPES.has(taskTypeKey)) {
    return 'El tipo de tarea seleccionado no es uno de los juegos reducidos o posesiones contemplados por el modelo.';
  }
  const normalizedRules = String(exerciseRules || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (INCOMPATIBLE_ACTIVITY_RULES.test(normalizedRules)) {
    return 'Las reglas identifican una rueda de pase, ejercicio analítico o actividad/juego libre; no se aplican estas ecuaciones.';
  }
  if (profile?.rulesIncompatible) {
    return 'Las reglas incluyen comodines, superioridades, restricciones u otra condición incompatible con el modelo.';
  }
  if (Number(profile?.neutralCount) > 0) {
    return 'La tarea incluye comodines u otros participantes neutrales no contemplados por el modelo.';
  }

  const teamCount = Number.isSafeInteger(profile?.teamCount) ? profile.teamCount : null;
  if (teamCount === 1 || teamCount > 2) {
    return 'La composición muestra un número de equipos incompatible con los formatos estudiados.';
  }
  const teamCounts = Array.isArray(profile?.fieldTeamCounts) ? profile.fieldTeamCounts : [];
  if (teamCount === 2 && teamCounts.length === 2) {
    if (teamCounts[0] !== teamCounts[1]) {
      return 'La distribución de jugadores de campo entre equipos es desigual y no corresponde al formato compatible.';
    }
    const hasGoalkeepers = Number(profile.goalkeeperCount) > 0;
    const minimumPerTeam = hasGoalkeepers ? 4 : 3;
    const maximumPerTeam = hasGoalkeepers ? 9 : 10;
    if (teamCounts[0] < minimumPerTeam || teamCounts[0] > maximumPerTeam) {
      return 'El número de jugadores por equipo queda fuera de los formatos admitidos por el modelo.';
    }
  }
  if (Number(profile?.goalkeeperCount) > 0 && !SUPPORTED_FORMATS.has(profile?.format)) {
    return 'La disposición de porteros no coincide con un formato compatible reconocido.';
  }
  return '';
};

export const calculateTrainingTaskExternalLoadMetrics = ({
  surfacePerParticipantM2,
  totalWorkMinutes = null,
} = {}) => {
  const surface = Number(surfacePerParticipantM2);
  const { minimum, maximum } = TRAINING_TASK_EXTERNAL_LOAD_MODEL.densityRangeM2PerParticipant;
  if (!Number.isFinite(surface) || surface <= 0) {
    return { status: 'invalid-input', metrics: makeUnavailableMetrics('not-estimable') };
  }
  if (surface < minimum || surface > maximum) {
    return { status: 'outside-range', metrics: makeUnavailableMetrics('outside-range') };
  }

  const validWorkTime = Number.isSafeInteger(totalWorkMinutes) && totalWorkMinutes > 0
    ? totalWorkMinutes : null;
  const metrics = TRAINING_TASK_EXTERNAL_LOAD_MODEL.metrics.map((metric) => {
    const rate = metric.calculate(surface);
    if (!Number.isFinite(rate) || rate < 0) {
      return {
        key: metric.key,
        label: metric.label,
        rateUnit: metric.rateUnit,
        cumulativeUnit: metric.cumulativeUnit,
        perMinuteEstimate: null,
        perPlayerEstimate: null,
        status: 'not-estimable',
      };
    }

    const cumulative = validWorkTime === null ? null : rate * validWorkTime;
    const validCumulative = cumulative === null || Number.isFinite(cumulative) && cumulative >= 0;
    return {
      key: metric.key,
      label: metric.label,
      rateUnit: metric.rateUnit,
      cumulativeUnit: metric.cumulativeUnit,
      perMinuteEstimate: rate,
      perPlayerEstimate: validCumulative ? cumulative : null,
      status: validCumulative ? 'estimated' : 'not-estimable',
    };
  });
  return {
    status: 'estimated',
    surfacePerParticipantM2: surface,
    totalWorkMinutes: validWorkTime,
    metrics,
  };
};

export const getTrainingTaskExternalLoadAssessment = ({
  profile = null,
  taskType = '',
  stageKeys = [],
  exerciseRules = '',
  widthM = null,
  lengthM = null,
  seriesCount = null,
  minutesPerSeries = null,
} = {}) => {
  const width = getPositiveFiniteNumber(widthM);
  const length = getPositiveFiniteNumber(lengthM);
  const area = getPositiveFiniteNumber(profile?.spaceAreaM2);
  const participantCount = Number.isSafeInteger(profile?.playerCount) && profile.playerCount >= 0
    ? profile.playerCount : null;
  const surfacePerParticipantM2 = area !== null && participantCount > 0
    ? area / participantCount : null;
  const time = getWorkTime(seriesCount, minutesPerSeries);
  const base = {
    dimensions: width !== null && length !== null ? { widthM: width, lengthM: length } : null,
    spaceAreaM2: area,
    participantCount,
    surfacePerParticipantM2: Number.isFinite(surfacePerParticipantM2) ? surfacePerParticipantM2 : null,
    ...time,
    metrics: makeUnavailableMetrics('not-applicable'),
  };

  if (!Array.isArray(stageKeys) || stageKeys.length !== 1 ||
      stageKeys[0] !== TRAINING_TASK_EXTERNAL_LOAD_MODEL.requiredStageKey) {
    return {
      ...base,
      status: 'incompatible',
      message: 'El modelo solo se considera para tareas marcadas exclusivamente como sénior; no confirma por sí solo la categoría profesional.',
    };
  }
  if (participantCount === 0) {
    return {
      ...base,
      status: 'insufficient-data',
      message: 'Se necesitan participantes contabilizados dentro del espacio.',
      metrics: makeUnavailableMetrics('not-estimable'),
    };
  }
  const incompatibilityMessage = getExplicitIncompatibility({ profile, taskType, exerciseRules });
  if (incompatibilityMessage) {
    return {
      ...base,
      status: 'incompatible',
      message: incompatibilityMessage,
    };
  }
  if (width === null || length === null || area === null) {
    return {
      ...base,
      status: 'insufficient-data',
      message: 'No hay dimensiones métricas válidas del espacio seleccionado.',
      metrics: makeUnavailableMetrics('not-estimable'),
    };
  }
  if (participantCount === null) {
    return {
      ...base,
      status: 'insufficient-data',
      message: 'Se necesitan participantes contabilizados dentro del espacio.',
      metrics: makeUnavailableMetrics('not-estimable'),
    };
  }
  if (!Number.isFinite(surfacePerParticipantM2) || surfacePerParticipantM2 <= 0) {
    return {
      ...base,
      status: 'insufficient-data',
      message: 'No se puede calcular una superficie relativa válida.',
      metrics: makeUnavailableMetrics('not-estimable'),
    };
  }

  const calculation = calculateTrainingTaskExternalLoadMetrics({
    surfacePerParticipantM2,
    totalWorkMinutes: time.totalWorkMinutes,
  });
  if (calculation.status === 'outside-range') {
    return {
      ...base,
      status: 'outside-range',
      message: `La superficie relativa queda fuera del intervalo estudiado (${TRAINING_TASK_EXTERNAL_LOAD_MODEL.densityRangeM2PerParticipant.minimum}–${TRAINING_TASK_EXTERNAL_LOAD_MODEL.densityRangeM2PerParticipant.maximum} m² por participante).`,
      metrics: calculation.metrics,
    };
  }
  if (calculation.status !== 'estimated') {
    return {
      ...base,
      status: 'insufficient-data',
      message: 'No se puede calcular una estimación con estos datos.',
      metrics: makeUnavailableMetrics('not-estimable'),
    };
  }

  const taskTypeKey = getTrainingTaskTypeDefinition(taskType).key;
  const compatible = Boolean(
    profile?.referencesApplicable &&
    profile.rulesConfirmed &&
    SUPPORTED_FORMATS.has(profile.format) &&
    SUPPORTED_TASK_TYPES.has(taskTypeKey)
  );
  return {
    ...base,
    status: compatible ? 'compatible' : 'unconfirmed',
    simulationAvailable: !compatible,
    message: compatible
      ? 'Formato y categoría compatibles con los criterios automáticos de esta versión del modelo.'
      : !profile?.rulesProvided
        ? 'Faltan reglas para confirmar la aplicabilidad científica; puedes consultar una simulación matemática.'
        : !profile?.format
          ? 'El formato no queda identificado con los datos actuales; puedes consultar una simulación matemática.'
          : 'La aplicabilidad científica no queda confirmada para todos los criterios; puedes consultar una simulación matemática.',
    metrics: calculation.metrics,
  };
};
