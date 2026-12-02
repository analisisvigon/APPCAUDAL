import React, { useState } from 'react';
import FreeActivityClassification from './FreeActivityClassification.jsx';
import { saveFreeActivityClassification } from '../data/groupTrainingStore.js';
import { classificationIsReviewed, setClassificationReviewed } from '../utils/freeActivityClassification.js';

function Activity({ item, client, ctsId, onSaved, canWrite }) {
  const [value, setValue] = useState(item.statistical_classification || null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const reviewed = classificationIsReviewed(value);
  const save = async (next, success) => {
    setBusy(true); setMessage('');
    try {
      await saveFreeActivityClassification(client, ctsId, item, next);
      setValue(next);
      onSaved(item.id, next);
      setMessage(success);
    } catch (error) {
      setMessage(error.message || 'No se pudo guardar; actualiza antes de reintentar.');
    } finally { setBusy(false); }
  };
  return <article className="space-y-3 rounded-xl border border-white/10 p-4">
    <p>{item.date} · {item.mc == null ? 'Sin MC' : `MC ${item.mc}`} · {item.free_title || 'Actividad'}</p>
    <p className="text-xs text-slate-400">{item.minutes ?? '?'} min · {item.minuteSource}</p>
    <FreeActivityClassification value={value} onChange={setValue} disabled={busy || !canWrite || reviewed} />
    {canWrite && <div className="flex flex-wrap gap-2">{reviewed ?
      <button type="button" className="rounded border border-white/20 px-3 py-2 disabled:opacity-50" disabled={busy} onClick={() => {
        const next = setClassificationReviewed(value, false); save(next, 'Clasificación reabierta.');
      }}>{busy ? 'Guardando…' : 'Reabrir clasificación'}</button> : <>
        <button type="button" className="rounded bg-blue-400 px-3 py-2 text-slate-950 disabled:opacity-50" disabled={busy} onClick={() => {
          const next = setClassificationReviewed(value, false); save(next, 'Clasificación guardada.');
        }}>{busy ? 'Guardando…' : 'Guardar clasificación'}</button>
        <button type="button" className="rounded border border-blue-300 px-3 py-2 text-blue-100 disabled:opacity-50" disabled={busy} onClick={() => {
          const next = setClassificationReviewed(value, true); save(next, 'Actividad dada por clasificada.');
        }}>Dar por clasificada</button>
      </>}</div>}
    {message && <p role="status">{message}</p>}
  </article>;
}

export default function FreeActivityClassificationList({ activities, client, ctsId, canWrite, onSaved }) {
  const [all, setAll] = useState(false);
  const visible = activities.filter(item => all || !item.reviewed || !item.hasValidType);
  return <div className="mt-4 space-y-3"><label className="flex gap-2 text-sm"><input type="checkbox" checked={all} onChange={event => setAll(event.target.checked)} />Mostrar también actividades ya revisadas para corregirlas</label>
    {!canWrite && <p>Consulta: no tienes permiso de escritura vigente o la temporada está cerrada.</p>}
    {!visible.length && <p>No hay actividades pendientes con estos filtros.</p>}
    {visible.map(item => <Activity key={`${item.id}:${JSON.stringify(item.statistical_classification)}`} item={item} client={client} ctsId={ctsId} canWrite={canWrite} onSaved={onSaved} />)}
  </div>;
}
