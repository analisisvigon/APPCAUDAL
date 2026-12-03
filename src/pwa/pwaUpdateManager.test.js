import assert from 'node:assert/strict';
import {
  createPwaUpdateManager,
  hasUnsavedChanges,
  registerUnsavedChangesSource,
} from './pwaUpdateManager.js';

let dirty = false;
const removeDirty = registerUnsavedChangesSource('test', () => dirty);
assert.equal(hasUnsavedChanges(), false);
dirty = true;
assert.equal(hasUnsavedChanges(), true);
dirty = false;

const listeners = new Map();
const worker = {
  postMessage(message) {
    assert.deepEqual(message, { type: 'SKIP_WAITING' });
    listeners.get('controllerchange')?.();
  },
};
const registration = { waiting: worker, installing: null, update: async () => {} };
const serviceWorker = {
  controller: {},
  async getRegistration() { return registration; },
  addEventListener(name, callback) { listeners.set(name, callback); },
};
const fakeWindow = {
  setInterval: () => 1,
  clearInterval: () => {},
  setTimeout: (callback) => { callback(); return 1; },
  addEventListener: () => {},
  removeEventListener: () => {},
  location: { reload: () => { fakeWindow.reloaded = true; } },
};
const manager = createPwaUpdateManager({
  navigatorRef: { serviceWorker },
  windowRef: fakeWindow,
  documentRef: { visibilityState: 'visible', addEventListener: () => {}, removeEventListener: () => {} },
  sessionStorageRef: { getItem: () => null, setItem: () => {} },
  onUpdateAvailable: () => { manager.updateCount = (manager.updateCount || 0) + 1; },
  minCheckIntervalMs: 0,
});
await manager.check({ force: true });
assert.equal(manager.updateCount, 1, 'un worker en espera genera un único aviso');
await manager.check({ force: true });
assert.equal(manager.updateCount, 1, 'las comprobaciones no duplican el aviso');
const activation = await manager.activate();
assert.equal(activation.ok, true);
assert.equal(fakeWindow.reloaded, true);

dirty = true;
const blocked = await manager.activate();
assert.equal(blocked.reason, 'unsaved');
dirty = false;
removeDirty();
console.log('pwaUpdateManager tests passed');
