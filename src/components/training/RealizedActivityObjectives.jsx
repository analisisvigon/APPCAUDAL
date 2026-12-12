import { useEffect, useRef, useState } from 'react';
import { filterRealizedActivities, loadSessionObjectives, objectiveSelection, saveActivityObjectives } from '../../data/trainingObjectiveAssignments.js';
import { trainingObjectiveError } from '../../data/trainingObjectivesStore.js';
import { Activity } from '../FreeActivityClassificationList.jsx';
import TrainingObjectiveSelector from './TrainingObjectiveSelector.jsx';
import { useObjectiveCatalog } from './useObjectiveCatalog.js';

const fieldClass = 'w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-sm text-white';

function ActivityObjectives({ item, row, catalog, client, ctsId, onSaved }) {
  const entries = row?.effective_selection || [];
  const [selection, setSelection] = useState(null);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const revision = row?.revision ?? 0;
  const save = async () => {
    if (!catalog.canWrite || !selection || lock.current) return;
    lock.current = true;
    setSaving(true); setMessage('');
    try {
      const saved = await saveActivityObjectives(client, ctsId, item.id, revision, selection);
      onSaved(saved);
      setSelection(null);
      setMessage('Objetivos corregidos.');
    } catch (error) {
      setMessage(trainingObjectiveError(error));
    } finally { lock.current = false; setSaving(false); }
  };
  return <section className="space-y-2 border-t border-white/10 pt-3">
    {row?.correction != null && <p className="text-xs text-slate-400">Corrección estadística registrada</p>}
    <TrainingObjectiveSelector {...catalog} entries={entries}
      selection={selection ?? objectiveSelection(entries)} disabled={!catalog.canWrite || saving}
      onChange={setSelection} />
    {catalog.canWrite && <button type="button" className="rounded bg-blue-400 px-3 py-2 text-slate-950 disabled:opacity-50"
      disabled={!selection || saving} onClick={save}>{saving ? 'Guardando…' : 'Guardar objetivos'}</button>}
    {message && <p role="status">{message}</p>}
  </section>;
}

export default function RealizedActivityObjectives({ client, ctsId, activities, canClassify, onClassified, fallback }) {
  const catalog = useObjectiveCatalog(client, ctsId);
  const [assignments, setAssignments] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [filters, setFilters] = useState({});
  const ids = activities.map(item => item.id).sort().join(',');
  useEffect(() => {
    if (!catalog.teamId) return undefined;
    let active = true;
    setAssignments(null); setError('');
    loadSessionObjectives(client, ids ? ids.split(',') : []).then(rows => {
      if (active) setAssignments({ ids, rows });
    }).catch(error => {
      if (active) setError(trainingObjectiveError(error));
    });
    return () => { active = false; };
  }, [client, ctsId, catalog.teamId, ids, reload]);
  if (catalog.loading) return <p role="status">Comprobando el acceso al catálogo de objetivos…</p>;
  if (!catalog.teamId) return <>{catalog.error && <p role="alert">{catalog.error}</p>}{fallback}</>;
  const refresh = () => setReload(value => value + 1);
  if (error) return <><p role="alert">{error}</p><button type="button" onClick={refresh}>Reintentar</button>{fallback}</>;
  if (!assignments || assignments.ids !== ids) return <p role="status">Cargando objetivos de las actividades…</p>;
  const update = (key, value) => setFilters(current => ({ ...current, [key]: value }));
  const categories = [...new Map(activities.filter(item => item.typeKey)
    .map(item => [item.typeKey, item.typeLabel])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'es'));
  const microcycles = [...new Set(activities.map(item => item.mc))].sort((a, b) => (a ?? Infinity) - (b ?? Infinity));
  const visible = filterRealizedActivities(activities, assignments.rows, filters);
  const objectiveOptions = new Map(catalog.options.map(row => [row.id, row.name]));
  for (const { effective_selection } of assignments.rows.values()) {
    for (const entry of effective_selection) if (!objectiveOptions.has(entry.id)) objectiveOptions.set(entry.id, entry.name);
  }
  const field = (name, label, options) => <label className="text-xs">{label}
    <select className={fieldClass} value={filters[name] || ''} onChange={event => update(name, event.target.value)}>
      {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
    </select>
  </label>;
  return <div className="space-y-3">
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      {field('selection', 'Actividades', [['', 'Todas las actividades'], ['with', 'Con objetivos'],
        ['without', 'Sin objetivos'], ['invalid', 'Sin tipología válida']])}
      {field('mc', 'Microciclo', [['', 'Todos'], ...microcycles.map(mc => mc == null ? ['none', 'Sin microciclo'] : [mc, `MC ${mc}`])])}
      {field('type', 'Tipología', [['', 'Todas'], ...categories])}
      {field('objective', 'Objetivo', [['', 'Todos'], ...[...objectiveOptions].sort((a, b) => a[1].localeCompare(b[1], 'es'))])}
      {[['from', 'Desde'], ['to', 'Hasta'], ['name', 'Nombre de la actividad']].map(([key, label]) => <label key={key} className="text-xs">{label}
        <input type={key === 'name' ? 'search' : 'date'} className={fieldClass} value={filters[key] || ''}
          onChange={event => update(key, event.target.value)} />
      </label>)}
      <button type="button" className="self-end rounded-xl border border-white/15 px-3 py-2 text-sm" onClick={refresh}>Actualizar objetivos</button>
    </div>
    {!catalog.canWrite && <p className="text-xs">Objetivos en solo lectura para este equipo y temporada.</p>}
    {!visible.length && <p className="text-sm">No hay actividades que coincidan con los filtros.</p>}
    {visible.map(item => <Activity key={item.id} item={item} client={client} ctsId={ctsId}
      canWrite={canClassify} onSaved={onClassified}>
      <ActivityObjectives item={item}
        row={assignments.rows.get(item.id)} catalog={catalog} client={client} ctsId={ctsId}
        onSaved={row => setAssignments(current => current?.ids === ids ? {
          ...current, rows: new Map(current.rows).set(row.item_id, row),
        } : current)} />
    </Activity>)}
  </div>;
}
