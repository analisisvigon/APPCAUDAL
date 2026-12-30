import assert from 'node:assert/strict';
import { selectAbpDossierDiagrams } from './matchAbpDossier.js';
import { getDossierTotalPages } from './printDossierPagination.js';
import { buildSetPiecePrintPages } from './setPiecePrintModel.js';

const plays = [
  { id: 'corner', tipo: 'corner_ofensivo', orden: 1, elements: [] },
  { id: 'left-off', tipo: 'falta_lateral_ofensiva', orden: 1, titulo: 'Izquierda', elements: [] },
  { id: 'right-off', tipo: 'falta_lateral_ofensiva', orden: 2, titulo: 'Derecha', elements: [] },
  { id: 'left-def', tipo: 'falta_lateral_defensiva', orden: 1, titulo: 'Izquierda', elements: [] },
  { id: 'right-def', tipo: 'falta_lateral_defensiva', orden: 2, titulo: 'Derecha', elements: [] },
  { id: 'kickoff', tipo: 'saque_inicio_ofensivo', orden: 1, elements: [] },
];
const selected = (phase, layout = 'compact', ids = null) => selectAbpDossierDiagrams(plays, phase, layout, ids);
assert.deepEqual(selected('offensive').map((play) => play.id).sort(), ['corner', 'left-off', 'right-off']);
assert.deepEqual(selected('defensive').map((play) => play.id).sort(), ['left-def', 'right-def']);
assert.deepEqual(selected('offensive', 'selected', ['right-off']).map((play) => play.id), ['right-off']);
assert.deepEqual(selected('defensive', 'selected', null).map((play) => play.id).sort(), ['left-def', 'right-def'], 'una categoría sin selección explícita incluye todas sus jugadas');
assert.deepEqual(selected('defensive', 'selected', []).map((play) => play.id), [], 'una exclusión explícita queda vacía');
const offensive = selected('offensive');
const defensive = selected('defensive');
const pages = [
  ...buildSetPiecePrintPages(offensive),
  ...buildSetPiecePrintPages(defensive),
];
assert.deepEqual(pages.flatMap((page) => page.plays.map((play) => play.id)).sort(), ['corner', 'left-def', 'left-off', 'right-def', 'right-off']);
assert.equal(getDossierTotalPages([{ id: 'takers' }, { id: 'offensive' }, { id: 'defensive' }], { hasTakers: true, offensiveDiagrams: offensive, defensiveDiagrams: defensive }), pages.length + 1);
assert.equal(getDossierTotalPages([{ id: 'takers' }, { id: 'offensive' }, { id: 'defensive' }], { hasTakers: true, offensiveDiagrams: offensive, defensiveDiagrams: defensive, abpPrintSinglePage: true }), offensive.length + defensive.length + 1);
console.log('match ABP dossier tests passed');
