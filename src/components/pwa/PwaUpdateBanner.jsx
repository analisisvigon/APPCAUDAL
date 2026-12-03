import React, { useEffect, useMemo, useState } from 'react';
import { createPwaUpdateManager, hasUnsavedChanges } from '../../pwa/pwaUpdateManager';

export default function PwaUpdateBanner() {
  const [available, setAvailable] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const manager = useMemo(() => createPwaUpdateManager({ onUpdateAvailable: () => setAvailable(true) }), []);

  useEffect(() => manager.start(), [manager]);
  if (!available) return null;

  const update = async () => {
    if (hasUnsavedChanges()) {
      setBlocked(true);
      return;
    }
    const result = await manager.activate();
    if (result.reason === 'unsaved') setBlocked(true);
    if (result.reason === 'no-update') setAvailable(false);
  };

  return (
    <aside className="fixed inset-x-3 bottom-3 z-[10000] mx-auto max-w-xl rounded-2xl border border-caudal-electric/40 bg-[#071225]/[.98] p-4 text-slate-100 shadow-[0_20px_65px_rgba(0,0,0,.45)] backdrop-blur-md" role="status" aria-live="polite">
      <p className="text-sm font-black">Nueva versión de NEXO CLUB disponible</p>
      <p className="mt-1 text-xs leading-5 text-slate-300">Actualiza para disfrutar de las últimas mejoras.</p>
      {blocked ? <p className="mt-2 rounded-xl border border-amber-300/30 bg-amber-300/10 px-3 py-2 text-xs font-semibold text-amber-100">Tienes cambios sin guardar. Guarda tu trabajo antes de actualizar NEXO CLUB.</p> : null}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <button type="button" className="rounded-xl border border-white/15 px-3 py-2 text-xs font-bold text-slate-300" onClick={() => setAvailable(false)}>Más tarde</button>
        <button type="button" className="rounded-xl bg-caudal-electric px-3 py-2 text-xs font-black text-slate-950" onClick={update}>Actualizar ahora</button>
      </div>
    </aside>
  );
}
