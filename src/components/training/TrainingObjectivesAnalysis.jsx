import { useId, useMemo, useState } from 'react';
import { aggregateTrainingObjectives } from '../../utils/groupTrainingObjectives.js';
import { trainingObjectiveFamilyColor } from '../../utils/trainingObjectivePresentation.js';
import { activityObjectiveState } from '../../data/trainingObjectiveAssignments.js';

const formatNumber = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
const displayNumber = value => formatNumber.format(value);
const compactSize = 8;
const control = 'rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-sm text-white';
const metrics = [
  ['count', 'Frecuencia'],
  ['minutes', 'Minutos asociados'],
  ['sessions', 'Sesiones'],
];

function ObjectiveActivities({ row, onOpenActivity }) {
  const entries = [...row.activities].sort((a, b) => b.activity.date.localeCompare(a.activity.date) ||
    a.activity.displayName.localeCompare(b.activity.displayName, 'es'));
  return <div className="mt-2 rounded-xl border border-white/10 bg-slate-950/40 p-3">
    <h4 className="text-sm font-bold text-white">Actividades realizadas · {row.name}</h4>
    <p className="mt-1 text-xs text-slate-400">Último microciclo: {row.lastMicrocycle || 'Sin microciclo asignado'}</p>
    <ul className="my-2 flex flex-wrap gap-2 text-xs text-slate-300" aria-label="Evolución por microciclo">
      {row.microcycles.map(mc => <li key={mc.key ?? 'none'} className="rounded border border-white/10 px-2 py-1">
        {mc.label} · {mc.count} act. · {mc.minutes == null ? 'Duración no determinada' : `${displayNumber(mc.minutes)} min asociados`}
      </li>)}
    </ul>
    <ul className="mt-1 divide-y divide-white/10">
      {entries.map(({ activity, primary, familyName }) => <li key={activity.id}
        className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
        <div className="min-w-0">
          <p className="break-words text-sm font-semibold text-slate-200">{activity.displayName}</p>
          <p className="text-xs text-slate-400">
            {activity.date.split('-').reverse().join('/')} · {activity.sessionNumber == null ? 'Sesión sin número' : `Sesión n.º ${activity.sessionNumber}`}
            {activity.mc == null ? '' : ` · MC ${activity.mc}`} · {primary ? 'Principal' : 'Secundario'}
            {familyName ? ` · ${familyName}` : ''}
            {' · '}{activity.minutes == null ? 'Duración no determinada' : `${displayNumber(activity.minutes)} min`}
          </p>
        </div>
        <button type="button" className="rounded-lg border border-white/15 px-2 py-1 text-xs font-bold hover:bg-white/10"
          onClick={() => onOpenActivity(activity.id)} aria-label={`Abrir clasificación de ${activity.displayName}`}>
          Abrir clasificación
        </button>
      </li>)}
    </ul>
  </div>;
}

export default function TrainingObjectivesAnalysis({ className, activities, catalog, assignments, onOpenActivity,
  classificationOpen, onToggleClassification, children }) {
  const headingId = useId();
  const [metric, setMetric] = useState('count');
  const [familyId, setFamilyId] = useState('');
  const [priority, setPriority] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [detailId, setDetailId] = useState('');
  const [detailOpen, setDetailOpen] = useState(false);
  const summary = useMemo(() => assignments.rows && aggregateTrainingObjectives(activities, assignments.rows, { familyId, priority }),
    [activities, assignments.rows, familyId, priority]);
  const familyById = new Map((catalog.families || []).map(family => [family.id, family]));
  const filterFamilies = new Map(familyById);
  for (const family of summary?.families || []) if (!filterFamilies.has(family.id)) filterFamilies.set(family.id, family);
  const familyOptions = [...filterFamilies.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const rows = summary?.rows.slice().sort((a, b) => (b[metric] ?? -1) - (a[metric] ?? -1) ||
    a.name.localeCompare(b.name, 'es') || a.id.localeCompare(b.id)) || [];
  const maximum = rows[0]?.[metric] || 1;
  const loading = catalog.loading || assignments.loading;
  const pending = summary ? activities.filter(item => activityObjectiveState(assignments.rows.get(item.id)) === 'pending').length : 0;
  const omitted = summary ? summary.total - summary.classified - pending : 0;

  return <section className={className} aria-labelledby={headingId}>
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 id={headingId} className="text-lg font-black">Objetivos de entrenamiento</h3>
        {summary && <div className="mt-1 text-xs text-slate-400">
          <p>{summary.classified} de {summary.total} actividades con objetivos registrados.</p>
          <p>{pending} pendientes de revisar · {omitted} omitidas</p>
          {!pending && <p>Todas las actividades del periodo han sido revisadas.</p>}
        </div>}
      </div>
      {catalog.teamId && <button type="button" className={control} aria-expanded={Boolean(classificationOpen)}
        onClick={onToggleClassification}>{classificationOpen ? 'Cerrar clasificación' : 'Clasificar actividades'}</button>}
    </header>
    {loading && <p role="status" className="mt-3 text-sm text-slate-400">Cargando objetivos del periodo…</p>}
    {!loading && (catalog.error || assignments.error) && <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 text-sm text-red-200">
      <p>{catalog.error || assignments.error}</p>
      {assignments.error && <button type="button" className={control} onClick={assignments.refresh}>Reintentar</button>}
    </div>}
    {!loading && !catalog.teamId && !catalog.error && <p className="mt-3 text-sm text-slate-400">
      El análisis de objetivos no está disponible para este equipo y temporada.
    </p>}
    {summary && <>
      {summary.classified ? <>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div className="flex max-w-full flex-wrap gap-1 rounded-xl border border-white/10 bg-slate-950/30 p-1" aria-label="Métrica del ranking">
            {metrics.map(([value, label]) => <button key={value} type="button" aria-pressed={metric === value}
              className={`rounded-lg px-3 py-2 text-xs font-bold ${metric === value ? 'bg-caudal-electric text-slate-950' : 'text-slate-300 hover:bg-white/10'}`}
              onClick={() => setMetric(value)}>{label}</button>)}
          </div>
          <label className="grid gap-1 text-xs text-slate-400">Familia
            <select className={control} value={familyId} onChange={event => { setFamilyId(event.target.value); setDetailId(''); }}>
              <option value="">Todas las familias</option>
              {familyId && !filterFamilies.has(familyId) && <option value={familyId}>Familia sin actividad en el periodo</option>}
              {familyOptions.map(family => <option key={family.id} value={family.id}>{family.name}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-xs text-slate-400">Prioridad
            <select className={control} value={priority} onChange={event => { setPriority(event.target.value); setDetailId(''); }}>
              <option value="">Todos los objetivos</option>
              <option value="primary">Solo objetivos principales</option>
              <option value="secondary">Solo objetivos secundarios</option>
            </select>
          </label>
        </div>
        {metric === 'minutes' && <p className="mt-2 text-xs text-slate-400">
          Los minutos asociados indican cuánto duraron las actividades etiquetadas. Una actividad puede contar para varios objetivos y suma una sola vez al volumen general.
        </p>}
        {!rows.length && <p className="mt-3 text-sm text-slate-400">Ningún objetivo coincide con los filtros del ranking.</p>}
        <ol className="mt-3 space-y-3" aria-label={`Ranking por ${metrics.find(([value]) => value === metric)[1].toLowerCase()}`}>
          {(expanded ? rows : rows.slice(0, compactSize)).map(row => {
            const color = trainingObjectiveFamilyColor(familyById.get(row.familyId), row.familyId, row.familyName);
            return <li key={row.id}>
              <div className="grid items-center gap-1.5 sm:grid-cols-[minmax(155px,1fr)_minmax(100px,2fr)_auto] sm:gap-4">
                <button type="button" aria-expanded={detailId === row.id}
                  className="flex min-w-0 items-start gap-2 text-left text-sm font-semibold text-slate-200 hover:text-white hover:underline"
                  onClick={() => setDetailId(value => value === row.id ? '' : row.id)}>
                  <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" aria-hidden="true" style={{ backgroundColor: color }} />
                  <span className="min-w-0 break-words [overflow-wrap:anywhere]">{row.name}
                    <span className="block text-xs font-normal text-slate-400">{row.familyName}</span>
                  </span>
                </button>
                <div className="h-2.5 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                  <div className="h-full rounded-full" style={{ width: `${(row[metric] || 0) / maximum * 100}%`, backgroundColor: color }} />
                </div>
                <p className="text-xs text-slate-400 sm:text-right">
                  <strong className="mr-2 text-sm text-white">{row[metric] == null ? 'Sin dato'
                    : `${displayNumber(row[metric])}${metric === 'minutes' ? ' min' : ''}`}</strong>
                  {displayNumber(row.percentage)} % de actividades
                  {metric === 'minutes' && row.unknownMinutes > 0 && <span className="block">{row.unknownMinutes} sin duración acreditada</span>}
                </p>
              </div>
              {detailId === row.id && <ObjectiveActivities row={row} onOpenActivity={onOpenActivity} />}
            </li>;
          })}
        </ol>
        {rows.length > compactSize && <button type="button" className={`${control} mt-4`} aria-expanded={expanded}
          onClick={() => setExpanded(value => !value)}>{expanded ? 'Ver ranking compacto' : `Mostrar los ${rows.length} objetivos`}</button>}
        <details className="mt-4 border-t border-white/10 pt-3" onToggle={event => setDetailOpen(event.currentTarget.open)}>
          <summary className="cursor-pointer text-xs font-bold text-slate-300">Ver detalle de objetivos</summary>
          {detailOpen && <div className="mt-3 space-y-3">
            <h4 className="text-sm font-bold">Familias trabajadas ({summary.familyCount})</h4>
            <ul className="space-y-1">
              {[...summary.familyRows].sort((a, b) => (b[metric] ?? -1) - (a[metric] ?? -1) || a.name.localeCompare(b.name, 'es'))
                .map(row => <li key={row.id} className="flex items-center justify-between gap-3 text-xs">
                  <span><span aria-hidden="true" className="mr-2 inline-block h-2 w-2 rounded-full"
                    style={{ backgroundColor: trainingObjectiveFamilyColor(familyById.get(row.id), row.id, row.name) }} />{row.name}</span>
                  <strong>{row[metric] == null ? 'Sin dato' : displayNumber(row[metric])}{metric === 'minutes' && row.minutes != null ? ' min' : ''} · {displayNumber(row.percentage)} %</strong>
                </li>)}
            </ul>
            <h4 className="text-sm font-bold">Comparativa de objetivos por microciclos</h4>
            <div className="overflow-x-auto"><table className="w-full text-left text-xs">
              <thead><tr>{['Objetivo', 'Microciclo', 'Actividades', 'Minutos asociados', 'Sesiones'].map(label => <th key={label} scope="col" className="p-2">{label}</th>)}</tr></thead>
              <tbody>{rows.flatMap(row => row.microcycles.map(mc => <tr key={`${row.id}:${mc.key}`} className="border-t border-white/10">
                <th scope="row" className="p-2 font-semibold">{row.name}</th><td className="p-2">{mc.label}</td>
                <td className="p-2">{mc.count}</td><td className="p-2">{mc.minutes == null ? '—' : displayNumber(mc.minutes)}</td><td className="p-2">{mc.sessions}</td>
              </tr>))}</tbody>
            </table></div>
          </div>}
        </details>
      </> : <p className="mt-3 text-sm text-slate-400">Todavía no hay objetivos registrados en las actividades del periodo.</p>}
    </>}
    {children && <div className="mt-4 border-t border-white/10 pt-4">{children}</div>}
  </section>;
}
