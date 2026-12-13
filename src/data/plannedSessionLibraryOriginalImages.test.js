import assert from 'node:assert/strict';
import { loadPlannedLibraryTaskImages, loadPlannedSessionLibraryImages } from './plannedSessionsStore.js';
import { plannedSessionArtwork } from '../utils/plannedSessionArtwork.js';

const makeQuery = (table, rows) => ({
  select() { return this; },
  in() { return this; },
  eq() { return this; },
  order() { return this; },
  then(resolve) { resolve({ data: rows[table] || [], error: null }); },
});

const signedCalls = [];
const tableCalls = [];
const client = {
  from(table) {
    tableCalls.push(table);
    return makeQuery(table, {
      training_tasks: [], // El origen puede haberse eliminado después del snapshot.
      training_task_media: [],
    });
  },
  storage: { from(bucket) {
    assert.equal(bucket, 'training-task-files');
    return { async createSignedUrl(path) {
      signedCalls.push(path);
      return { data: { signedUrl: `signed:${path}` }, error: null };
    } };
  } },
};

const images = await loadPlannedLibraryTaskImages(client, ['task-1'], {
  'task-1': [{ id: 'media-1', kind: 'image', source: 'upload',
    storage_path: 'club/task/author/media-image.webp', original_name: 'ejercicio.webp' },
    { id: 'media-2', kind: 'image', source: 'upload',
      storage_path: 'club/task/author/media-image-2.webp', original_name: 'ejercicio-2.webp' }],
});
assert.equal(images['task-1'][0].signedUrl, 'signed:club/task/author/media-image.webp',
  'firma la referencia original solo al leer la sesión');
assert.equal(images['task-1'].length, 2, 'conserva todas las fotografÃ­as del snapshot hasta el lÃ­mite permitido');
assert.deepEqual(signedCalls, ['club/task/author/media-image.webp', 'club/task/author/media-image-2.webp']);
assert.deepEqual(tableCalls, [], 'las referencias históricas evitan consultar la Biblioteca actual');

const fallbackIds = [];
const mixed = await loadPlannedLibraryTaskImages({ ...client, from(table) {
  return { select() { return this; }, in(_column, ids) { fallbackIds.push([table, ids]); return this; },
    eq() { return this; }, order() { return this; }, range() { return this; },
    then(resolve) { resolve({ data: table === 'training_tasks' ? [{ id: 'legacy', preview_path: 'legacy.webp' }] : [], error: null }); },
  };
} }, ['task-1', 'legacy'], {
  'task-1': [{ id: 'snapshot', kind: 'image', source: 'url', original_url: 'https://example.test/photo.webp' }],
});
assert.equal(mixed['task-1'][0].signedUrl, 'https://example.test/photo.webp');
assert.equal(mixed.legacy[0].signedUrl, 'signed:legacy.webp');
assert.deepEqual(fallbackIds, [['training_tasks', ['legacy']], ['training_task_media', ['legacy']]]);

const unavailableClient = {
  ...client,
  storage: { from: () => ({ async createSignedUrl() {
    return { data: null, error: new Error('objeto eliminado') };
  } }) },
};
const unavailable = await loadPlannedLibraryTaskImages(unavailableClient, ['task-1'], {
  'task-1': [{ id: 'media-1', kind: 'image', source: 'upload',
    storage_path: 'club/task/author/media-image.webp' }],
});
assert.equal(unavailable['task-1'][0].unavailable, true,
  'una imagen original ausente no impide abrir la sesión y devuelve estado explicable');

const board = { schemaVersion: 1, board: { pitchType: 'full', elements: [{ id: 'm', type: 'cone', x: 30, y: 30 }] } };
const copy = (id, media) => ({ id, kind: 'library_task', sourceTaskId: 'shared-origin',
  snapshot: { media, source: { editor_payload: board } } });
const one = copy('one', [{ kind: 'image', source: 'url', original_url: 'https://example.test/one.webp' }]);
const two = copy('two', [{ kind: 'image', source: 'url', original_url: 'https://example.test/two.webp' }]);
const empty = copy('empty', []);
const byCopy = await loadPlannedSessionLibraryImages({ ...client, from() { throw new Error('No consultar tareas actuales'); } }, [one, two, empty]);
assert.equal(byCopy.one[0].signedUrl, 'https://example.test/one.webp');
assert.equal(byCopy.two[0].signedUrl, 'https://example.test/two.webp');
assert.equal(byCopy.empty, undefined);
assert.equal(plannedSessionArtwork(one, [], byCopy).hasBoard, true);
assert.equal(plannedSessionArtwork(one, [], byCopy).images.length, 1);
const override = { ...one, working: { editor_payload: { schemaVersion: 1, board: { ...board.board, elements: [] } } } };
assert.equal(plannedSessionArtwork(override, [], byCopy).hasBoard, false, 'la copia vaciada conserva su edición');
assert.equal(plannedSessionArtwork(override, [], byCopy).images.length, 1, 'una foto se muestra también con pizarra V1 vacía');
assert.equal(plannedSessionArtwork({ ...override, working: { editor_payload: { schemaVersion: 99 } } }).boardKind, 'unsupported');
console.log('planned session original image references tests passed');
