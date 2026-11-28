import assert from 'node:assert/strict';
import { fitTrainingTaskPrintSheets } from './trainingTaskPrintLayout.js';

globalThis.getComputedStyle = (node) => ({ paddingTop: '0', paddingRight: '0', paddingBottom: '0', paddingLeft: '0',
  transform: 'none', display: node?.hidden ? 'none' : 'block' });
const sheet = (fits, name, structuralRight = 1000) => {
  const panel = { scrollHeight: fits ? 100 : 900, clientHeight: 700, scrollWidth: 900, clientWidth: 900,
    classList: { contains: (value) => value === 'task-export-main' } };
  const structural = { ...panel, tagName: 'DIV', id: '', classList: { contains: (value) => value === 'task-export-main',
    [Symbol.iterator]: function* iterator() { yield 'task-export-main'; } }, matches: () => false,
    getBoundingClientRect: () => ({ x: 0, y: 0, left: 0, top: 0, right: structuralRight, bottom: 700,
      width: structuralRight, height: 700 }), parentElement: null };
  return { dataset: { taskId: name.toLowerCase(), taskName: name }, clientWidth: 1000, scrollWidth: 1000,
    clientHeight: 700, scrollHeight: 700,
    getBoundingClientRect: () => ({ x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 700, width: 1000, height: 700 }),
    querySelector: () => null,
    querySelectorAll(selector) {
      if (selector.startsWith(':scope')) return [structural];
      if (selector === '.task-export-main, .task-export-content, .task-export-visual') return [panel];
      return [];
    } };
};

const normal = sheet(true, 'Normal');
assert.deepEqual(fitTrainingTaskPrintSheets([normal]), { sheets: 1, continuations: 0 });
assert.equal(normal.dataset.density, undefined);
const hiddenFooter = sheet(true, 'Pie vacío');
hiddenFooter.getBoundingClientRect = () => ({ x: -20000, y: 0, left: -20000, top: 0, right: -19000,
  bottom: 700, width: 1000, height: 700 });
const originalQuery = hiddenFooter.querySelectorAll.bind(hiddenFooter);
hiddenFooter.querySelectorAll = (selector) => selector.startsWith(':scope') ? [{ hidden: true, tagName: 'FOOTER', id: '',
  classList: { contains: (value) => value === 'task-export-footer', [Symbol.iterator]: function* iterator() { yield 'task-export-footer'; } },
  matches: () => false, scrollWidth: 0, clientWidth: 0, scrollHeight: 0, clientHeight: 0,
  getBoundingClientRect: () => ({ x: 0, y: 0, left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }),
  parentElement: null }] : originalQuery(selector);
assert.deepEqual(fitTrainingTaskPrintSheets([hiddenFooter]), { sheets: 1, continuations: 0 },
  'un pie vacío en display:none no se compara con la hoja desplazada fuera de pantalla');
const extensive = sheet(false, 'Excepcionalmente extensa');
assert.throws(() => fitTrainingTaskPrintSheets([extensive]),
  /Excepcionalmente extensa.*una sola hoja A4 horizontal.*zona principal/);
assert.equal(extensive.dataset.density, 'compact', 'solo se reduce hasta el límite legible de 9 pt');
assert.throws(() => fitTrainingTaskPrintSheets([sheet(true, 'Fuera', 1005)]), /zona principal exterior a los márgenes.*right 5px/,
  'un contenedor estructural realmente exterior continúa bloqueado con su geometría');

console.log('training task print capacity tests passed');
