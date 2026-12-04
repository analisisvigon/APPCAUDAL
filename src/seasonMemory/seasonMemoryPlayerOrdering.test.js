import assert from 'node:assert/strict';
import { orderSeasonMemoryPlayers } from './seasonMemoryPlayerOrdering.js';

const rows = [
  { globalPlayerId: 'n', primaryNaturalPosition: '', number: 1, shirtName: 'Sin posición' },
  { globalPlayerId: 'f', primaryNaturalPosition: 'forward', primarySpecificPosition: 'centre_forward', number: 9, shirtName: 'Nueve' },
  { globalPlayerId: 'g', primaryNaturalPosition: 'goalkeeper', primarySpecificPosition: 'goalkeeper', number: 1, shirtName: 'Portero' },
  { globalPlayerId: 'd', primaryNaturalPosition: 'defender', primarySpecificPosition: 'centre_back', number: 4, shirtName: 'Central' },
  { globalPlayerId: 'm', primaryNaturalPosition: 'midfielder', primarySpecificPosition: 'central_midfield', number: '', shirtName: 'Medio' },
];
assert.deepEqual(orderSeasonMemoryPlayers(rows).map((row) => row.globalPlayerId), ['g', 'd', 'm', 'f', 'n']);
console.log('seasonMemoryPlayerOrdering: líneas, posiciones, dorsales y sin posición OK');
