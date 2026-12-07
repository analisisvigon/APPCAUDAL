import assert from 'node:assert/strict';
import { assertPlannedSessionPrintFits, plannedSessionPrintIssues } from './plannedSessionPrintLayout.js';

globalThis.getComputedStyle = () => ({ paddingBottom: '0', paddingRight: '0' });
const makeSheet = (overflow = false, nodes = []) => ({
  clientHeight: 700, scrollHeight: overflow ? 7010 : 700,
  clientWidth: 1000, scrollWidth: 1000,
  getBoundingClientRect: () => ({ right: 1000, bottom: 700 }),
  querySelectorAll: (selector = '') => selector.includes('.planned-distribution-field')
    ? nodes : [],
});
const documentNode = (sheets) => ({ dataset: { sessionDate: '28/11/2026' },
  querySelectorAll: () => sheets });
const root = (documents) => ({ matches: () => false, querySelectorAll: () => documents });

const valid = root([documentNode([makeSheet(), makeSheet()])]);
assert.deepEqual(plannedSessionPrintIssues(valid), []);
assert.equal(assertPlannedSessionPrintFits(valid), true);
assert.throws(() => assertPlannedSessionPrintFits(root([documentNode([makeSheet(), makeSheet(), makeSheet()])])),
  /máximo de dos hojas/);
assert.throws(() => assertPlannedSessionPrintFits(root([documentNode([makeSheet(true)])])),
  /no cabe completa y legible.*Bloque que desborda: composición de la hoja/);

const distributionNode = ({ outside = false } = {}) => ({
  clientHeight: 1, scrollHeight: 27, clientWidth: 700, scrollWidth: 700,
  classList: { contains: () => false },
  matches: (selector) => selector.includes('.planned-distribution-field'),
  closest: () => null,
  getBoundingClientRect: () => ({ right: outside ? 1100 : 900, bottom: outside ? 730 : 650 }),
});
assert.deepEqual(plannedSessionPrintIssues(root([documentNode([makeSheet(false, [distributionNode()])])])), [],
  'el scroll interno de una zona/etiqueta de distribución no debe bloquear la impresión');
assert.equal(plannedSessionPrintIssues(root([documentNode([makeSheet(false, [distributionNode({ outside: true })])])])).length, 1,
  'un campo de distribución que sale del A4 sí debe bloquear la impresión');

console.log('planned session print capacity tests passed');
