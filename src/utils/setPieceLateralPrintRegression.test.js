import assert from 'node:assert/strict';
import { canonicalizeLateralSetPieceType } from './setPieceLaboratory.js';
import { buildSetPiecePrintPages } from './setPiecePrintModel.js';

const fixtures = [
  ['left-off', 'falta_lateral_ofensiva_izquierda', 'falta_lateral_ofensiva'],
  ['right-off', 'falta_lateral_ofensiva_derecha', 'falta_lateral_ofensiva'],
  ['left-def', 'falta_lateral_defensiva_izquierda', 'falta_lateral_defensiva'],
  ['right-def', 'falta_lateral_defensiva_derecha', 'falta_lateral_defensiva'],
];

assert.deepEqual(fixtures.map(([, tipo]) => canonicalizeLateralSetPieceType({ tipo })), fixtures.map(([, , canonical]) => canonical));
assert.equal(canonicalizeLateralSetPieceType({ tipo: 'wide_free_kick', categoria: 'ABP Ofensiva' }), 'falta_lateral_ofensiva');
assert.equal(canonicalizeLateralSetPieceType({ tipo: 'wide_free_kick', categoria: 'ABP Defensiva' }), 'falta_lateral_defensiva');

const diagrams = fixtures.map(([id, tipo], index) => ({
  id,
  tipo: canonicalizeLateralSetPieceType({ tipo }),
  orden: index + 1,
  titulo: `Falta lateral ${index + 1}`,
  elements: [],
}));
const pages = buildSetPiecePrintPages(diagrams, [], { singlePage: true, dorsalMode: 'numbers' });
assert.equal(pages.length, 4, 'las cuatro faltas laterales generan cuatro páginas individuales');
assert.deepEqual(pages.flatMap((page) => page.plays.map((play) => play.id)), fixtures.map(([id]) => id), 'ninguna lateral desaparece del modelo de impresión');
console.log('setPiece lateral print regression tests passed');
