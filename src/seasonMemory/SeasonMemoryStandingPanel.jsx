import React, { useEffect, useState } from 'react';
import { loadSeasonMemoryStandings, removeSeasonMemoryStanding, signedStandingUrl, uploadSeasonMemoryStanding } from './seasonMemoryCompetitionStore.js';

export default function SeasonMemoryStandingPanel({ client, context, competition, sessionUserId }) {
  const [state, setState] = useState({ status: 'loading', rows: [], message: '' });
  const [urls, setUrls] = useState({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [date, setDate] = useState('');
  const [round, setRound] = useState('');
  const [file, setFile] = useState(null);
  const competitionId = competition?.id || '';
  const isFriendly = competition?.kind === 'friendly';

  useEffect(() => {
    let cancelled = false;
    loadSeasonMemoryStandings(client, context, competitionId).then((next) => { if (!cancelled) setState(next); });
    return () => { cancelled = true; };
  }, [client, context?.id, competitionId]);

  useEffect(() => {
    let cancelled = false;
    Promise.all((state.rows || []).map(async (row) => [row.id, await signedStandingUrl(client, row.storage_path).catch(() => null)]))
      .then((pairs) => { if (!cancelled) setUrls(Object.fromEntries(pairs)); });
    return () => { cancelled = true; };
  }, [client, state.rows]);

  if (isFriendly) return null;

  const reload = async () => setState(await loadSeasonMemoryStandings(client, context, competitionId));
  const submit = async (event) => {
    event.preventDefault();
    if (!file) return;
    setBusy(true); setMessage('');
    try {
      await uploadSeasonMemoryStanding(client, { context, competitionId, userId: sessionUserId, file, standingDate: date, roundLabel: round });
      setFile(null); setDate(''); setRound(''); await reload();
    } catch (error) { setMessage(error.message || 'No se pudo guardar la clasificación.'); } finally { setBusy(false); }
  };
  const remove = async (row) => {
    if (!window.confirm('¿Eliminar esta clasificación?')) return;
    setBusy(true); setMessage('');
    try { await removeSeasonMemoryStanding(client, row); await reload(); }
    catch (error) { setMessage(error.message || 'No se pudo eliminar la clasificación.'); }
    finally { setBusy(false); }
  };
  const first = state.rows?.[0];
  const firstUrl = first ? urls[first.id] : null;

  return <section className="mt-4 rounded-xl border border-white/10 bg-black/10 p-3">
    <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-[10px] font-black uppercase tracking-[0.12em] text-caudal-electric">Clasificación oficial</p><p className="mt-1 text-xs text-slate-400">Imagen histórica, sin OCR ni cálculo automático de posiciones.</p></div>{state.status === 'unavailable' ? <span className="text-[10px] text-amber-200">Contrato pendiente</span> : null}</div>
    {state.status === 'error' || state.status === 'forbidden' ? <p role="alert" className="mt-3 text-xs text-amber-100">{state.message}</p> : null}
    {state.status === 'ready' && first ? <div className="mt-3">{firstUrl ? <a href={firstUrl} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-white/10 bg-black/20"><img src={firstUrl} alt={`Clasificación ${competition.name}`} className="max-h-72 w-full object-contain" /></a> : <p className="rounded-lg border border-amber-300/20 bg-amber-300/5 p-3 text-xs text-amber-100">La referencia existe, pero la imagen ya no está disponible.</p>}<p className="mt-1 text-[10px] text-slate-500">{first.standing_date}{first.round_label ? ` · ${first.round_label}` : ''}</p></div> : state.status === 'ready' ? <p className="mt-3 text-xs text-slate-500">No hay clasificación cargada.</p> : null}
    {state.status === 'ready' ? <details className="mt-3"><summary className="cursor-pointer text-xs font-bold text-slate-300">Histórico ({state.rows.length})</summary><div className="mt-2 space-y-1">{state.rows.map((row) => <div key={row.id} className="flex items-center justify-between gap-2 text-xs text-slate-400"><span>{row.standing_date}{row.round_label ? ` · ${row.round_label}` : ''}</span><button type="button" disabled={busy} onClick={() => remove(row)} className="text-rose-200">Eliminar</button></div>)}</div></details> : null}
    <form onSubmit={submit} className="mt-3 flex flex-wrap items-end gap-2"><label className="text-[10px] text-slate-400">Fecha<input required type="date" value={date} onChange={(event) => setDate(event.target.value)} className="mt-1 block rounded border border-white/10 bg-white/5 px-2 py-1 text-xs text-white" /></label><label className="text-[10px] text-slate-400">Jornada<input value={round} onChange={(event) => setRound(event.target.value)} className="mt-1 block rounded border border-white/10 bg-white/5 px-2 py-1 text-xs text-white" /></label><label className="text-[10px] text-slate-400">Imagen<input required type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setFile(event.target.files?.[0] || null)} className="mt-1 block max-w-52 text-xs text-slate-300" /></label><button type="submit" disabled={busy || state.status !== 'ready'} className="rounded-lg bg-caudal-electric px-3 py-2 text-xs font-black text-slate-950">{busy ? 'Guardando…' : 'Subir clasificación'}</button></form>
    {message ? <p role="alert" className="mt-2 text-xs text-rose-200">{message}</p> : null}
  </section>;
}
