import assert from 'node:assert/strict';
import { assertPlannedSessionPrintFits, plannedSessionPrintIssues, plannedSessionPrintReport } from './plannedSessionPrintLayout.js';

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

const objective = {
  localName: 'p', getAttribute: () => 'planned-print-task-objectives', getBoundingClientRect: () => ({ height: 24, bottom: 824, right: 410 }),
  clientHeight: 24, scrollHeight: 36, clientWidth: 150, scrollWidth: 150,
  matches: selector => selector === '.planned-print-task-objectives',
  closest: selector => selector === '[data-print-task-id]' ? { dataset: { printTaskId: 'obj' } } : null,
};
const sheet = {
  children: [], clientHeight: 800, scrollHeight: 810, clientWidth: 1000, scrollWidth: 1000,
  getBoundingClientRect: () => ({ top: 0, bottom: 800, right: 1000 }),
  querySelectorAll: selector => selector.includes('.planned-print-task-objectives') ? [objective] : [],
};
const measured = documentNode([sheet]);
const measuredRoot = { querySelectorAll: selector => selector === 'img' ? [{ complete: false }] : [measured] };
const report = plannedSessionPrintReport(measuredRoot);
assert.equal(report.pendingImages, 1);
assert.equal(report.normal.measurements[0].availablePx, 800);
assert.equal(report.compact.measurements[0].excessPx, 24);
assert.equal(report.compact.measurements[0].blockers[0].internalOverflowPx.y, 12);
assert.equal(report.compact.measurements[0].blockers[0].taskId, 'obj');
assert.equal(measured.dataset.density, undefined, 'la comparación restaura el estado visual');

console.log('planned session print capacity tests passed');
