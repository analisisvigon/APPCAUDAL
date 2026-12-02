import React, { useEffect, useMemo, useState } from 'react';
import { loadGroupTraining } from '../data/groupTrainingStore.js';
import { aggregateGroupTraining } from '../utils/groupTrainingAnalysis.js';
import FreeActivityClassificationList from './FreeActivityClassificationList.jsx';

const panel = 'rounded-2xl border border-white/10 bg-white/5 p-5';
const input = 'rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-white';
const number = value => new Intl.NumberFormat('es', { maximumFractionDigits: 1 }).format(value);
function Bars({ rows, field, label }) {
  const maximum = Math.max(1, ...rows.map(r => r[field]));
  return <div className="my-4 space-y-3" aria-label={label}>{rows.map(row => <div key={row.key}>
    <div className="flex justify-between gap-3 text-sm"><span>{row.label}</span><span>{number(row[field])}</span></div>
    <div className="mt-1 h-2 rounded bg-white/10"><div className="h-2 rounded bg-blue-400" style={{ width: `${row[field] / maximum * 100}%` }} /></div>
  </div>)}</div>;
}
function Categories({ title, rows, total, charts = false }) {
  const [sort, setSort] = useState('count');
  const sorted = [...rows].sort((a, b) => sort === 'lastDate' ? b.lastDate.localeCompare(a.lastDate) : b[sort] - a[sort] || a.label.localeCompare(b.label));
  return <section className={panel}><div className="flex flex-wrap justify-between gap-3"><h3 className="text-lg font-bold">{title}</h3>
    <label className="text-sm">Ordenar <select className={input} value={sort} onChange={e => setSort(e.target.value)}><option value="count">Frecuencia</option><option value="minutes">Minutos</option><option value="lastDate">Última fecha</option></select></label></div>
    {charts && <div className="grid gap-6 md:grid-cols-2"><div><h4>Frecuencia</h4><Bars rows={sorted} field="count" label="Frecuencia por tipo" /></div><div><h4>Minutos asociados</h4><Bars rows={sorted} field="minutes" label="Minutos por tipo" /></div></div>}
    <p className="my-3 text-xs text-slate-400">Porcentajes sobre las {total} actividades filtradas. Los minutos asociados no son tiempo exclusivo ni carga física. «?» indica actividades con minutos indeterminados.</p>
    <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['Categoría', 'Frecuencia', '% actividades', 'Minutos asociados', 'Última fecha'].map(t => <th className="p-2" key={t}>{t}</th>)}</tr></thead><tbody>{sorted.map(row => <tr className="border-t border-white/10" key={row.key}><td className="p-2">{row.label}</td><td className="p-2">{row.count}</td><td className="p-2">{number(total ? row.count / total * 100 : 0)} %</td><td className="p-2">{number(row.minutes)}{row.unknownMinutes ? ` + ? (${row.unknownMinutes})` : ''}</td><td className="p-2">{row.lastDate || '—'}</td></tr>)}</tbody></table></div>
  </section>;
}
export default function GroupTrainingAnalysis({ client, context }) {
  const [state, setState] = useState({ status: 'loading' });
  const [filters, setFilters] = useState({ from: '', to: '', mc: '' });
  const [reload, setReload] = useState(0);
  const [classifying, setClassifying] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    setFilters({ from: '', to: '', mc: '' });
    loadGroupTraining(client, context.id).then(data => {
      if (!cancelled) setState({ status: 'ready', data, ctsId: context.id });
    }).catch(error => { if (!cancelled) setState({ status: 'error', message: error.message || 'No se pudieron consultar los entrenamientos.' }); });
    return () => { cancelled = true; };
  }, [client, context.id, reload]);
  const all = useMemo(() => state.data && aggregateGroupTraining(state.data, context.id), [state.data, context.id]);
  const stats = useMemo(() => state.data && aggregateGroupTraining(state.data, context.id, filters), [state.data, context.id, filters]);
  const invalidRange = filters.from && filters.to && filters.from > filters.to;
  const field = (key, value) => setFilters(current => ({ ...current, [key]: value }));
  return <div className="space-y-5"><header><p className="text-xs uppercase tracking-widest text-blue-300">Análisis Grupal</p><h2 className="text-2xl font-black">Entrenamientos</h2><p className="text-sm text-slate-400">{context.teamName} · {context.seasonLabel} · Solo sesiones realizadas</p></header>
    <div className={`${panel} flex flex-wrap items-end gap-4`}><label className="grid gap-1 text-sm">Desde<input className={input} type="date" value={filters.from} onChange={e => field('from', e.target.value)} /></label><label className="grid gap-1 text-sm">Hasta<input className={input} type="date" value={filters.to} onChange={e => field('to', e.target.value)} /></label><label className="grid gap-1 text-sm">Microciclo<select className={input} value={filters.mc} onChange={e => field('mc', e.target.value)}><option value="">Todos</option>{all?.microcycles.map(mc => <option key={mc.key} value={mc.key}>{mc.label}</option>)}</select></label><button className={input} onClick={() => setFilters({ from: '', to: '', mc: '' })}>Temporada completa</button><button className={input} onClick={() => setReload(n => n + 1)}>Actualizar</button></div>
    {invalidRange && <p role="alert">El intervalo de fechas no es válido.</p>}
    {state.status === 'loading' && <p role="status">Cargando entrenamientos…</p>}
    {state.status === 'error' && <p role="alert" className="text-red-200">{state.message}</p>}
    {state.status === 'ready' && state.ctsId === context.id && !invalidRange && stats && <>
      {!stats.sessionCount ? <p className={panel}>No hay sesiones realizadas para estos filtros.</p> : <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[
          ['Sesiones realizadas', stats.sessionCount], ['Volumen registrado', `${number(stats.minutes)} min · ${number(stats.minutes / 60)} h`], ['Actividades', stats.activityCount], ['Media por sesión', `${number(stats.average)} min`], ['Tareas de Biblioteca', stats.libraryCount], ['Actividades libres', stats.freeCount], ['Sin clasificar por tipo', stats.quality.missingType],
        ].map(([label, value]) => <article className={panel} key={label}><p className="text-sm text-slate-400">{label}</p><p className="mt-2 text-xl font-bold">{value}</p></article>)}</div>
        <section className={panel}><h3 className="text-lg font-bold">Evolución por microciclos</h3><Bars rows={stats.microcycles} field="minutes" label="Volumen por microciclo" /><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['Microciclo', 'Sesiones', 'Actividades', 'Volumen registrado (min)'].map(t => <th className="p-2" key={t}>{t}</th>)}</tr></thead><tbody>{stats.microcycles.map(mc => <tr className="border-t border-white/10" key={mc.key}><td className="p-2">{mc.label}</td><td>{mc.sessions}</td><td>{mc.count}</td><td>{number(mc.minutes)}</td></tr>)}</tbody></table></div></section>
        <Categories title="Tipología de tareas" rows={stats.types} total={stats.activityCount} charts />
        <Categories title="Fases del juego" rows={stats.phases} total={stats.activityCount} />
        {stats.phases.map(phase => <Categories key={phase.key} title={`Momentos · ${phase.label}`} rows={stats.moments.filter(moment => moment.key.startsWith(`${phase.key}:`))} total={stats.activityCount} />)}
        <section className={panel}><h3 className="text-lg font-bold">Calidad del registro</h3>
          {state.data.classificationPermissionError && <p role="alert">{state.data.classificationPermissionError}</p>}
          <button type="button" className="my-3 rounded-xl border border-white/20 px-3 py-2" onClick={() => setClassifying(value => !value)}>Clasificar actividades</button>
          {classifying && <FreeActivityClassificationList activities={stats.freeActivities} client={client} ctsId={context.id} canWrite={state.data.canClassify} onSaved={(id, value) => setState(current => ({ ...current, data: { ...current.data, items: current.data.items.map(item => item.id === id ? { ...item, statistical_classification: value } : item) } }))} />}
          <ul className="mt-3 grid gap-2 text-sm sm:grid-cols-2">{[
          ['Pendientes de revisión manual', stats.quality.pendingReview], ['Revisadas manualmente', stats.quality.reviewedFree], ['Sin tipo normalizado', stats.quality.missingType], ['Sin fase', stats.quality.missingPhase], ['Sin momento', stats.quality.missingMoment], ['Sin minutos propios válidos', stats.quality.withoutOwn], ['Minutos derivados del slot', stats.quality.derived], ['Minutos indeterminados', stats.quality.indeterminate], ['Duraciones incoherentes de actividad', stats.quality.invalidDuration], ['Slots con duración inválida', stats.quality.invalidSlots],
        ].map(([label, value]) => <li key={label}>{label}: <strong>{value}</strong></li>)}</ul><p className="mt-4 text-xs text-slate-400">Las duraciones incoherentes se señalan sin corregir los registros. Los contenidos técnicos y tácticos de texto libre todavía no se agregan.</p></section>
      </>}
    </>}
  </div>;
}
