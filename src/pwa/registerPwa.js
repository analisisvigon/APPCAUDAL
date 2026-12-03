const UPDATE_INTERVAL_MS = 60 * 60 * 1000;

export const registerAppServiceWorker = async ({
  navigatorRef = globalThis.navigator,
  locationRef = globalThis.location,
  windowRef = globalThis.window,
  setIntervalImpl = globalThis.setInterval,
} = {}) => {
  if (!import.meta.env.PROD || !navigatorRef?.serviceWorker || locationRef?.protocol !== 'https:') return null;

  try {
    const registration = await navigatorRef.serviceWorker.register('/sw.js', {
      scope: '/',
      updateViaCache: 'none',
    });
    // El gestor visual puede montarse después de este registro asíncrono.
    if (windowRef?.dispatchEvent && typeof CustomEvent !== 'undefined') {
      windowRef.dispatchEvent(new CustomEvent('appcaudal:service-worker-ready', {
        detail: { registration },
      }));
    }
    await registration.update();
    setIntervalImpl?.(() => registration.update().catch((error) => {
      console.error('No se pudo comprobar la actualización periódica de NEXO CLUB.', error);
    }), UPDATE_INTERVAL_MS);
    return registration;
  } catch (error) {
    console.error('No se pudo registrar el service worker de NEXO CLUB.', error);
    return null;
  }
};
