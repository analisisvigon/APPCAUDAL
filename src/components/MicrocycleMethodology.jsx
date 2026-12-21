import { useEffect, useMemo, useRef, useState } from 'react';
import { buildMicrocycleMethodology, methodologyMatrix, METHODOLOGY_VIEWS, METHODOLOGY_METRICS } from '../utils/microcycleMethodology.js';
import { trainingObjectiveFamilyColor } from '../utils/trainingObjectivePresentation.js';
import RealizedActivityObjectives from './training/RealizedActivityObjectives.jsx';

const panel = 'rounded-2xl border border-white/10 bg-white/[0.04] p-4 sm:p-5';
const control = 'rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-sm text-white';
const fmt = (value, metric) => value == null ? '—' : `${new Intl.NumberFormat('es', { maximumFractionDigits: 1 }).format(value)}${metric === 'percentage' ? ' %' : ''}`;
const viewName = key => METHODOLOGY_VIEWS.find(([id]) => id === key)?.[1];
const colors = { build_up: '#38bdf8', creation: '#818cf8', finishing: '#f472b6', high_block: '#f59e0b', mid_block: '#fbbf24', low_block: '#d97706', offensive_transition: '#22c55e', defensive_transition: '#84cc16', offensive_set_piece: '#a78bfa', defensive_set_piece: '#c084fc', offensive: '#38bdf8', defensive: '#f59e0b', transition: '#22c55e', set_piece: '#a78bfa' };
function MetricSelect({ value, onChange, rankings = false }) {
  return <select aria-label="Métrica" className={control} value={value} onChange={event => onChange(event.target.value)}>
    {[...METHODOLOGY_METRICS, ...(rankings ? [['sessions', 'Sesiones']] : [])].map(([key, label]) => <option key={key} value={key}>{label}</option>)}
  </select>;
}
function Bars({ title, view, metric, onSelect, ranking = false }) {
  const [expanded, setExpanded] = useState(false);
  const rows = [...view.rows].sort((a,b) => (b[metric] ?? -1) - (a[metric] ?? -1) || a.label.localeCompare(b.label, 'es'));
  const max = Math.max(1, ...rows.map(row => row[metric] || 0));
  return <div className="min-w-0 space-y-3">
    <h4 className="font-bold text-white">{title}</h4>
    <p className="text-xs text-slate-400">{view.validCount} con registro válido · {view.missing} sin información válida · Denominador del porcentaje: {view.denominator} actividades</p>
    {!rows.length && <p className="text-sm text-slate-400">Sin contenidos registrados.</p>}
    {(ranking && !expanded ? rows.slice(0, 10) : rows).map(row => <div key={row.key} className="grid gap-1 sm:grid-cols-[minmax(130px,1fr)_minmax(80px,1fr)_auto] sm:items-center">
      <button type="button" className="text-left text-sm font-semibold break-words hover:underline" onClick={() => onSelect(row.key)}>{row.label}</button>
      <div className="h-2.5 rounded bg-white/10"><div className="h-full rounded" style={{ width: `${(row[metric] || 0) / max * 100}%`, backgroundColor: row.color || colors[row.key] || colors[row.key.split(':').at(-1)] || (ranking ? trainingObjectiveFamilyColor(null, row.key, row.label) : '#38bdf8') }} /></div>
      <span className="text-xs text-slate-300"><strong>{fmt(row[metric], metric)}</strong>{ranking && <span className="block">{row.count} act. · {fmt(row.minutes)} min · {row.sessions} sesiones · {fmt(row.percentage, 'percentage')}</span>}{row.unknownMinutes > 0 && <span className="block">{row.unknownMinutes} sin minutos</span>}</span>
    </div>)}
    {ranking && rows.length > 10 && <button className={control} onClick={() => setExpanded(value => !value)}>{expanded ? 'Mostrar 10' : `Mostrar ${rows.length}`}</button>}
  </div>;
}
export default function MicrocycleMethodology({ stats, client, ctsId, assignments, catalog, canClassify, correctionsSupported, onClassified, scope = 'microcycle', onScopeChange, onOpenClassification, periodTypes, periodObjectives, periodPhases }) {
  const model = useMemo(() => buildMicrocycleMethodology(stats, assignments.rows), [stats, assignments.rows]);
  const [selected, setSelected] = useState('');
  const [metric, setMetric] = useState('minutes');
  const [rankMetric, setRankMetric] = useState('count');
  const [matrixView, setMatrixView] = useState('types');
  const [matrixMetric, setMatrixMetric] = useState('minutes');
  const [detail, setDetail] = useState(null);
  const detailRef = useRef(null);
  useEffect(() => { if (detail) detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [detail]);
  const profile = model.profiles.find(row => row.key === selected) || model.profiles.filter(row => row.key !== 'none').at(-1) || model.profiles.at(-1);
  const period = scope === 'period' || !profile;
  const matrix = methodologyMatrix(model, matrixView, matrixMetric);
  const maximum = Math.max(1, ...matrix.rows.flatMap(row => row.values.map(value => value || 0)));
  const detailProfile = detail && model.profiles.find(row => row.key === detail.cycle);
  const detailRow = detailProfile?.views[detail.view].rows.find(row => row.key === detail.key);
  const show = (view, key, cycle = profile.key) => setDetail({ view, key, cycle });
  const objectiveDetail = detail && ['objectives', 'families'].includes(detail.view);
  const bars = (view, rank = false) => profile && <Bars title={viewName(view)} view={profile.views[view]} metric={rank ? rankMetric : metric} ranking={rank} onSelect={key => show(view, key)} />;
  return <section className={panel} aria-label="Análisis metodológico por microciclo">
    <details open className="space-y-3"><summary className="cursor-pointer text-lg font-black">Perfil metodológico por microciclo</summary>
      {onScopeChange && <div className="flex flex-wrap items-center gap-2 text-sm"><label>Alcance de los gráficos <select className={control} value={period ? 'period' : 'microcycle'} onChange={event => { onScopeChange(event.target.value); setDetail(null); }}><option value="microcycle" disabled={!profile}>Microciclo seleccionado</option><option value="period">Periodo filtrado</option></select></label><button type="button" className={control} onClick={onOpenClassification}>Ver y corregir actividades</button></div>}
      {profile ? <><label className="flex flex-wrap items-center gap-2 text-sm">Microciclo<select className={control} value={profile.key} onChange={event => { setSelected(event.target.value); setDetail(null); }}>{model.profiles.map(row => <option key={row.key} value={row.key}>{row.label}</option>)}</select></label>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4 text-sm">{[
        ['Intervalo', `${profile.from} – ${profile.to}`], ['Sesiones realizadas', profile.sessions], ['Actividades realizadas', profile.count], ['Volumen total', `${fmt(profile.minutes)} min`],
        ['Tipología predominante', profile.views.types.rows[0]?.label], ['Fase predominante', profile.views.phases.rows[0]?.label], ['Momento predominante', profile.views.moments.rows[0]?.label], ['Objetivos más trabajados', profile.views.objectives.rows.slice(0,3).map(row => row.label).join(' · ')],
      ].map(([label,value]) => <div className="rounded-xl bg-white/5 p-3" key={label}><p className="text-xs text-slate-400">{label}</p><strong className="break-words">{value || (value === 0 ? 0 : 'Sin datos')}</strong></div>)}</div>
      <p className="text-xs text-slate-400">Predominio por número de actividades. Volumen real de franjas, sin duplicar actividades simultáneas.</p>
      {assignments.loading && <p className="text-xs text-slate-400">Cargando objetivos…</p>}
      {assignments.error && <p role="alert" className="text-xs text-red-200">{assignments.error}</p>}
      {profile.status && <p className="text-xs text-slate-400">Objetivos: {profile.status.classified} clasificadas · {profile.status.pending} pendientes · {profile.status.omitted} omitidas</p>}</> : <p className="text-sm text-slate-400">No hay microciclos con sesiones realizadas en el periodo.</p>}
    </details>
    <details className="mt-4 border-t border-white/10 pt-3"><summary className="cursor-pointer font-bold">Tipologías</summary>{period && periodTypes ? periodTypes : <div className="mt-3 space-y-3"><MetricSelect value={metric} onChange={setMetric} />{bars('types')}</div>}</details>
    <details className="mt-4 border-t border-white/10 pt-3"><summary className="cursor-pointer font-bold">Fases y momentos</summary>{period && periodPhases ? periodPhases : <div className="mt-3 space-y-4"><MetricSelect value={metric} onChange={setMetric} />{bars('phases')}{bars('moments')}</div>}</details>
    <details className="mt-4 border-t border-white/10 pt-3"><summary className="cursor-pointer font-bold">Objetivos y familias</summary>{period && periodObjectives ? periodObjectives : <div className="mt-3 space-y-4"><MetricSelect value={rankMetric} onChange={setRankMetric} rankings /><p className="text-xs text-slate-400">Una actividad puede contribuir a varios objetivos. Los porcentajes pueden superar el 100 %; los minutos son asociados, no volumen exclusivo.</p>{bars('objectives', true)}{bars('families', true)}</div>}</details>
    <details className="mt-4 border-t border-white/10 pt-3"><summary className="cursor-pointer font-bold">Comparativa entre microciclos</summary>
      <div className="mt-3 flex flex-wrap gap-2"><select aria-label="Contenido de comparación" className={control} value={matrixView} onChange={event => setMatrixView(event.target.value)}>{METHODOLOGY_VIEWS.map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select><MetricSelect value={matrixMetric} onChange={setMatrixMetric} /></div>
      <p className="mt-2 text-xs text-slate-400">0 = contenido no trabajado con datos válidos · — = sin datos válidos. * = minutos parciales. Media sobre microciclos con valor conocido. Porcentajes por frecuencia de actividades.</p>
      <div className="mt-3 overflow-x-auto"><table className="w-full min-w-max text-xs"><thead><tr><th className="p-2 text-left">Contenido</th>{matrix.columns.map(c => <th className="p-2" key={c.key}>{c.label}</th>)}<th className="p-2">Total</th><th className="p-2">Media</th></tr></thead><tbody>{matrix.rows.map(row => <tr key={row.key} className="border-t border-white/10"><th className="max-w-56 p-2 text-left whitespace-normal">{row.label}</th>{row.values.map((value,index) => <td className="p-1 text-center" key={matrix.columns[index].key}><button type="button" className="min-w-14 rounded px-2 py-2 font-semibold" style={{ backgroundColor: value == null ? '#1e293b' : `rgba(14,165,233,${0.08 + 0.66 * value / maximum})` }} onClick={() => show(matrixView,row.key,matrix.columns[index].key)}>{fmt(value,matrixMetric)}{matrixMetric === 'minutes' && value != null && matrix.columns[index].views[matrixView].rows.find(item => item.key === row.key)?.unknownMinutes > 0 ? '*' : ''}</button></td>)}<td className="p-2 text-center">{fmt(row.total,matrixMetric)}</td><td className="p-2 text-center">{fmt(row.average,matrixMetric)}</td></tr>)}</tbody></table>{!matrix.rows.length && <p className="text-sm text-slate-400">Sin datos válidos para esta comparación.</p>}</div>
    </details>
    {detailProfile && <section ref={detailRef} className="mt-4 rounded-xl border border-white/15 p-3 space-y-3" aria-label="Detalle metodológico"><div className="flex justify-between gap-2"><h4 className="font-bold">{detailRow?.label || 'Contenido'} · {detailProfile.label}</h4><button className={control} onClick={() => setDetail(null)}>Cerrar detalle</button></div>
      {detailRow?.activities.length ? <RealizedActivityObjectives key={`${detail.cycle}:${detail.view}:${detail.key}`} client={client} ctsId={ctsId} activities={detailRow.activities} canClassify={canClassify} onClassified={onClassified} correctionsSupported={correctionsSupported} objectivesOnly={objectiveDetail} assignments={assignments} catalog={catalog} initialStatus="" /> : <p className="text-sm text-slate-400">{detailProfile.views[detail.view].validCount ? 'No hay actividades de este contenido.' : 'No hay datos válidos.'}</p>}
    </section>}
  </section>;
}
