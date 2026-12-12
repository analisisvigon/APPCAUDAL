import React, { useEffect, useMemo, useState } from 'react';
import { loadGroupTraining } from '../data/groupTrainingStore.js';
import { aggregateGroupTraining } from '../utils/groupTrainingAnalysis.js';
import FreeActivityClassificationList from './FreeActivityClassificationList.jsx';
import RealizedActivityObjectives from './training/RealizedActivityObjectives.jsx';
import TrainingObjectivesAnalysis from './training/TrainingObjectivesAnalysis.jsx';
import { useObjectiveCatalog } from './training/useObjectiveCatalog.js';
import { useRealizedObjectiveAssignments } from './training/useRealizedObjectiveAssignments.js';

const panel = 'rounded-2xl border border-white/10 bg-white/[0.04] p-4 sm:p-5';
const input = 'min-h-11 w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-sm text-white';
const number = value => new Intl.NumberFormat('es', { maximumFractionDigits: 1 }).format(value);
const phaseColors = {
  offensive: '#38bdf8',
  defensive: '#f59e0b',
  transition: '#22c55e',
  set_piece: '#a78bfa',
  none: '#64748b',
};
const momentColors = {
  build_up: '#38bdf8',
  creation: '#818cf8',
  finishing: '#f472b6',
  high_block: '#f59e0b',
  mid_block: '#fbbf24',
  low_block: '#d97706',
  offensive_transition: '#22c55e',
  defensive_transition: '#84cc16',
  offensive_set_piece: '#a78bfa',
  defensive_set_piece: '#c084fc',
  none: '#64748b',
};

function contextOptionLabel(option) {
  const team = option.team_name || option.teamName || option.clubName || 'Equipo';
  const season = option.label || option.seasonLabel || '';
  const closed = option.status === 'closed' || option.seasonStatus === 'closed';
  return `${team}${season ? ` · ${season}` : ''}${closed ? ' · Cerrada' : ''}`;
}

function MicrocycleChart({ rows }) {
  if (!rows.length) return <p className="mt-4 rounded-xl bg-white/[0.03] p-4 text-sm text-slate-400">No hay datos de microciclos en este periodo.</p>;
  const width = Math.max(680, rows.length * 86 + 72);
  const height = 270;
  const left = 58;
  const right = 18;
  const top = 26;
  const bottom = 48;
  const chartHeight = height - top - bottom;
  const chartWidth = width - left - right;
  const maximum = Math.max(1, ...rows.map(row => row.minutes));
  const tickStep = Math.ceil(maximum / 4);
  const chartMaximum = tickStep * 4;
  const columnStep = chartWidth / rows.length;
  const barWidth = Math.min(42, columnStep * 0.56);

  return <div className="mt-4 overflow-x-auto" aria-label="Volumen registrado por microciclo">
    <svg role="img" aria-label="Columnas de volumen registrado por microciclo" viewBox={`0 0 ${width} ${height}`} style={{ minWidth: `${width}px`, width: '100%' }}>
      {[0, 1, 2, 3, 4].map(tick => {
        const value = chartMaximum * tick / 4;
        const y = top + chartHeight - chartHeight * tick / 4;
        return <g key={tick}>
          <line x1={left} x2={width - right} y1={y} y2={y} stroke="rgba(148,163,184,0.2)" strokeDasharray={tick ? '3 5' : undefined} />
          <text x={left - 10} y={y + 4} textAnchor="end" fill="#94a3b8" fontSize="11">{number(value)}</text>
        </g>;
      })}
      <text x="15" y={top + chartHeight / 2} transform={`rotate(-90 15 ${top + chartHeight / 2})`} textAnchor="middle" fill="#94a3b8" fontSize="11">Minutos</text>
      {rows.map((row, index) => {
        const value = Number(row.minutes) || 0;
        const barHeight = value / chartMaximum * chartHeight;
        const x = left + columnStep * index + (columnStep - barWidth) / 2;
        const y = top + chartHeight - barHeight;
        return <g key={row.key}>
          <title>{`${row.label}: ${number(value)} min · ${row.sessions} sesiones · ${row.count} actividades`}</title>
          <rect x={x} y={y} width={barWidth} height={Math.max(0, barHeight)} rx="5" fill="#38bdf8" opacity="0.88" />
          <text x={x + barWidth / 2} y={Math.max(top - 5, y - 7)} textAnchor="middle" fill="#e2e8f0" fontSize="11">{number(value)}</text>
          <text x={left + columnStep * index + columnStep / 2} y={height - 17} textAnchor="middle" fill="#cbd5e1" fontSize="11">{row.key === 'none' ? 'Sin MC' : `MC ${row.key}`}</text>
        </g>;
      })}
    </svg>
  </div>;
}

function DistributionDonut({ title, rows, total, colorFor, emptyMessage }) {
  const visible = rows.filter(row => row.count > 0).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  let offset = 0;
  return <section className="min-w-0 rounded-xl border border-white/[0.08] bg-slate-950/20 p-3 sm:p-4">
    <h4 className="text-sm font-bold text-white">{title}</h4>
    {!total || !visible.length ? <p className="mt-4 text-sm text-slate-400">{emptyMessage}</p> : <div className="mt-3 grid items-center gap-4 sm:grid-cols-[145px_1fr]">
      <div className="mx-auto w-36">
        <svg viewBox="0 0 100 100" role="img" aria-label={`Distribución de ${title.toLowerCase()}`}>
          <circle cx="50" cy="50" r="36" fill="none" stroke="rgba(148,163,184,0.12)" strokeWidth="15" />
          {visible.map(row => {
            const percentage = row.count / total * 100;
            const segment = <circle key={row.key} cx="50" cy="50" r="36" pathLength="100" fill="none"
              stroke={colorFor(row)} strokeWidth="15" strokeDasharray={`${percentage} ${100 - percentage}`}
              strokeDashoffset={-offset} transform="rotate(-90 50 50)">
              <title>{`${row.label}: ${row.count} (${number(percentage)} %)`}</title>
            </circle>;
            offset += percentage;
            return segment;
          })}
          <text x="50" y="47" textAnchor="middle" fill="#f8fafc" fontSize="17" fontWeight="700">{total}</text>
          <text x="50" y="60" textAnchor="middle" fill="#94a3b8" fontSize="7">actividades</text>
        </svg>
      </div>
      <ul className="space-y-2">
        {visible.map(row => <li key={row.key} className="flex items-start justify-between gap-3 text-xs">
          <span className="flex min-w-0 items-start gap-2 text-slate-300">
            <span className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: colorFor(row) }} />
            <span>{row.label}</span>
          </span>
          <span className="shrink-0 text-right font-semibold text-slate-200">{row.count} · {number(row.count / total * 100)} %</span>
        </li>)}
      </ul>
    </div>}
  </section>;
}

function TaskTypesPanel({
  rows, total, quality, activities, freeActivities, unclassifiedActivities, client, ctsId,
  canWrite, permissionError, onSaved, classifying, onToggleClassification, onShowUnclassified,
  objectiveCatalog, objectiveAssignments, classificationFocus, onClearFocus,
}) {
  const [metric, setMetric] = useState('count');
  const sorted = [...rows].sort((a, b) => b[metric] - a[metric] || a.label.localeCompare(b.label));
  const maximum = Math.max(1, ...sorted.map(row => row[metric]));
  const classifiedCount = Math.max(0, total - quality.missingType);
  const readOnlyUnclassified = unclassifiedActivities.filter(item => item.readOnly);

  return <section id="unclassified-activities" className={panel}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 className="text-lg font-black">Tipologías de tareas</h3>
        <p className="mt-1 text-xs text-slate-400">{classifiedCount} de {total} actividades con tipología válida.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-xl border border-white/10 bg-slate-950/30 p-1" aria-label="Métrica del gráfico de tipologías">
          {[
            ['count', 'Frecuencia'],
            ['minutes', 'Minutos'],
          ].map(([value, label]) => <button key={value} type="button" aria-pressed={metric === value}
            className={`rounded-lg px-3 py-2 text-xs font-bold ${metric === value ? 'bg-caudal-electric text-slate-950' : 'text-slate-300 hover:bg-white/10'}`}
            onClick={() => setMetric(value)}>{label}</button>)}
        </div>
        <button type="button" aria-expanded={classifying} onClick={onToggleClassification}
          className="min-h-10 rounded-xl border border-white/15 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-white/10">
          {classifying ? 'Cerrar clasificación' : 'Ver y corregir actividades'}
        </button>
      </div>
    </div>

    {sorted.length ? <div className="mt-4 space-y-3" aria-label={`Tipologías ordenadas por ${metric === 'count' ? 'frecuencia' : 'minutos asociados'}`}>
      {sorted.map(row => <div key={row.key} className="grid gap-1.5 sm:grid-cols-[minmax(150px,1fr)_minmax(120px,2fr)_auto] sm:items-center sm:gap-4">
        <span className="min-w-0 truncate text-sm font-semibold text-slate-200" title={row.label}>{row.label}</span>
        <div className="h-2.5 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full transition-[width]" style={{ width: `${row[metric] / maximum * 100}%`, backgroundColor: row.color || '#38bdf8' }} />
        </div>
        <span className="text-xs text-slate-300 sm:text-right">
          <strong className="text-white">{metric === 'count' ? row.count : `${number(row.minutes)} min`}</strong>
          <span className="ml-2">{number(total ? row.count / total * 100 : 0)} % del total</span>
        </span>
      </div>)}
    </div> : <p className="mt-4 rounded-xl bg-white/[0.03] p-4 text-sm text-slate-400">No hay actividades con tipología válida en este periodo.</p>}

    <details className="mt-4 border-t border-white/10 pt-3">
      <summary className="cursor-pointer text-xs font-bold text-slate-300">Ver detalle de tipologías</summary>
      <p className="mt-3 text-xs text-slate-400">Los porcentajes se calculan sobre todas las actividades filtradas. Las actividades sin tipología válida no aparecen en este ranking. Los minutos asociados pueden derivarse del slot y no representan tiempo exclusivo ni carga física.</p>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[620px] text-left text-xs">
          <thead className="text-slate-400"><tr>{['Tipología', 'Actividades', '% del total', 'Minutos asociados', 'Última fecha'].map(label => <th className="p-2" key={label}>{label}</th>)}</tr></thead>
          <tbody>{sorted.map(row => <tr key={row.key} className="border-t border-white/[0.08]">
            <td className="p-2"><span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: row.color }} />{row.label}</td>
            <td className="p-2">{row.count}</td>
            <td className="p-2">{number(total ? row.count / total * 100 : 0)} %</td>
            <td className="p-2">{number(row.minutes)}{row.unknownMinutes ? ` + ? (${row.unknownMinutes})` : ''}</td>
            <td className="p-2">{row.lastDate || '—'}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </details>

    {quality.missingType > 0 && <div className="mt-4 rounded-xl border border-amber-300/20 bg-amber-300/[0.07] p-3 text-xs text-amber-100">
      <p className="font-bold">{quality.missingType} {quality.missingType === 1 ? 'actividad sin tipología válida' : 'actividades sin tipología válida'} · {number(quality.unclassifiedMinutes)} min asociados.</p>
      <p className="mt-1 text-amber-100/80">No se incluyen en el ranking hasta que tengan una tipología válida.{quality.unclassifiedUnknownMinutes ? ` Minutos indeterminados en ${quality.unclassifiedUnknownMinutes} actividades.` : ''}</p>
      <button type="button" onClick={onShowUnclassified} className="mt-2 rounded-lg border border-amber-100/40 px-3 py-2 font-bold hover:bg-amber-100/10">
        Ver y corregir actividades
      </button>
    </div>}

    {classifying && <div className="mt-4 border-t border-white/10 pt-4">
      {permissionError && <p role="alert" className="mb-3 text-sm text-red-200">{permissionError}</p>}
      <RealizedActivityObjectives key={ctsId} client={client} ctsId={ctsId} activities={activities}
        canClassify={canWrite} onClassified={onSaved}
        catalog={objectiveCatalog} assignments={objectiveAssignments}
        focus={classificationFocus} onClearFocus={onClearFocus}
        fallback={freeActivities.length > 0 && <FreeActivityClassificationList activities={freeActivities}
          client={client} ctsId={ctsId} canWrite={canWrite} onSaved={onSaved} />} />
      {!canWrite && <p className="mb-3 rounded-lg border border-amber-300/20 bg-amber-300/[0.06] p-3 text-xs text-amber-100">Consulta de solo lectura: la clasificación requiere permiso vigente y una temporada abierta.</p>}
      {readOnlyUnclassified.length > 0 && <div className="mt-3 rounded-xl border border-white/10 bg-slate-950/20 p-3">
        <h4 className="text-sm font-bold">Actividades históricas sin tipología válida</h4>
        <p className="mt-1 text-xs text-slate-400">Se muestran para localizar los registros. Sus snapshots no son editables desde el mecanismo actual. Corregirlos requeriría un registro de correcciones separado y auditable, sin reescribir el snapshot.</p>
        <ul className="mt-2 space-y-2 text-xs text-slate-300">
          {readOnlyUnclassified.map(item => <li key={`${item.sessionId}:${item.id}`}>
            <details className="rounded-lg bg-white/[0.03] px-3 py-2">
              <summary className="cursor-pointer font-semibold">{item.date} · {item.sessionNumber == null ? 'Sesión sin número' : `Sesión n.º ${item.sessionNumber}`} · {item.displayName}</summary>
              <div className="mt-2 space-y-1 text-slate-400">
                <p>Duración: {item.minutes == null ? `No determinada${item.slotMinutes == null ? '' : ` · franja: ${item.slotMinutes} min`}` : `${item.minutes} min · ${item.minuteSource}`}</p>
                <p>Clasificación actual: {item.typeLabel} · {item.phaseLabel} · {item.momentLabel}</p>
                <p>Este registro pertenece a un snapshot histórico y no se modifica desde aquí.</p>
              </div>
            </details>
          </li>)}
        </ul>
      </div>}
    </div>}
  </section>;
}

function QualityPanel({ quality, classificationPermissionError, activityCount, onShowUnclassified }) {
  const hasIssues = quality.pendingReview + quality.missingType + quality.missingPhase + quality.missingMoment
    + quality.indeterminate + quality.invalidDuration + quality.invalidSlots > 0;
  return <details className={panel}>
    <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
      <span className="text-lg font-black">Calidad del registro</span>
      <span className="text-xs text-slate-400">{hasIssues ? 'Indicadores para revisar' : activityCount ? 'Sin incidencias detectadas' : 'Sin datos para revisar'}</span>
    </summary>
    <div className="mt-4 border-t border-white/10 pt-4">
      {classificationPermissionError && <p role="alert" className="mb-3 text-sm text-red-200">{classificationPermissionError}</p>}
      <p className="mb-3 text-xs leading-5 text-slate-400">La revisión manual solo contabiliza actividades con estado de revisión. La tipología válida se evalúa sobre todas las actividades; por eso ambos totales pueden diferir.</p>
      {quality.missingType > 0 && <button type="button" onClick={onShowUnclassified}
        className="mb-3 rounded-xl border border-amber-300/30 px-3 py-2 text-xs font-bold text-amber-100 hover:bg-amber-300/10">
        Ver actividades sin tipología válida ({quality.missingType})
      </button>}
      <ul className="grid gap-x-6 gap-y-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
        {[
          ['Pendientes de revisión manual', quality.pendingReview],
          ['Revisadas manualmente', quality.reviewedFree],
          ['Sin tipología válida', quality.missingType],
          ['Tipología vacía', quality.noType],
          ['Tipología no normalizada', quality.unnormalizedType],
          ['Sin fase', quality.missingPhase],
          ['Sin momento', quality.missingMoment],
          ['Sin minutos propios válidos', quality.withoutOwn],
          ['Minutos derivados del slot', quality.derived],
          ['Minutos indeterminados', quality.indeterminate],
          ['Duraciones incoherentes de actividad', quality.invalidDuration],
          ['Slots con duración inválida', quality.invalidSlots],
        ].map(([label, value]) => <li key={label} className="flex justify-between gap-3 border-b border-white/[0.06] py-1.5 text-slate-300">
          <span>{label}</span><strong className="text-white">{value}</strong>
        </li>)}
      </ul>
      <p className="mt-4 text-xs text-slate-400">Las duraciones incoherentes se señalan sin corregir los registros. Los contenidos técnicos y tácticos de texto libre todavía no se agregan.</p>
    </div>
  </details>;
}

export default function GroupTrainingAnalysis({
  client,
  context,
  contextOptions = [],
  selectedContextId,
  onContextChange,
}) {
  const [state, setState] = useState({ status: 'loading' });
  const [filters, setFilters] = useState({ from: '', to: '', mc: '' });
  const [reload, setReload] = useState(0);
  const [classifying, setClassifying] = useState(false);
  const [classificationFocus, setClassificationFocus] = useState(null);
  const objectiveCatalog = useObjectiveCatalog(client, context.id);
  useEffect(() => { setClassificationFocus(null); setClassifying(false); }, [context.id]);
  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    setFilters({ from: '', to: '', mc: '' });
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
    ? 'lg:grid-cols-[minmax(170px,1.4fr)_repeat(3,minmax(110px,1fr))_auto_auto] xl:grid-cols-[minmax(220px,1.8fr)_repeat(3,minmax(130px,1fr))_auto_auto]'
    : 'lg:grid-cols-[repeat(3,minmax(110px,1fr))_auto_auto] xl:grid-cols-[repeat(3,minmax(130px,1fr))_auto_auto]';
  const onSaved = (id, value) => setState(current => current.ctsId === context.id ? ({
    ...current,
    data: {
      ...current.data,
      items: current.data.items.map(item => item.id === id ? { ...item, statistical_classification: value } : item),
    },
  }) : current);
  const showUnclassified = () => {
    setClassificationFocus(null);
    setClassifying(true);
    document.getElementById('unclassified-activities')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const openActivityClassification = itemId => {
    setClassificationFocus({ ctsId: context.id, itemId });
    setClassifying(true);
  };

  return <div className="space-y-4 sm:space-y-5">
    <header>
      <p className="text-xs font-black uppercase tracking-[0.24em] text-blue-300">Análisis Grupal</p>
      <h2 className="mt-1 text-2xl font-black text-white">Entrenamientos</h2>
      {!canChangeContext && <p className="mt-1 text-sm text-slate-400">{context.teamName} · {context.seasonLabel} · Solo sesiones realizadas</p>}
    </header>

    <section className={`${panel} grid gap-3 md:grid-cols-2 ${filtersGridColumns} xl:items-end`} aria-label="Filtros de entrenamientos">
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
      <label className="grid gap-1.5 text-[11px] font-black uppercase tracking-[0.12em] text-slate-400">
        Microciclo
        <select className={input} value={filters.mc} onChange={event => field('mc', event.target.value)}>
          <option value="">Todos</option>
          {all?.microcycles.map(mc => <option key={mc.key} value={mc.key}>{mc.label}</option>)}
        </select>
      </label>
      <button type="button" className={`${input} whitespace-nowrap font-bold text-slate-200 hover:bg-white/10`} onClick={() => setFilters({ from: '', to: '', mc: ''})}>Temporada completa</button>
      <button type="button" className={`${input} whitespace-nowrap font-bold text-slate-200 hover:bg-white/10`} onClick={() => setReload(value => value + 1)}>Actualizar</button>
    </section>

    {invalidRange && <p role="alert" className="rounded-xl border border-red-300/20 bg-red-300/10 p-3 text-sm text-red-100">El intervalo de fechas no es válido.</p>}
    {state.status === 'loading' && <p role="status" className={`${panel} text-sm text-slate-400`}>Cargando entrenamientos…</p>}
    {state.status === 'error' && <p role="alert" className={`${panel} text-sm text-red-200`}>{state.message}</p>}

    {state.status === 'ready' && state.ctsId === context.id && !invalidRange && stats && <>
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Indicadores principales de entrenamientos">
        {[
          ['Sesiones realizadas', stats.sessionCount, 'En el periodo seleccionado'],
          ['Volumen registrado', `${number(stats.minutes)} min`, `${number(stats.minutes / 60)} h de slots`],
          ['Actividades', stats.activityCount, 'En las sesiones realizadas'],
          ['Media por sesión', `${number(stats.average)} min`, 'Volumen registrado / sesiones realizadas'],
        ].map(([label, value, hint]) => <article className={`${panel} min-w-0`} key={label}>
          <p className="text-[10px] font-black uppercase tracking-[0.12em] text-slate-400">{label}</p>
          <p className="mt-2 break-words text-xl font-black text-white sm:text-2xl">{value}</p>
          <p className="mt-1 text-[11px] text-slate-500">{hint}</p>
        </article>)}
      </section>
      {!stats.sessionCount && <p className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm text-slate-400">No hay sesiones realizadas para estos filtros. Los indicadores están a cero y no hay datos para las distribuciones.</p>}

      <section className={panel}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-lg font-black">Evolución por microciclos</h3>
            <p className="mt-1 text-xs text-slate-400">Volumen registrado en minutos y actividades incluidas en cada microciclo.</p>
          </div>
          <p className="text-xs font-semibold text-slate-400">Total del periodo: {number(stats.minutes)} min</p>
        </div>
        <MicrocycleChart rows={stats.microcycles} />
        <details className="mt-3 border-t border-white/10 pt-3">
          <summary className="cursor-pointer text-xs font-bold text-slate-300">Ver datos por microciclo</summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[480px] text-left text-xs">
              <thead className="text-slate-400"><tr>{['Microciclo', 'Sesiones', 'Actividades', 'Volumen registrado'].map(label => <th className="p-2" key={label}>{label}</th>)}</tr></thead>
              <tbody>{stats.microcycles.map(mc => <tr className="border-t border-white/[0.08]" key={mc.key}>
                <td className="p-2">{mc.label}</td><td className="p-2">{mc.sessions}</td><td className="p-2">{mc.count}</td><td className="p-2">{number(mc.minutes)} min</td>
              </tr>)}</tbody>
            </table>
          </div>
        </details>
      </section>

      <TaskTypesPanel rows={stats.types} total={stats.activityCount} quality={stats.quality}
        activities={stats.activities} freeActivities={stats.freeActivities}
        unclassifiedActivities={stats.unclassifiedActivities} client={client} ctsId={context.id}
        canWrite={state.data.canClassify} permissionError={state.data.classificationPermissionError} onSaved={onSaved}
        classifying={classifying} onToggleClassification={() => { setClassificationFocus(null); setClassifying(value => !value); }}
        onShowUnclassified={showUnclassified}
        objectiveCatalog={objectiveCatalog} objectiveAssignments={objectiveAssignments}
        classificationFocus={classificationFocus?.ctsId === context.id ? classificationFocus : null}
        onClearFocus={() => setClassificationFocus(null)} />

      <TrainingObjectivesAnalysis key={context.id} className={panel} catalog={objectiveCatalog}
        activities={stats.activities} assignments={objectiveAssignments} onOpenActivity={openActivityClassification} />

      <div className="grid gap-4 lg:grid-cols-2">
        <DistributionDonut title="Fases del juego" rows={stats.phases} total={stats.phaseActivityCount}
          colorFor={row => phaseColors[row.key] || phaseColors.none}
          emptyMessage="No hay actividades con una fase válida en estos filtros." />
        <DistributionDonut title="Momentos del juego" rows={stats.moments} total={stats.momentActivityCount}
          colorFor={row => momentColors[row.key.split(':').at(-1)] || momentColors.none}
          emptyMessage="No hay actividades con fase y momento válidos en estos filtros." />
      </div>

      <QualityPanel quality={stats.quality} activityCount={stats.activityCount}
        classificationPermissionError={state.data.classificationPermissionError} onShowUnclassified={showUnclassified} />
    </>}
  </div>;
}
