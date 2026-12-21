import React, { useEffect, useMemo, useState } from 'react';
import { loadGroupTraining } from '../data/groupTrainingStore.js';
import { aggregateGroupTraining } from '../utils/groupTrainingAnalysis.js';
import MicrocycleMethodology from './MicrocycleMethodology.jsx';
import { useObjectiveCatalog } from './training/useObjectiveCatalog.js';
import { useRealizedObjectiveAssignments } from './training/useRealizedObjectiveAssignments.js';

const panel = 'rounded-2xl border border-white/10 bg-white/[0.04] p-4 sm:p-5';
const input = 'min-h-10 min-w-0 w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-sm text-white';

function contextOptionLabel(option) {
  const team = option.team_name || option.teamName || option.clubName || 'Equipo';
  const season = option.label || option.seasonLabel || '';
  const closed = option.status === 'closed' || option.seasonStatus === 'closed';
  return `${team}${season ? ` · ${season}` : ''}${closed ? ' · Cerrada' : ''}`;
}

export default function GroupTrainingAnalysis({
  client,
  context,
  contextOptions = [],
  selectedContextId,
  onContextChange,
}) {
  const [state, setState] = useState({ status: 'loading' });
  const [filters, setFilters] = useState({ from: '', to: '' });
  const [reload, setReload] = useState(0);
  const objectiveCatalog = useObjectiveCatalog(client, context.id);
  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    setFilters({ from: '', to: '' });
    loadGroupTraining(client, context.id).then(data => {
      if (!cancelled) setState({ status: 'ready', data, ctsId: context.id });
    }).catch(error => {
      if (!cancelled) setState({ status: 'error', message: error.message || 'No se pudieron consultar los entrenamientos.' });
    });
    return () => { cancelled = true; };
  }, [client, context.id, reload]);

  const all = useMemo(() => state.data && aggregateGroupTraining(state.data, context.id), [state.data, context.id]);
  const objectiveAssignments = useRealizedObjectiveAssignments(client, context.id, all?.activities || [],
    state.status === 'ready' && state.ctsId === context.id && Boolean(objectiveCatalog.teamId));
  const stats = useMemo(() => state.data && aggregateGroupTraining(state.data, context.id, filters), [state.data, context.id, filters]);
  const invalidRange = filters.from && filters.to && filters.from > filters.to;
  const field = (key, value) => setFilters(current => ({ ...current, [key]: value }));
  const contextId = selectedContextId || context.id;
  const canChangeContext = contextOptions.length > 0 && typeof onContextChange === 'function';
  const filtersGridColumns = canChangeContext
    ? 'lg:grid-cols-[minmax(170px,1.4fr)_repeat(2,minmax(110px,1fr))_auto_auto] xl:grid-cols-[minmax(220px,1.8fr)_repeat(2,minmax(130px,1fr))_auto_auto]'
    : 'lg:grid-cols-[repeat(2,minmax(110px,1fr))_auto_auto] xl:grid-cols-[repeat(2,minmax(130px,1fr))_auto_auto]';
  const onSaved = (id, value, correction) => setState(current => current.ctsId === context.id ? ({
    ...current,
    data: {
      ...current.data,
      items: current.data.items.map(item => item.id === id ? (correction ? { ...item, classificationCorrection: correction } : { ...item, statistical_classification: value }) : item),
    },
  }) : current);

  return <div className="min-w-0 space-y-3 sm:space-y-4">
    <header>
      <p className="text-xs font-black uppercase tracking-[0.24em] text-blue-300">Análisis Grupal</p>
      <h2 className="mt-1 text-2xl font-black text-white">Entrenamientos</h2>
      {!canChangeContext && <p className="mt-1 text-sm text-slate-400">{context.teamName} · {context.seasonLabel} · Solo sesiones realizadas</p>}
    </header>

    <section className={`${panel} grid grid-cols-1 gap-2 md:grid-cols-2 ${filtersGridColumns} xl:items-end`} aria-label="Filtros de entrenamientos">
      {canChangeContext && <label className="grid min-w-0 gap-1.5 text-[11px] font-black uppercase tracking-[0.12em] text-slate-400">
        Equipo y temporada
        <select className={input} value={contextId} onChange={event => {
          if (contextOptions.some(option => option.id === event.target.value)) onContextChange(event.target.value);
        }}>
          {contextOptions.map(option => <option key={option.id} value={option.id}>{contextOptionLabel(option)}</option>)}
        </select>
      </label>}
      <label className="grid gap-1.5 text-[11px] font-black uppercase tracking-[0.12em] text-slate-400">
        Desde
        <input className={input} type="date" value={filters.from} onChange={event => field('from', event.target.value)} />
      </label>
      <label className="grid gap-1.5 text-[11px] font-black uppercase tracking-[0.12em] text-slate-400">
        Hasta
        <input className={input} type="date" value={filters.to} onChange={event => field('to', event.target.value)} />
      </label>
      <button type="button" className={`${input} whitespace-nowrap font-bold text-slate-200 hover:bg-white/10`} onClick={() => setFilters({ from: '', to: '' })}>Temporada completa</button>
      <button type="button" className={`${input} whitespace-nowrap font-bold text-slate-200 hover:bg-white/10`} onClick={() => setReload(value => value + 1)}>Actualizar</button>
    </section>

    {invalidRange && <p role="alert" className="rounded-xl border border-red-300/20 bg-red-300/10 p-3 text-sm text-red-100">El intervalo de fechas no es válido.</p>}
    {state.status === 'loading' && <p role="status" className={`${panel} text-sm text-slate-400`}>Cargando entrenamientos…</p>}
    {state.status === 'error' && <p role="alert" className={`${panel} text-sm text-red-200`}>{state.message}</p>}

    {state.status === 'ready' && state.ctsId === context.id && !invalidRange && stats &&
      <MicrocycleMethodology key={context.id} stats={stats} allStats={all} filters={filters}
        schedule={state.data.microcycleSchedule} seasonStatus={context.seasonStatus || context.status}
        client={client} ctsId={context.id} assignments={objectiveAssignments} catalog={objectiveCatalog}
        canClassify={state.data.canClassify} permissionError={state.data.classificationPermissionError}
        correctionsSupported={state.data.classificationCorrectionsSupported} onClassified={onSaved} />}
  </div>;
}
