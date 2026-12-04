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
const realOrderingRows = [
  { globalPlayerId: 'moez', primaryNaturalPosition: 'defender', primarySpecificPosition: 'right_back', number: 2, shirtName: 'MOEZ' },
  { globalPlayerId: 'titi', primaryNaturalPosition: 'defender', primarySpecificPosition: 'right_back', number: 3, shirtName: 'TITI' },
  { globalPlayerId: 'ayoub', primaryNaturalPosition: 'defender', primarySpecificPosition: 'right_back', number: 4, shirtName: 'AYOUB' },
  { globalPlayerId: 'grezey', primaryNaturalPosition: 'defender', primarySpecificPosition: 'left_back', number: 5, shirtName: 'GREZEY' },
  { globalPlayerId: 'shika', primaryNaturalPosition: 'defender', primarySpecificPosition: 'left_back', number: 6, shirtName: 'SHIKA' },
  { globalPlayerId: 'central-right', primaryNaturalPosition: 'defender', primarySpecificPosition: 'right_centre_back', number: 7, shirtName: 'CENTRAL DERECHO' },
  { globalPlayerId: 'sufyan', primaryNaturalPosition: 'defender', primarySpecificPosition: 'left_centre_back', number: 1, shirtName: 'SUFYAN' },
  { globalPlayerId: 'no-number', primaryNaturalPosition: 'defender', primarySpecificPosition: 'right_back', number: null, shirtName: 'SIN DORSAL' },
];
assert.deepEqual(orderSeasonMemoryPlayers(realOrderingRows).map((row) => row.globalPlayerId), ['moez', 'titi', 'ayoub', 'no-number', 'grezey', 'shika', 'central-right', 'sufyan'], 'posición específica, dorsal ascendente y sin dorsal al final');
console.log('seasonMemoryPlayerOrdering: líneas, posiciones, dorsales y sin posición OK');
