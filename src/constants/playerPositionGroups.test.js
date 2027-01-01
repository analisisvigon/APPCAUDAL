import assert from 'node:assert/strict';
import { getPlayerPositionalGroupKey, groupPlayersByPositionalGroup } from './playerPositions.js';

const players = [
  { id: 'gk', primarySpecificPosition: 'goalkeeper' },
  { id: 'cb', primarySpecificPosition: 'right_centre_back', secondarySpecificPositions: ['right_back'] },
  { id: 'fb', primarySpecificPosition: 'left_back', secondarySpecificPositions: ['centre_back'] },
  { id: 'mc', primarySpecificPosition: 'central_midfield' },
  { id: 'rw', primarySpecificPosition: 'right_winger', secondarySpecificPositions: ['centre_forward'] },
  { id: 'st', primarySpecificPosition: 'second_striker' },
  { id: 'generic-defender', primaryNaturalPosition: 'defender' },
  { id: 'unknown' },
];

assert.deepEqual(players.map(getPlayerPositionalGroupKey), ['goalkeeper', 'central', 'lateral', 'midfielder', 'winger', 'forward', 'unknown', 'unknown']);
const grouped = groupPlayersByPositionalGroup(players);
assert.deepEqual(grouped.map((group) => group.key), ['goalkeeper', 'central', 'lateral', 'midfielder', 'winger', 'forward', 'unknown']);
assert.equal(grouped.flatMap((group) => group.players).length, players.length);
assert.equal(grouped.flatMap((group) => group.players).filter((player) => player.id === 'cb').length, 1);
console.log('playerPositionGroups: clasificación específica y sin duplicados OK');
