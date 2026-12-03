import assert from 'node:assert/strict';
import { planPlannedSessionPrintSheets } from './plannedSessionSheetPages.js';
import { getPlannedSessionPrintLinks } from './plannedSessionPrintLinks.js';

const exercise = (id, phase, items = 1) => ({ id, phase, duration: '12', items: Array.from({ length: items }, (_, index) => ({
  id: `${id}-${index}`, kind: 'free', title: `Tarea ${index}`, description: 'Desarrollo',
})) });
const ids = (pages) => pages.flatMap((page) => [...(page.activation ? [page.activation] : []), ...(page.slots || [])])
  .map((slot) => slot.id);

const normal = [exercise('a', 'activation'), ...Array.from({ length: 4 }, (_, i) => exercise(`m${i}`, 'main'))];
const normalPages = planPlannedSessionPrintSheets(normal);
assert.equal(normalPages.length, 2, 'una activación y cuatro ejercicios normales requieren dos hojas');
assert.equal(normalPages[1].slots.length, 4);
assert.deepEqual(ids(normalPages), normal.map((slot) => slot.id));

const mixed = [exercise('a', 'activation'), exercise('m1', 'main', 2), exercise('m2', 'main'), exercise('c', 'cooldown')];
const mixedPages = planPlannedSessionPrintSheets(mixed);
assert.equal(mixedPages.length, 2, 'una tarea doble y dos sencillas caben en la segunda hoja');
assert.deepEqual(ids(mixedPages), mixed.map((slot) => slot.id), 'no se pierde ni duplica ningún ejercicio');

const dualActivation = [exercise('a', 'activation', 2), exercise('m', 'main')];
const dualPages = planPlannedSessionPrintSheets(dualActivation);
assert.equal(dualPages.length, 2, 'una activación doble se integra con la parte principal');
assert.equal(dualPages[0].activation, null);
assert.deepEqual(ids(dualPages), dualActivation.map((slot) => slot.id));

assert.equal(planPlannedSessionPrintSheets([exercise('a', 'activation')]).length, 1,
  'no se crea una segunda hoja vacía');
assert.equal(planPlannedSessionPrintSheets([exercise('m', 'main')]).length, 1,
  'una única actividad breve de cualquier fase aprovecha la primera hoja');
assert.equal(planPlannedSessionPrintSheets([]).length, 1, 'la sesión vacía no genera hojas sobrantes');
assert.deepEqual(getPlannedSessionPrintLinks({ kind: 'free', url: 'https://youtu.be/AbCdEf12345' }),
  [{ url: 'https://youtu.be/AbCdEf12345', kind: 'video', title: '' }]);
assert.deepEqual(getPlannedSessionPrintLinks({ kind: 'free', url: 'http://example.test/video' }), []);
assert.deepEqual(getPlannedSessionPrintLinks({ kind: 'free', url: 'javascript:alert(1)' }), []);
const libraryLinks = getPlannedSessionPrintLinks({ kind: 'library_task', snapshot: { media: [
  { kind: 'video', source: 'url', original_url: 'https://youtu.be/OneTwoThree1', title: 'Vídeo 1' },
  { kind: 'link', source: 'url', original_url: 'https://video.example.test/apoyo' },
  { kind: 'image', source: 'url', original_url: 'https://example.test/image.png' },
  { kind: 'video', source: 'url', original_url: 'https://youtu.be/OneTwoThree1' },
] } });
assert.deepEqual(libraryLinks.map((link) => link.url),
  ['https://youtu.be/OneTwoThree1', 'https://video.example.test/apoyo']);
const localLibraryLinks = getPlannedSessionPrintLinks({ kind: 'library_task',
  working: { video_url: 'https://youtu.be/LocalVideo01' }, snapshot: { media: [
    { kind: 'video', source: 'url', original_url: 'https://youtu.be/OneTwoThree1' },
    { kind: 'video', source: 'url', original_url: 'https://video.example.test/secondary' },
  ] } });
assert.deepEqual(localLibraryLinks.map((link) => link.url),
  ['https://youtu.be/LocalVideo01', 'https://video.example.test/secondary']);
assert.deepEqual(getPlannedSessionPrintLinks({ kind: 'library_task', working: { video_url: null }, snapshot: { media: [
    { kind: 'video', source: 'url', original_url: 'https://youtu.be/OneTwoThree1' },
  ] } }), [], 'el borrado local no reserva espacio ni recupera el vídeo heredado');
const excess = [...normal, exercise('m4', 'main')];
assert.equal(planPlannedSessionPrintSheets(excess).length, 2,
  'el plan nunca crea una tercera hoja; el DOM decide si las dos hojas resultan legibles');
assert.deepEqual(ids(planPlannedSessionPrintSheets(excess)), excess.map((slot) => slot.id));
const detailed = exercise('detailed', 'activation');
detailed.items = [{ id: 'copy-1', kind: 'library_task', snapshot: {
  source: { description: 'Breve', exercise_rules: 'Norma larga '.repeat(150) }, working: {} },
  working: {} }];
assert.equal(planPlannedSessionPrintSheets([detailed])[0].activation, null,
  'las reglas largas se conservan en una hoja de continuación');
assert.deepEqual(ids(planPlannedSessionPrintSheets([detailed])), ['detailed']);

const materialOnlyLong = exercise('material-only-long', 'activation');
materialOnlyLong.items = [{ id: 'copy-material', kind: 'library_task', snapshot: {
  source: { description: 'Desarrollo breve', material: 'Conos, petos y balones. '.repeat(120) }, working: {} },
  working: {} }];
const materialPages = planPlannedSessionPrintSheets([
  materialOnlyLong, exercise('material-main-1', 'main'), exercise('material-main-2', 'main'),
  exercise('material-main-3', 'main'),
]);
assert.equal(materialPages[0].activation?.id, materialOnlyLong.id,
  'el material se imprime solo en cabecera y no expulsa artificialmente la activación');
assert.equal(materialPages[1].slots.length, 3,
  'cuatro ejercicios se distribuyen entre portada y segunda hoja cuando su contenido visible cabe');

console.log('planned session print pagination tests passed');
