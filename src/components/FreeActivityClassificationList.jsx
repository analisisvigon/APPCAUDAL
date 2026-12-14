import React, { useEffect, useRef, useState } from 'react';
import FreeActivityClassification from './FreeActivityClassification.jsx';
import { saveFreeActivityClassification } from '../data/groupTrainingStore.js';
import { saveActivityClassificationCorrection } from '../data/activityClassificationCorrections.js';
import { classificationIsReviewed, setClassificationReviewed, validClassification } from '../utils/freeActivityClassification.js';

export function Activity({ item, client, ctsId, onSaved, canWrite, children, focus, objectivesOnly = false, correctionsSupported = false }) {
  const baseline = correctionsSupported ? item.effectiveClassification : item.statistical_classification;
  const revision = item.classificationCorrection?.revision ?? 0;
  const [draft, setDraft] = useState(null);
  const value = draft?.value ?? baseline;
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const detailsRef = useRef(null);
  const summaryRef = useRef(null);
  const reviewed = item.kind === 'free' && classificationIsReviewed(value);
  const showFields = !objectivesOnly && (item.kind === 'free' || correctionsSupported);
  const save = async (next, success) => {
    if (!canWrite || lock.current || !validClassification(next)) return;
    lock.current = true;
    setBusy(true); setMessage('');
    try {
      if (correctionsSupported) {
        const saved = await saveActivityClassificationCorrection(client, ctsId, item, next, draft?.revision ?? revision,
          draft ? draft.original : item.statistical_classification);
        onSaved(item.id, next, saved);
      } else {
        await saveFreeActivityClassification(client, ctsId, item, next);
        onSaved(item.id, next);
      }
      setDraft(null);
      setMessage(success);
    } catch (error) {
      setMessage(error.message || 'No se pudo guardar; actualiza antes de reintentar.');
    } finally { lock.current = false; setBusy(false); }
  };
  useEffect(() => {
    if (!focus || !detailsRef.current) return;
    detailsRef.current.open = true;
    summaryRef.current?.focus({ preventScroll: true });
    detailsRef.current.scrollIntoView?.({ block: 'nearest' });
  }, [focus]);
  const sessionLabel = item.sessionNumber == null ? 'Sesión sin número' : `Sesión n.º ${item.sessionNumber}`;
  const durationLabel = item.minutes == null
    ? `No determinada${item.slotMinutes == null ? '' : ` · franja: ${item.slotMinutes} min`}`
    : `${item.minutes} min · ${item.minuteSource}`;
  return <details ref={detailsRef} className="rounded-xl border border-white/10">
    <summary ref={summaryRef} className="cursor-pointer list-none p-4">
      <span className="block font-semibold text-slate-100">{item.date} · {sessionLabel} · {item.displayName || item.free_title || 'Actividad'}</span>
      <span className="mt-1 block text-xs text-slate-400">Clasificación actual: {item.typeLabel} · {item.phaseLabel} · {item.momentLabel}</span>
    </summary>
    <div className="space-y-3 border-t border-white/10 p-4">
      <p className="text-xs text-slate-300"><strong>Duración:</strong> {durationLabel}</p>
      <p className="text-xs text-slate-400">La corrección se guarda como metadato de clasificación mediante el servicio autorizado; no cambia la sesión ni su realización.</p>
      {showFields && <FreeActivityClassification value={value} onChange={next => setDraft(current => ({
        value: next, revision: current?.revision ?? revision, original: current ? current.original : item.statistical_classification,
      }))} disabled={busy || !canWrite || reviewed} />}
      {showFields && canWrite && <div className="flex flex-wrap gap-2">{reviewed ?
        <button type="button" className="rounded border border-white/20 px-3 py-2 disabled:opacity-50" disabled={busy} onClick={() => {
          const next = setClassificationReviewed(value, false); save(next, 'Clasificación reabierta.');
        }}>{busy ? 'Guardando…' : 'Reabrir clasificación'}</button> : <>
          <button type="button" className="rounded bg-blue-400 px-3 py-2 text-slate-950 disabled:opacity-50" disabled={busy} onClick={() => {
            const next = setClassificationReviewed(value, false); save(next, 'Clasificación guardada.');
          }}>{busy ? 'Guardando…' : 'Guardar clasificación'}</button>
          {item.kind === 'free' && <button type="button" className="rounded border border-blue-300 px-3 py-2 text-blue-100 disabled:opacity-50" disabled={busy} onClick={() => {
            const next = setClassificationReviewed(value, true); save(next, 'Actividad dada por clasificada.');
          }}>Dar por clasificada</button>}
        </>}</div>}
      {message && <p role="status">{message}</p>}
      {children}
    </div>
  </details>;
}

export default function FreeActivityClassificationList({ activities, client, ctsId, canWrite, onSaved }) {
  const [all, setAll] = useState(false);
  const visible = activities.filter(item => all || !item.reviewed || !item.hasValidType);
  return <div className="mt-4 space-y-3"><label className="flex gap-2 text-sm"><input type="checkbox" checked={all} onChange={event => setAll(event.target.checked)} />Mostrar también actividades ya revisadas para corregirlas</label>
    {!canWrite && <p>Consulta: no tienes permiso de escritura vigente o la temporada está cerrada.</p>}
    {!visible.length && <p>No hay actividades en esta vista. Activa la opción anterior para incluir las ya revisadas.</p>}
    {visible.map(item => <Activity key={item.id} item={item} client={client} ctsId={ctsId} canWrite={canWrite} onSaved={onSaved} />)}
  </div>;
}
