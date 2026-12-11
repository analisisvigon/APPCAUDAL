import assert from 'node:assert/strict';
import { loadPlannedLibraryTaskImages } from './plannedSessionsStore.js';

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

console.log('planned session original image references tests passed');
