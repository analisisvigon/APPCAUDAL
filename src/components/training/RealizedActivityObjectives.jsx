import { useRef, useState } from 'react';
import { activityObjectiveState, EMPTY_OBJECTIVES, filterRealizedActivities, objectiveSelection, omitActivityObjectives, saveActivityObjectives } from '../../data/trainingObjectiveAssignments.js';
import { trainingObjectiveError } from '../../data/trainingObjectivesStore.js';
import { Activity } from '../FreeActivityClassificationList.jsx';
import TrainingObjectiveSelector from './TrainingObjectiveSelector.jsx';

const fieldClass = 'w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-sm text-white';
const noAssignments = new Map();
const stateLabels = { pending: 'Pendiente', classified: 'Clasificada', omitted: 'Omitida' };

function ActivityObjectives({ item, row, catalog, client, ctsId, onSaved, batchBusy, focus }) {
  const entries = row?.effective_selection || [];
  const [selection, setSelection] = useState(null);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const revision = row?.revision ?? 0;
  const save = async (value, expected = revision) => {
    if (!catalog.canWrite || !value || lock.current || batchBusy) return;
    lock.current = true;
    setSaving(true); setMessage('');
    try {
      const saved = await saveActivityObjectives(client, ctsId, item.id, expected, value);
      onSaved(saved);
      setSelection(null);
      setMessage('Objetivos corregidos.');
    } catch (error) {
      setMessage(trainingObjectiveError(error));
    } finally { lock.current = false; setSaving(false); }
  };
  const state = activityObjectiveState(row);
  const omit = catalog.canWrite && state !== 'omitted' && <button type="button" className={fieldClass + ' !w-auto'}
    disabled={saving || batchBusy} onClick={() => save(EMPTY_OBJECTIVES, selection?.revision ?? revision)}>Dejar sin objetivos</button>;
  return <>
    <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
      <span>{stateLabels[state]}</span>{state === 'pending' && omit}
      {message && <span role="status">{message}</span>}
    </div>
    <Activity item={item} objectivesOnly focus={focus}><section className="space-y-2 border-t border-white/10 pt-3">
    {row?.correction != null && <p className="text-xs text-slate-400">Corrección estadística registrada</p>}
    <TrainingObjectiveSelector {...catalog} entries={entries}
      selection={selection?.value ?? objectiveSelection(entries)} disabled={!catalog.canWrite || saving || batchBusy}
      onChange={value => setSelection(draft => ({ value, revision: draft?.revision ?? revision }))} />
    {catalog.canWrite && <div className="flex flex-wrap gap-2">
      <button type="button" className="rounded bg-blue-400 px-3 py-2 text-slate-950 disabled:opacity-50"
        disabled={!selection?.value.objectiveIds.length || saving || batchBusy}
        onClick={() => save(selection.value, selection.revision)}>{saving ? 'Guardando…' : 'Guardar objetivos'}</button>
      {state === 'classified' && omit}
    </div>}
  </section></Activity></>;
}

export default function RealizedActivityObjectives({
  client, ctsId, activities, canClassify, onClassified, catalog, assignments, focus, onClearFocus,
  objectivesOnly = false, onClose, correctionsSupported = false, initialStatus = 'pending',
}) {
  const [filters, setFilters] = useState(() => objectivesOnly ? { status: initialStatus } : {});
  const [selected, setSelected] = useState(new Set());
  const [batch, setBatch] = useState(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const batchLock = useRef(false);
  if (objectivesOnly && assignments.error) return <><p role="alert">{assignments.error}</p>
    <button type="button" onClick={assignments.refresh}>Reintentar</button></>;
  if (objectivesOnly && !assignments.rows) return <p role="status">Cargando objetivos de las actividades…</p>;
  const rows = objectivesOnly ? assignments.rows : noAssignments;
  const update = (key, value) => setFilters(current => ({ ...current, [key]: value }));
  const categories = [...new Map(activities.filter(item => item.typeKey)
    .map(item => [item.typeKey, item.typeLabel])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'es'));
  const microcycles = [...new Set(activities.map(item => item.mc))].sort((a, b) => (a ?? Infinity) - (b ?? Infinity));
  const focusedActivity = focus && activities.find(item => item.id === focus.itemId);
  const matching = filterRealizedActivities(activities, rows, { ...filters, status: '' });
  const counts = { pending: 0, classified: 0, omitted: 0 };
  for (const item of matching) counts[activityObjectiveState(rows.get(item.id))]++;
  const visible = focusedActivity ? [focusedActivity] : matching.filter(item =>
    !filters.status || activityObjectiveState(rows.get(item.id)) === filters.status);
  const selectable = objectivesOnly && catalog.canWrite && !focusedActivity
    ? visible.filter(item => activityObjectiveState(rows.get(item.id)) === 'pending') : [];
  const checked = selectable.filter(item => selected.has(item.id));
  const bulkOmit = async () => {
    if (batchLock.current || !checked.length) return;
    batchLock.current = true;
    setBatchBusy(true); setBatch(null);
    try {
      const result = await omitActivityObjectives(client, ctsId, checked.map(item => ({
        id: item.id, name: item.displayName, revision: rows.get(item.id)?.revision ?? 0,
      })), assignments.onSaved);
      setBatch(result);
      setSelected(new Set(result.failed.map(row => row.id)));
    } finally { batchLock.current = false; setBatchBusy(false); }
  };
  const field = (name, label, options) => <label className="text-xs">{label}
    <select className={fieldClass} value={filters[name] || ''} onChange={event => update(name, event.target.value)}>
      {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
    </select>
  </label>;
  return <div className="space-y-3">
    {focusedActivity ? <button type="button" className="rounded-xl border border-white/15 px-3 py-2 text-sm" onClick={onClearFocus}>
      Volver al listado de actividades
    </button> : <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      {objectivesOnly ? field('status', 'Estado de objetivos', [
        ['pending', `Pendientes (${counts.pending})`], ['classified', `Clasificadas (${counts.classified})`],
        ['omitted', `Omitidas (${counts.omitted})`], ['', `Todas (${matching.length})`],
      ]) : field('selection', 'Actividades', [['', 'Todas las actividades'], ['invalid', 'Sin tipología válida']])}
      {field('mc', 'Microciclo', [['', 'Todos'], ...microcycles.map(mc => mc == null ? ['none', 'Sin microciclo'] : [mc, `MC ${mc}`])])}
      {field('type', 'Tipología', [['', 'Todas'], ...categories])}
      {[['from', 'Desde'], ['to', 'Hasta'], ['name', 'Nombre de la actividad']].map(([key, label]) => <label key={key} className="text-xs">{label}
        <input type={key === 'name' ? 'search' : 'date'} className={fieldClass} value={filters[key] || ''}
          onChange={event => update(key, event.target.value)} />
      </label>)}
      {objectivesOnly && <button type="button" className="self-end rounded-xl border border-white/15 px-3 py-2 text-sm" disabled={batchBusy} onClick={assignments.refresh}>Actualizar objetivos</button>}
    </div>}
    {objectivesOnly && !catalog.canWrite && <p className="text-xs">Objetivos en solo lectura para este equipo y temporada.</p>}
    {selectable.length > 0 && <div className="flex flex-wrap items-center gap-2 text-sm">
      <button type="button" disabled={batchBusy} onClick={() => setSelected(new Set(selectable.map(item => item.id)))}>Seleccionar todas las visibles</button>
      <button type="button" disabled={batchBusy} onClick={() => setSelected(new Set())}>Deseleccionar todas</button>
      <span>{checked.length} seleccionadas</span>
      <button type="button" className="rounded border border-white/20 px-3 py-2 disabled:opacity-50"
        disabled={batchBusy || !checked.length} onClick={bulkOmit}>{batchBusy ? 'Guardando…' : 'Dejar seleccionadas sin objetivos'}</button>
    </div>}
    {batch && <div role="status" className="space-y-1 text-sm">
      {batch.saved.length > 0 && <p>Omitidas ({batch.saved.length}): {batch.saved.map(row => row.name).join(', ')}.</p>}
      {batch.failed.map(row => <p key={row.id}>{row.name} · Sin confirmar. {trainingObjectiveError(row.error)}</p>)}
    </div>}
    {!visible.length && <p className="text-sm">No hay actividades que coincidan con los filtros.</p>}
    {visible.map(item => <div key={item.id}>
      {selectable.includes(item) && <label className="mb-1 flex items-center gap-2 text-xs">
        <input type="checkbox" checked={selected.has(item.id)} disabled={batchBusy} onChange={event => {
          const value = event.target.checked;
          setSelected(current => { const next = new Set(current); if (value) next.add(item.id); else next.delete(item.id); return next; });
        }} />Seleccionar {item.displayName}
      </label>}
      {objectivesOnly ? <ActivityObjectives item={item} batchBusy={batchBusy} focus={focusedActivity ? focus : null}
        row={rows.get(item.id)} catalog={catalog} client={client} ctsId={ctsId} onSaved={assignments.onSaved} />
        : <Activity item={item} client={client} ctsId={ctsId} canWrite={canClassify} onSaved={onClassified}
          correctionsSupported={correctionsSupported} />}
    </div>)}
    {onClose && <button type="button" disabled={batchBusy} className="rounded border border-white/20 px-3 py-2 text-sm"
      onClick={onClose}>Cerrar clasificación</button>}
  </div>;
}
