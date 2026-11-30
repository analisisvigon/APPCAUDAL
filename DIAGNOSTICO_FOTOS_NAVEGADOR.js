// Ejecutar en la consola de Chrome con Plantilla abierta y HAMMAM/AYOUB visibles.
// Solo inspecciona DOM/props y nombres de cachés; no modifica cachés ni hace peticiones.
// No incluye tokens de Supabase ni datos de otros jugadores.
(async () => {
  const keys = ['id', 'globalPlayerId', 'membershipId', 'name', 'number', 'photoUrl',
    'photo_url', 'originalImage', 'original_image', 'imageUrl', 'image_url', 'image'];
  const photos = [...document.querySelectorAll('[data-player-avatar]')].flatMap((node) => {
    const fiberKey = Object.keys(node).find((key) => key.startsWith('__reactFiber$'));
    let fiber = fiberKey ? node[fiberKey] : null;
    let player;
    for (let depth = 0; fiber && depth < 12; depth++, fiber = fiber.return) {
      if (fiber.memoizedProps?.player) { player = fiber.memoizedProps.player; break; }
    }
    const img = node.querySelector('img');
    if (!/HAMMAM|AYOUB/i.test(player?.name || img?.alt || '')) return [];
    return [{ props: player ? Object.fromEntries(keys.map((key) => [key, player[key] ?? null]))
      : 'Props React no accesibles: inspeccionar con React DevTools',
    src: img?.getAttribute('src'), currentSrc: img?.currentSrc,
    complete: img?.complete, naturalWidth: img?.naturalWidth,
    requests: performance.getEntriesByName(img?.currentSrc || '').map((row) => ({
      name: row.name, transferSize: row.transferSize, encodedBodySize: row.encodedBodySize,
      workerStart: row.workerStart, duration: row.duration,
    })) }];
  });
  const report = { photos, serviceWorker: navigator.serviceWorker?.controller?.scriptURL || null,
    cacheNames: 'caches' in window ? await caches.keys() : [] };
  const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'diagnostico-fotos-plantilla.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  console.log(report);
})();
