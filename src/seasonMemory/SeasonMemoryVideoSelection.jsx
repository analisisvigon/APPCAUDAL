import React, { useEffect, useState } from 'react';
import { loadSeasonMemoryVideoSelections, saveSeasonMemoryVideoSelection } from './seasonMemoryCompetitionStore.js';

export default function SeasonMemoryVideoSelection({ client, context, card }) {
  const [rows, setRows] = useState([]);
  const [loadState, setLoadState] = useState({ status: 'loading', message: '' });
  const [expectedCount, setExpectedCount] = useState(0);
  const [expectedUpdatedAt, setExpectedUpdatedAt] = useState(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoadState({ status: 'loading', message: '' });
    loadSeasonMemoryVideoSelections(client, context, [card.id]).then((result) => {
      if (cancelled) return;
      setLoadState(result);
      if (result.status !== 'ready') return;
      setExpectedCount(result.expectedCount);
      setExpectedUpdatedAt(result.expectedUpdatedAt);
      setRows(result.rows.length ? result.rows : card.videos.map((video, index) => ({
        reference_url: video.url,
        title: video.label,
        included: true,
        sort_order: index,
      })));
    });
    return () => { cancelled = true; };
  }, [client, context?.id, card.id, card.videos]);

  if (!card.videos.length && loadState.status === 'ready' && !rows.length) return null;

  const persist = async (next) => {
    setBusy(true); setMessage('');
    try {
      const saved = await saveSeasonMemoryVideoSelection(client, {
        context,
        matchId: card.id,
        values: next,
        expectedCount,
        expectedUpdatedAt,
      });
      setRows(saved.rows);
      setExpectedCount(saved.expectedCount);
      setExpectedUpdatedAt(saved.expectedUpdatedAt);
    } catch (error) {
      setMessage(error.message || 'No se pudo guardar la selección de vídeos.');
    } finally { setBusy(false); }
  };

  const add = (event) => {
    event.preventDefault();
    if (!url.trim()) return;
    persist([...rows, { reference_url: url.trim(), title: title.trim() || 'Vídeo destacado', included: true }]);
    setUrl(''); setTitle('');
  };

  const unavailable = loadState.status !== 'ready';
  return <section className="mt-3 border-t border-white/10 pt-3">
    <button type="button" onClick={() => setOpen((value) => !value)} className="text-[10px] font-black uppercase tracking-[0.12em] text-violet-300">
      {open ? 'Ocultar selección de vídeos' : `Seleccionar vídeos (${rows.length})`}
    </button>
    {open ? <div className="mt-2 space-y-2">
      {unavailable ? <p role="alert" className="text-xs text-amber-200">{loadState.message || 'No se puede editar hasta cargar la selección actual.'}</p> : null}
      {rows.map((row, index) => <div key={`${row.id || row.reference_url}-${index}`} className="flex items-center gap-2 text-xs text-slate-300">
        <input type="checkbox" checked={row.included !== false} disabled={busy || unavailable} onChange={(event) => persist(rows.map((item, itemIndex) => itemIndex === index ? { ...item, included: event.target.checked } : item))} />
        <span className="min-w-0 flex-1 truncate">{row.title}</span>
        <button type="button" disabled={busy || unavailable || index === 0} onClick={() => { const next = [...rows]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; persist(next); }} className="text-slate-500">↑</button>
        <button type="button" disabled={busy || unavailable || index === rows.length - 1} onClick={() => { const next = [...rows]; [next[index + 1], next[index]] = [next[index], next[index + 1]]; persist(next); }} className="text-slate-500">↓</button>
        <button type="button" disabled={busy || unavailable} onClick={() => persist(rows.filter((_, itemIndex) => itemIndex !== index))} className="text-rose-200">Eliminar</button>
      </div>)}
      <form onSubmit={add} className="flex flex-wrap gap-2">
        <input disabled={busy || unavailable} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Título" className="min-w-32 rounded border border-white/10 bg-white/5 px-2 py-1 text-xs text-white" />
        <input disabled={busy || unavailable} value={url} onChange={(event) => setUrl(event.target.value)} placeholder="Enlace HTTPS" className="min-w-48 flex-1 rounded border border-white/10 bg-white/5 px-2 py-1 text-xs text-white" />
        <button type="submit" disabled={busy || unavailable} className="rounded bg-violet-300 px-2 py-1 text-xs font-bold text-slate-950">Añadir</button>
      </form>
      {message ? <p role="alert" className="text-xs text-rose-200">{message}</p> : null}
    </div> : null}
  </section>;
}
