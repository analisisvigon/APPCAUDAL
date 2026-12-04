import { useEffect, useMemo, useRef, useState } from 'react';
import PlannedSessionBatchPrint from '../components/training/PlannedSessionBatchPrint.jsx';
import { loadPlannedSessionPrintData } from '../utils/plannedSessionBatchExport.js';
import { printPlannedSessionDocument } from '../utils/plannedSessionPrintOrientation.js';
import { assertPlannedSessionPrintFits } from '../utils/plannedSessionPrintLayout.js';
import { formatTrainingDuration } from './seasonMemoryTrainingUtils.js';
import { seasonMemoryTrainingSelectedContext } from './seasonMemoryTrainingPdf.jsx';

const dateLabel = (value) => value ? new Date(`${value}T12:00:00`).toLocaleDateString('es-ES') : 'Sin fecha';

export default function SeasonMemoryTraining({ client, context, training, leagueLogoUrl = '' }) {
  const [from, setFrom] = useState(context?.startsOn || '');
  const [to, setTo] = useState(context?.endsOn || '');
  const [selectedGroup, setSelectedGroup] = useState('all');
  const [printState, setPrintState] = useState(null);
  const [error, setError] = useState('');
  const printRef = useRef(null);
  useEffect(() => {
    setFrom(context?.startsOn || '');
    setTo(context?.endsOn || '');
    setSelectedGroup('all');
  }, [context?.id, context?.startsOn, context?.endsOn]);
  const selectedRows = useMemo(() => (training?.sessions || []).filter((row) =>
    (!from || row.session_date >= from) && (!to || row.session_date <= to)
    && (selectedGroup === 'all' || (selectedGroup === 'unassigned' ? row.mc_number == null : String(row.mc_number) === selectedGroup))),
  [training?.sessions, from, to, selectedGroup]);

  useEffect(() => {
    if (!printState?.sessions?.length) return undefined;
    let cancelled = false;
    const previousTitle = document.title;
    const finish = () => { if (!cancelled) setPrintState(null); };
    const open = async () => {
      await new Promise((resolve) => window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)));
      if (document.fonts?.ready) await document.fonts.ready;
      const images = [...(printRef.current?.querySelectorAll('img') || [])];
      await Promise.all(images.map((image) => image.decode?.() || Promise.resolve()));
      if (cancelled) return;
      assertPlannedSessionPrintFits(printRef.current);
      document.title = `NEXO CLUB · Sesiones · ${context?.displayName || ''}`;
      window.addEventListener('afterprint', finish, { once: true });
      printPlannedSessionDocument();
    };
    open().catch((cause) => { if (!cancelled) { setError(cause?.message || 'No se pudo preparar la impresión.'); setPrintState(null); } });
    return () => { cancelled = true; window.removeEventListener('afterprint', finish); document.title = previousTitle; };
  }, [printState, context?.displayName]);

  async function printRows(rows, includeIndex = true) {
    if (!rows.length || printState) return;
    setError('');
    try {
      const sessions = [];
      for (const row of rows) sessions.push(await loadPlannedSessionPrintData(client, row, context.id, false, false, false, false));
      const selectedIds = new Set(rows.map((row) => row.id));
      const indexGroups = (training.groups || []).map((group) => ({ ...group, sessions: group.sessions.filter((row) => selectedIds.has(row.id)) })).filter((group) => group.sessions.length);
      setPrintState({ sessions, indexData: includeIndex ? { context, groups: indexGroups, sessions: rows, minutes: rows.reduce((total, row) => total + row.minutes, 0) } : null });
    } catch (cause) { setError(cause?.message || 'No se pudieron cargar las fichas históricas.'); }
  }

  if (!training || training.status !== 'ready') return <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm text-slate-400">No se pudieron cargar las sesiones realizadas.</div>;
  const averageMinutes = training.realizedCount ? training.minutes / training.realizedCount : 0;
  const latestGroupKey = training.groups.reduce((latest, group) => !latest || group.to > latest.to ? group : latest, null)?.key;
  return <section className="space-y-4 rounded-2xl border border-white/10 bg-[#0b1220] p-5 text-white">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="text-xs font-black uppercase tracking-[0.2em] text-caudal-electric">04 · Sesiones de entrenamiento</p><h3 className="mt-1 text-2xl font-black">Cuaderno histórico de entrenamiento</h3><p className="mt-1 text-sm text-slate-400">Solo sesiones con realización acreditada. Las fichas reutilizan el documento histórico de Sesiones.</p></div>
      <button type="button" className="rounded-xl bg-caudal-electric px-3 py-2 text-xs font-black text-slate-950 disabled:opacity-40" disabled={!selectedRows.length || Boolean(printState)} onClick={() => printRows(selectedRows)}>Imprimir selección</button>
    </div>
    <p className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-500">Resumen de la selección actual</p>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3"><p className="text-[10px] font-black uppercase text-slate-500">Microciclos realizados</p><p className="mt-1 text-2xl font-black">{training.microcycles.length}</p></div>
      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3"><p className="text-[10px] font-black uppercase text-slate-500">Sesiones realizadas</p><p className="mt-1 text-2xl font-black">{training.realizedCount}</p></div>
      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3"><p className="text-[10px] font-black uppercase text-slate-500">Volumen total</p><p className="mt-1 text-2xl font-black">{formatTrainingDuration(training.minutes)}</p></div>
      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3"><p className="text-[10px] font-black uppercase text-slate-500">Duración media</p><p className="mt-1 text-2xl font-black">{formatTrainingDuration(averageMinutes)}</p></div>
      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3"><p className="text-[10px] font-black uppercase text-slate-500">Periodo</p><p className="mt-1 text-sm font-bold text-slate-200">{training.sessions[0] ? `${dateLabel(training.sessions[0].session_date)} – ${dateLabel(training.sessions[training.sessions.length - 1].session_date)}` : 'Sin registros'}</p></div>
    </div>
    <div className="flex flex-wrap items-end gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-3">
      <label className="text-xs text-slate-300">Desde<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="mt-1 block rounded-lg border border-white/15 bg-[#111c2b] p-2 text-white" /></label>
      <label className="text-xs text-slate-300">Hasta<input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="mt-1 block rounded-lg border border-white/15 bg-[#111c2b] p-2 text-white" /></label>
      <label className="text-xs text-slate-300">Microciclo<select value={selectedGroup} onChange={(event) => setSelectedGroup(event.target.value)} className="mt-1 block rounded-lg border border-white/15 bg-[#111c2b] p-2 text-white"><option value="all">Todos</option>{(training.groups || []).map((group) => <option key={group.key} value={group.key === 'unassigned' ? 'unassigned' : String(group.mcNumber)}>{group.mcNumber == null ? 'Sin microciclo' : `MC ${group.mcNumber}`}</option>)}</select></label>
      <span className="text-xs text-slate-400">{selectedRows.length} sesión(es) seleccionada(s)</span>
    </div>
    {error ? <p role="alert" className="text-xs text-red-200">{error}</p> : null}
    <div className="mb-2 flex gap-2"><button type="button" className="rounded-lg border border-white/15 px-2 py-1 text-xs font-bold text-slate-300" onClick={() => document.querySelectorAll('.season-memory-training-group').forEach((node) => { node.open = true; })}>Desplegar todos</button><button type="button" className="rounded-lg border border-white/15 px-2 py-1 text-xs font-bold text-slate-300" onClick={() => document.querySelectorAll('.season-memory-training-group').forEach((node) => { node.open = false; })}>Plegar todos</button></div>
    <div className="space-y-3">{(training.groups || []).map((group) => { const groupRows = group.sessions.filter((row) => (!from || row.session_date >= from) && (!to || row.session_date <= to)); return <details key={group.key} open={group.key === latestGroupKey} className="season-memory-training-group rounded-xl border border-white/10 bg-white/[0.025] p-3"><summary className="cursor-pointer list-none text-sm font-black">{group.mcNumber == null ? 'Sin microciclo acreditado' : `Microciclo ${group.mcNumber}`} <span className="ml-2 text-xs font-normal text-slate-400">{dateLabel(group.from)} – {dateLabel(group.to)} · {groupRows.length} sesiones · {formatTrainingDuration(groupRows.reduce((total, row) => total + row.minutes, 0))}</span><button type="button" className="float-right rounded-lg border border-caudal-electric/40 px-2 py-1 text-xs font-bold text-caudal-electric" onClick={(event) => { event.preventDefault(); printRows(groupRows); }}>Imprimir microciclo</button></summary><div className="mt-3 space-y-2">{groupRows.map((row) => <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm"><div><strong>{row.session_number ? `Sesión nº ${row.session_number}` : 'Sesión sin número'}</strong><span className="ml-2 text-slate-400">{dateLabel(row.session_date)} · {formatTrainingDuration(row.minutes)} · {row.taskCount} tareas</span></div><button type="button" className="rounded-lg border border-caudal-electric/40 px-2 py-1 text-xs font-bold text-caudal-electric" onClick={() => printRows([row], false)}>Consultar / imprimir</button></div>)}</div></details>; })}</div>
    {printState ? <PlannedSessionBatchPrint sessions={printState.sessions} selected={seasonMemoryTrainingSelectedContext(context)} leagueLogoUrl={leagueLogoUrl} printRef={printRef} indexData={printState.indexData} /> : null}
  </section>;
}
