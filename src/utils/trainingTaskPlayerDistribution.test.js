import assert from 'node:assert/strict';
import {
  createTrainingTaskPlayerDistribution,
  formatTrainingTaskPlayerDistribution,
  getTrainingTaskParticipantTotal,
  normalizeTrainingTaskPlayerDistribution,
  parseLegacyTrainingTaskPlayerDistribution,
  serializeTrainingTaskPlayerDistribution,
  trainingTaskDistributionMatches,
  validateTrainingTaskPlayerDistribution,
} from './trainingTaskPlayerDistribution.js';

const equalTeams = { version: 1, teams: [6, 6], jokers: 1, goalkeepers: 2 };
assert.equal(formatTrainingTaskPlayerDistribution(equalTeams), '6vs6 +1C +2P');
assert.equal(getTrainingTaskParticipantTotal(equalTeams), 15, 'los porteros se suman una sola vez y separados del campo');
assert.equal(formatTrainingTaskPlayerDistribution({ version: 1, teams: [4, 4, 4], jokers: 0, goalkeepers: 0 }), '4vs4vs4');
assert.equal(formatTrainingTaskPlayerDistribution({ version: 1, teams: [5, 7], jokers: 2, goalkeepers: 0 }), '5vs7 +2C');
assert.deepEqual(parseLegacyTrainingTaskPlayerDistribution('6vs6 +1C +2P'), equalTeams);
assert.deepEqual(parseLegacyTrainingTaskPlayerDistribution('4vs4vs4'), { version: 1, teams: [4, 4, 4], jokers: 0, goalkeepers: 0 });
assert.equal(parseLegacyTrainingTaskPlayerDistribution('4v4+3'), null, 'un formato ambiguo no se convierte');
assert.equal(parseLegacyTrainingTaskPlayerDistribution('8-12 jugadores'), null, 'un rango legacy no se interpreta como equipos');
assert.equal(validateTrainingTaskPlayerDistribution({ ...equalTeams, teams: [6, -1] }).length > 0, true);
assert.equal(validateTrainingTaskPlayerDistribution({ ...equalTeams, jokers: 1.5 }).length > 0, true);
assert.deepEqual(serializeTrainingTaskPlayerDistribution({ ...equalTeams, teams: ['6', '6'], jokers: '1', goalkeepers: '2' }), equalTeams);
assert.equal(normalizeTrainingTaskPlayerDistribution({ version: 2, teams: [6, 6], jokers: 0, goalkeepers: 0 }), null);
assert.equal(trainingTaskDistributionMatches(equalTeams, { teamCount: '2', teamPlayers: '6,6', jokers: '1', goalkeepers: '2' }), true);
assert.equal(trainingTaskDistributionMatches(equalTeams, { teamPlayers: '6,1' }), false, 'no hay coincidencias parciales de texto');
assert.equal(trainingTaskDistributionMatches(null, { goalkeepers: '0' }), false, 'los filtros estructurados no inventan datos legacy');
assert.equal(trainingTaskDistributionMatches(equalTeams, { teamCount: '2.5' }), false, 'un filtro incoherente no abre la búsqueda');
assert.deepEqual(createTrainingTaskPlayerDistribution().teams, ['', '']);

console.log('trainingTaskPlayerDistribution.test.js OK');
