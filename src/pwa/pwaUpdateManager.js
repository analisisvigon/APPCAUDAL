const UPDATE_CHECK_MIN_INTERVAL_MS = 5 * 60 * 1000;
const RELOAD_GUARD_KEY = 'appcaudal:pwa-update-reload';
const RELOAD_GUARD_WINDOW_MS = 60 * 1000;

const unsavedSources = new Map();

export const registerUnsavedChangesSource = (key, readDirty) => {
  if (!key || typeof readDirty !== 'function') return () => {};
  unsavedSources.set(String(key), readDirty);
  return () => {
    if (unsavedSources.get(String(key)) === readDirty) unsavedSources.delete(String(key));
  };
};

export const hasUnsavedChanges = () => [...unsavedSources.values()].some((readDirty) => {
  try { return readDirty() === true; } catch { return true; }
});

const isWaiting = (registration) => Boolean(registration?.waiting);

const notifyWaiting = (registration, notify) => {
  if (isWaiting(registration)) notify?.(registration);
};

export const createPwaUpdateManager = ({
  navigatorRef = globalThis.navigator,
  windowRef = globalThis.window,
  documentRef = globalThis.document,
  sessionStorageRef = globalThis.sessionStorage,
  now = () => Date.now(),
  minCheckIntervalMs = UPDATE_CHECK_MIN_INTERVAL_MS,
  onUpdateAvailable,
} = {}) => {
  const serviceWorker = navigatorRef?.serviceWorker;
  if (!serviceWorker?.getRegistration) return { start: () => () => {}, check: async () => null, activate: async () => ({ ok: false, reason: 'unsupported' }) };
  let registration = null;
  let lastCheckAt = 0;
  let started = false;
  let notifiedWorker = null;
  const watchedRegistrations = new WeakSet();
  let removeListeners = () => {};

  const notify = (nextRegistration) => {
    const worker = nextRegistration?.waiting || nextRegistration?.installing;
    if (!nextRegistration || (worker && worker === notifiedWorker)) return;
    notifiedWorker = worker || nextRegistration;
    onUpdateAvailable?.(nextRegistration);
  };

  const inspectInstalling = (installing) => {
    if (!installing?.addEventListener) return;
    const handleStateChange = () => {
      if (installing.state === 'installed' && registration?.waiting) notify(registration);
      if (installing.state === 'installed' && navigatorRef.serviceWorker.controller) notify(registration);
    };
    installing.addEventListener('statechange', handleStateChange);
  };

  const watchRegistration = (nextRegistration) => {
    if (!nextRegistration?.addEventListener || watchedRegistrations.has(nextRegistration)) return;
    watchedRegistrations.add(nextRegistration);
    nextRegistration.addEventListener('updatefound', () => inspectInstalling(nextRegistration.installing));
    inspectInstalling(nextRegistration.installing);
  };

  const check = async ({ force = false } = {}) => {
    const timestamp = now();
    if (!force && timestamp - lastCheckAt < minCheckIntervalMs) return registration;
    lastCheckAt = timestamp;
    try {
      registration = registration || await serviceWorker.getRegistration();
      if (!registration) return null;
      watchRegistration(registration);
      notifyWaiting(registration, notify);
      await registration.update?.();
      notifyWaiting(registration, notify);
      return registration;
    } catch (error) {
      if (import.meta.env?.DEV) console.warn('No se pudo comprobar la actualización de NEXO CLUB.', error);
      return registration;
    }
  };

  const activate = async () => {
    if (hasUnsavedChanges()) return { ok: false, reason: 'unsaved' };
    registration = registration || await serviceWorker.getRegistration?.();
    const reloadAlreadyRequested = (() => {
      try {
        const value = Number(sessionStorageRef?.getItem?.(RELOAD_GUARD_KEY) || 0);
        return value > 0 && now() - value < RELOAD_GUARD_WINDOW_MS;
      } catch { return false; }
    })();
    if (reloadAlreadyRequested) return { ok: false, reason: 'reload-guard' };
    try { sessionStorageRef?.setItem?.(RELOAD_GUARD_KEY, String(now())); } catch { /* best effort */ }
    const waiting = registration?.waiting;
    // Con skipWaiting habilitado el worker puede haber tomado el control
    // antes de pulsar el botón. El aviso sigue representando una actualización
    // real; en ese caso solo falta recargar el documento actual.
    if (!waiting && notifiedWorker) {
      windowRef?.location?.reload?.();
      return { ok: true, alreadyActivated: true };
    }
    if (!waiting) return { ok: false, reason: 'no-update' };
    waiting.postMessage?.({ type: 'SKIP_WAITING' });
    await new Promise((resolve) => {
      let settled = false;
      const finish = () => { if (!settled) { settled = true; resolve(); } };
      serviceWorker.addEventListener?.('controllerchange', finish, { once: true });
      windowRef?.setTimeout?.(finish, 4000);
      if (!serviceWorker.addEventListener) finish();
    });
    windowRef?.location?.reload?.();
    return { ok: true };
  };

  const start = () => {
    if (started) return removeListeners;
    started = true;
    const onFocus = () => { void check(); };
    const onVisibility = () => { if (documentRef?.visibilityState === 'visible') void check(); };
    const onReady = (event) => {
      registration = event.detail?.registration || registration;
      notifyWaiting(registration, notify);
      void check({ force: true });
    };
    const intervalId = windowRef?.setInterval?.(() => { void check(); }, 15 * 60 * 1000);
    windowRef?.addEventListener?.('focus', onFocus);
    documentRef?.addEventListener?.('visibilitychange', onVisibility);
    windowRef?.addEventListener?.('appcaudal:service-worker-ready', onReady);
    removeListeners = () => {
      windowRef?.removeEventListener?.('focus', onFocus);
      documentRef?.removeEventListener?.('visibilitychange', onVisibility);
      windowRef?.removeEventListener?.('appcaudal:service-worker-ready', onReady);
      if (intervalId != null) windowRef?.clearInterval?.(intervalId);
    };
    void check({ force: true });
    return removeListeners;
  };

  return { start, check, activate, getRegistration: () => registration };
};
