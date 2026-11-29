export const TRAINING_TASK_PLAYER_DISTRIBUTION_VERSION = 1;
export const TRAINING_TASK_PLAYER_DISTRIBUTION_MAX_TEAMS = 8;
export const TRAINING_TASK_PLAYER_DISTRIBUTION_MAX_COUNT = 99;

const integerOrNull = (value) => {
  if (value === '' || value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : null;
};

export const createTrainingTaskPlayerDistribution = () => ({
  version: TRAINING_TASK_PLAYER_DISTRIBUTION_VERSION,
  teams: ['', ''],
  jokers: 0,
  goalkeepers: 0,
});

export const normalizeTrainingTaskPlayerDistribution = (value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if (Number(value.version) !== TRAINING_TASK_PLAYER_DISTRIBUTION_VERSION || !Array.isArray(value.teams)) return null;
  const teams = value.teams.map(integerOrNull);
  const jokers = integerOrNull(value.jokers);
  const goalkeepers = integerOrNull(value.goalkeepers);
  if (teams.some((count) => count === null) || jokers === null || goalkeepers === null) return null;
  return { version: TRAINING_TASK_PLAYER_DISTRIBUTION_VERSION, teams, jokers, goalkeepers };
};

export const validateTrainingTaskPlayerDistribution = (value) => {
  if (!value) return '';
  if (!Array.isArray(value.teams) || value.teams.length < 1) return 'Añade al menos un equipo.';
  if (value.teams.length > TRAINING_TASK_PLAYER_DISTRIBUTION_MAX_TEAMS) return `No se pueden añadir más de ${TRAINING_TASK_PLAYER_DISTRIBUTION_MAX_TEAMS} equipos.`;
  for (const count of value.teams) {
    const number = integerOrNull(count);
    if (number === null || number < 1 || number > TRAINING_TASK_PLAYER_DISTRIBUTION_MAX_COUNT) {
      return 'Los jugadores de cada equipo deben ser enteros entre 1 y 99.';
    }
  }
  for (const [key, label] of [['jokers', 'comodines'], ['goalkeepers', 'porteros']]) {
    const number = integerOrNull(value[key]);
    if (number === null || number < 0 || number > TRAINING_TASK_PLAYER_DISTRIBUTION_MAX_COUNT) {
      return `El número de ${label} debe ser un entero entre 0 y 99.`;
    }
  }
  return '';
};

export const serializeTrainingTaskPlayerDistribution = (value) => {
  if (!value) return null;
  if (validateTrainingTaskPlayerDistribution(value)) return null;
  return {
    version: TRAINING_TASK_PLAYER_DISTRIBUTION_VERSION,
    teams: value.teams.map(Number),
    jokers: Number(value.jokers),
    goalkeepers: Number(value.goalkeepers),
  };
};

export const formatTrainingTaskPlayerDistribution = (value) => {
  const distribution = normalizeTrainingTaskPlayerDistribution(value);
  if (!distribution) return '';
  return [
    distribution.teams.join('vs'),
    distribution.jokers ? `+${distribution.jokers}C` : '',
    distribution.goalkeepers ? `+${distribution.goalkeepers}P` : '',
  ].filter(Boolean).join(' ');
};

export const getTrainingTaskParticipantTotal = (value) => {
  const distribution = normalizeTrainingTaskPlayerDistribution(value);
  if (!distribution) return null;
  return distribution.teams.reduce((total, count) => total + count, 0)
    + distribution.jokers + distribution.goalkeepers;
};

// Conversión deliberadamente cerrada: solo acepta formatos canónicos inequívocos.
export const parseLegacyTrainingTaskPlayerDistribution = (input) => {
  const source = String(input || '').trim();
  if (!source) return null;
  const match = source.match(/^(\d{1,2})(?:\s*vs\s*\d{1,2})+(?:\s*\+\s*(\d{1,2})\s*C)?(?:\s*\+\s*(\d{1,2})\s*P)?$/i);
  if (!match) return null;
  const teamPart = source.split('+')[0];
  const teams = teamPart.split(/\s*vs\s*/i).map(Number);
  const jokerMatch = source.match(/\+\s*(\d{1,2})\s*C/i);
  const goalkeeperMatch = source.match(/\+\s*(\d{1,2})\s*P/i);
  const candidate = {
    version: TRAINING_TASK_PLAYER_DISTRIBUTION_VERSION,
    teams,
    jokers: jokerMatch ? Number(jokerMatch[1]) : 0,
    goalkeepers: goalkeeperMatch ? Number(goalkeeperMatch[1]) : 0,
  };
  return validateTrainingTaskPlayerDistribution(candidate) ? null : candidate;
};

export const trainingTaskDistributionMatches = (value, filters = {}) => {
  const distribution = normalizeTrainingTaskPlayerDistribution(value);
  const hasStructuredFilter = ['teamCount', 'teamPlayers', 'jokers', 'goalkeepers']
    .some((key) => filters[key] !== '' && filters[key] !== null && filters[key] !== undefined);
  if (!hasStructuredFilter) return true;
  if (!distribution) return false;
  const teamCount = integerOrNull(filters.teamCount);
  const jokers = integerOrNull(filters.jokers);
  const goalkeepers = integerOrNull(filters.goalkeepers);
  const requestedTeams = String(filters.teamPlayers || '').trim()
    ? String(filters.teamPlayers).split(/[,;\s]+/).filter(Boolean).map(integerOrNull)
    : [];
  if ((filters.teamCount !== '' && teamCount === null)
    || (filters.jokers !== '' && jokers === null)
    || (filters.goalkeepers !== '' && goalkeepers === null)) return false;
  if (teamCount !== null && (teamCount < 1 || teamCount > TRAINING_TASK_PLAYER_DISTRIBUTION_MAX_TEAMS)) return false;
  if (jokers !== null && (jokers < 0 || jokers > TRAINING_TASK_PLAYER_DISTRIBUTION_MAX_COUNT)) return false;
  if (goalkeepers !== null && (goalkeepers < 0 || goalkeepers > TRAINING_TASK_PLAYER_DISTRIBUTION_MAX_COUNT)) return false;
  if (teamCount !== null && distribution.teams.length !== teamCount) return false;
  if (jokers !== null && distribution.jokers !== jokers) return false;
  if (goalkeepers !== null && distribution.goalkeepers !== goalkeepers) return false;
  if (requestedTeams.length && (requestedTeams.some((count) => count === null)
    || requestedTeams.length !== distribution.teams.length
    || requestedTeams.some((count, index) => distribution.teams[index] !== count))) return false;
  return true;
};
