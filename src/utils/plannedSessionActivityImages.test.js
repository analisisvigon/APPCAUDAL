import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SESSION_ACTIVITY_IMAGE_MAX_COUNT, cleanupDeletedSessionActivityImages, normalizeSessionActivityImage,
  reorderSessionActivityImages, sessionActivityImagePath, sortSessionActivityImages, uploadSessionActivityImage,
  validateSessionActivityImage,
} from './plannedSessionActivityImages.js';

const jpeg = { name: 'Mi Foto 1.JPG', type: 'image/jpeg', size: 1024 };
assert.equal(validateSessionActivityImage(jpeg), jpeg);
assert.throws(() => validateSessionActivityImage({ ...jpeg, type: 'image/gif' }), /Formato no permitido/);
assert.throws(() => validateSessionActivityImage({ ...jpeg, size: 11 * 1024 * 1024 }), /10 MB/);
assert.equal(SESSION_ACTIVITY_IMAGE_MAX_COUNT, 7);
assert.equal(sessionActivityImagePath({ clubId: 'club', sessionId: 'session', itemId: 'item', userId: 'user', imageId: 'image', file: jpeg }),
  'club/session/item/user/image-image-mi-foto-1.jpg');
assert.deepEqual(sortSessionActivityImages([
  { id: 'b', item_id: 'item', sort_order: 2 }, { id: 'a', item_id: 'item', sort_order: 0 },
]).map((row) => row.id), ['a', 'b']);
assert.equal(normalizeSessionActivityImage({ item_id: 'item', storage_path: 'path' }).itemId, 'item');

const rpcCalls = [];
const reordered = await reorderSessionActivityImages({ rpc: async (name, args) => {
  rpcCalls.push([name, args]); return { data: true, error: null };
} }, [
  { id: 'a', item_id: 'item', sort_order: 0 }, { id: 'b', item_id: 'item', sort_order: 1 },
], 1, 0);
assert.deepEqual(reordered.map((row) => row.id), ['b', 'a']);
assert.deepEqual(rpcCalls[0], ['reorder_planned_session_activity_images_v1', {
  p_item_id: 'item', p_image_ids: ['b', 'a'],
}], 'el reordenado es una única operación transaccional');

const cleanupCalls = [];
const cleanup = await cleanupDeletedSessionActivityImages({
  async rpc(name, args) {
    cleanupCalls.push([name, args]);
    if (name === 'list_planned_session_activity_cleanup_v1') return { data: [
      { storage_path: 'ok.webp' }, { storage_path: 'retry.webp' },
    ], error: null };
    return { data: true, error: null };
  },
  storage: { from() { return { async remove(paths) {
    return { data: null, error: paths[0] === 'retry.webp' ? new Error('temporal') : null };
  } }; } },
}, 'cts', 'session');
assert.deepEqual(cleanup, { total: 2, failed: ['retry.webp'] });
assert.ok(cleanupCalls.some(([name, args]) => name === 'confirm_planned_session_activity_cleanup_v1'
  && args.p_storage_path === 'ok.webp'));
assert.ok(!cleanupCalls.some(([name, args]) => name === 'confirm_planned_session_activity_cleanup_v1'
  && args.p_storage_path === 'retry.webp'), 'la cola solo se confirma después de borrar Storage');

const imageContext = { clubId: 'club', clubTeamSeasonId: 'cts', sessionId: 'session', itemId: 'item', userId: 'user' };
const existingImage = { id: 'stable-id', session_id: 'session', item_id: 'item',
  storage_path: sessionActivityImagePath({ ...imageContext, imageId: 'stable-id', file: jpeg }),
  size_bytes: jpeg.size, mime_type: jpeg.type, sort_order: 0 };
let retriedUpload = false;
const recoveredImage = await uploadSessionActivityImage({
  from() { return {
    insert() { return { select() { return { async single() { return { data: null, error: { code: '23505' } }; } }; } }; },
    select() { return { eq() { return { async single() { return { data: existingImage, error: null }; } }; } }; },
  }; },
  storage: { from() { return {
    async download() { return { data: jpeg, error: null }; },
    async upload() { retriedUpload = true; return { error: null }; },
    async createSignedUrl() { return { data: { signedUrl: 'signed-url' }, error: null }; },
  }; } },
}, imageContext, jpeg, 0, 'stable-id');
assert.equal(recoveredImage.id, 'stable-id');
assert.equal(recoveredImage.signedUrl, 'signed-url');
assert.equal(retriedUpload, false, 'un reintento ambiguo no duplica una imagen ya subida');
let missingUploadCount = 0;
const repairedImage = await uploadSessionActivityImage({
  from() { return {
    insert() { return { select() { return { async single() { return { data: null, error: { code: '23505' } }; } }; } }; },
    select() { return { eq() { return { async single() { return { data: existingImage, error: null }; } }; } }; },
  }; },
  storage: { from() { return {
    async download() { return { data: null, error: { statusCode: '404' } }; },
    async upload() { missingUploadCount += 1; return { error: null }; },
    async createSignedUrl() { return { data: { signedUrl: 'repaired-url' }, error: null }; },
  }; } },
}, imageContext, jpeg, 0, 'stable-id');
assert.equal(repairedImage.signedUrl, 'repaired-url');
assert.equal(missingUploadCount, 1, 'el registro sin archivo se completa con la misma identidad');

const documentSource = readFileSync(new URL('../components/training/PlannedSessionDocument.jsx', import.meta.url), 'utf8');
const sectionSource = readFileSync(new URL('../components/training/PlannedSessionsSection.jsx', import.meta.url), 'utf8');
const documentCss = readFileSync(new URL('../components/training/plannedSessionDocument.css', import.meta.url), 'utf8');
const printCss = readFileSync(new URL('../components/training/plannedSessionPrint.css', import.meta.url), 'utf8');
assert.match(documentSource, /<div className="planned-activity-image-actions">[\s\S]*?Añadir imágenes[\s\S]*?disabled=\{disabled\}/,
  'la actividad nueva muestra el selector antes de guardarse');
assert.match(documentSource, /onAdd\(task\.id, files, persisted\)/,
  'el controlador conoce si debe guardar automáticamente');
assert.match(sectionSource, /const saved = await save\(\);[\s\S]*?saved\.persistedItemIds\?\.has\(itemId\)[\s\S]*?uploadSessionActivityImage/,
  'la subida solo comienza después de guardar y verificar el item exacto');
assert.match(sectionSource, /Las imágenes seleccionadas siguen pendientes; corrige el guardado y pulsa Reintentar imágenes/,
  'un fallo de guardado conserva los archivos elegidos para reintentar');
assert.match(sectionSource, /const saveAll = async \(\) => \{[\s\S]*?await save\(\)[\s\S]*?await addActivityImages\(itemId, \[\], true, saved\.id\)/,
  'Guardar cambios también procesa las imágenes pendientes tras verificar la sesión');
assert.match(documentCss, /\.planned-sheet-library-image img \{[^}]*object-fit: contain;[^}]*object-position: center;/,
  'la fotografía se centra y conserva completa en la ficha');
assert.match(printCss, /\.planned-print-library-image img \{[^}]*object-fit: contain;[^}]*object-position: center;/,
  'la fotografía también conserva su proporción en PDF');
console.log('planned session activity image tests passed');
