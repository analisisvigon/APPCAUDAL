import { useId, useMemo, useState } from 'react';
import { aggregateTrainingObjectives } from '../../utils/groupTrainingObjectives.js';
import { trainingObjectiveFamilyColor } from '../../utils/trainingObjectivePresentation.js';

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

export default function TrainingObjectivesAnalysis({ className, activities, catalog, assignments, onOpenActivity }) {
  const headingId = useId();
  const [metric, setMetric] = useState('count');
  const [familyId, setFamilyId] = useState('');
  const [priority, setPriority] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [detailId, setDetailId] = useState('');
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

  return <section className={className} aria-labelledby={headingId}>
    <h3 id={headingId} className="text-lg font-black">Objetivos de entrenamiento</h3>
    {loading && <p role="status" className="mt-3 text-sm text-slate-400">Cargando objetivos del periodo…</p>}
    {!loading && (catalog.error || assignments.error) && <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 text-sm text-red-200">
      <p>{catalog.error || assignments.error}</p>
      {assignments.error && <button type="button" className={control} onClick={assignments.refresh}>Reintentar</button>}
    </div>}
    {!loading && !catalog.teamId && !catalog.error && <p className="mt-3 text-sm text-slate-400">
      El análisis de objetivos no está disponible para este equipo y temporada.
    </p>}
    {summary && <>
      <dl className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {[
          ['Actividades realizadas', summary.total],
          ['Actividades con objetivos registrados', summary.classified],
          ['Objetivos diferentes trabajados', summary.objectiveCount],
          ['Familias trabajadas', summary.familyCount],
        ].map(([label, count]) => <div key={label} className="rounded-xl border border-white/10 bg-slate-950/25 p-3">
          <dt className="text-xs text-slate-400">{label}</dt>
          <dd className="mt-1 text-xl font-black text-white">{displayNumber(count)}</dd>
        </div>)}
      </dl>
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
      </> : <p className="mt-3 text-sm text-slate-400">Todavía no hay objetivos registrados en las actividades del periodo.</p>}
    </>}
  </section>;
}
