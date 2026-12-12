import { useId, useRef, useState } from 'react';
import { objectiveNameKey, trainingObjectiveError, updateObjectiveSelection } from '../../data/trainingObjectivesStore.js';
import { availableTrainingObjectiveGroups, trainingObjectiveFamilyColor } from '../../utils/trainingObjectivePresentation.js';

// onCreate persiste en el catálogo, actualiza el origen de options y devuelve la fila creada.
export default function TrainingObjectiveSelector({
  options, families, selection, onChange, onCreate, onSeed, entries = [], disabled = false, allowPrimary = true, light = false,
}) {
  const control = light ? 'rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900'
    : 'rounded-xl border border-white/15 bg-slate-950 px-3 py-2 text-sm text-white';
  const fieldId = useId();
  const queryId = `${fieldId}-query`;
  const [query, setQuery] = useState('');
  const [creatingNew, setCreatingNew] = useState(false);
  const [newName, setNewName] = useState('');
  const [familyId, setFamilyId] = useState('');
  const [familyFilter, setFamilyFilter] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const activeFamilies = families.filter((family) => !family.archived_at);
  const activeIds = new Set(activeFamilies.map(({ id }) => id));
  const familyById = new Map(families.map(family => [family.id, family]));
  const byId = new Map(options.map((row) => [row.id, row]));
  for (const entry of entries) {
    byId.set(entry.id, { ...byId.get(entry.id), ...entry });
  }
  const key = objectiveNameKey(newName);
  const available = availableTrainingObjectiveGroups(options, families, selection.objectiveIds, query, familyFilter);
  const duplicate = key && options.some(row => objectiveNameKey(row.name) === key);
  const muted = light ? 'text-slate-600' : 'text-slate-400';
  const tag = light ? 'border-slate-300 bg-slate-50' : 'border-white/15 bg-white/5';
  const count = selection.objectiveIds.length;

  async function create() {
    if (disabled || busy.current || !onCreate || !key || duplicate || !activeIds.has(familyId)) return;
    busy.current = true; setCreating(true); setError('');
    try {
      const saved = await onCreate({ name: newName, family_id: familyId });
      onChange(updateObjectiveSelection(selection, saved.id, 'add'));
      setQuery('');
      setCreatingNew(false);
    } catch (cause) { setError(trainingObjectiveError(cause)); }
    finally { busy.current = false; setCreating(false); }
  }

  async function seed() {
    if (disabled || busy.current) return;
    busy.current = true; setCreating(true); setError('');
    try { await onSeed(); }
    catch (cause) { setError(trainingObjectiveError(cause)); }
    finally { busy.current = false; setCreating(false); }
  }

  return <fieldset disabled={disabled || creating} className={`min-w-0 space-y-2 ${light ? 'text-slate-900' : 'text-white'}`}>
    <legend className="text-sm font-bold">Objetivos de entrenamiento <span className={`ml-1 text-xs font-normal ${muted}`}>Opcional</span></legend>
    <p className={`text-xs ${muted}`} role="status">{count} {count === 1 ? 'objetivo seleccionado' : 'objetivos seleccionados'}</p>
    {count > 0 && <ul className="flex flex-wrap gap-1.5" aria-label="Objetivos seleccionados">{selection.objectiveIds.map((id) => {
      const row = byId.get(id);
      const name = row?.name || 'Objetivo no disponible';
      const isPrimary = selection.primaryObjectiveId === id;
      const family = familyById.get(row?.family_id);
      const archived = row?.archived_at || family?.archived_at;
      const primaryLabel = isPrimary ? `Quitar prioridad principal de ${name}` : `Marcar ${name} como principal`;
      const removeLabel = `Quitar ${name}`;
      return <li key={id} className={`flex min-w-0 max-w-full items-center gap-1 rounded-full border border-l-[3px] pl-2 pr-1 text-xs ${tag}`}
        style={{ borderLeftColor: trainingObjectiveFamilyColor(family, row?.family_id, row?.family_name) }}>
        <span className="break-words [overflow-wrap:anywhere]">{name}{archived ? ' · Archivado' : ''}</span>
        {allowPrimary && <button type="button" aria-pressed={isPrimary} aria-label={primaryLabel} title={primaryLabel}
          className={`min-h-7 min-w-7 rounded-full text-base leading-none ${isPrimary ? (light ? 'text-amber-700' : 'text-amber-300') : muted}`}
          onClick={() => onChange(updateObjectiveSelection(selection, id, 'primary'))}><span aria-hidden="true">{isPrimary ? '★' : '☆'}</span></button>}
        <button type="button" className={`min-h-7 min-w-7 rounded-full text-base leading-none ${muted}`} aria-label={removeLabel} title={removeLabel}
          onClick={() => onChange(updateObjectiveSelection(selection, id, 'remove'))}><span aria-hidden="true">×</span></button>
      </li>;
    })}</ul>}
    {!disabled && <details className={`rounded-xl border px-3 py-2 ${tag}`}>
      <summary className="cursor-pointer text-xs font-bold">Buscar y añadir objetivos</summary>
      <div className="mt-2 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={queryId} className="sr-only">Buscar un objetivo</label>
          <input id={queryId} placeholder="Buscar un objetivo" className={`${control} min-w-36 flex-1`} value={query}
            onChange={(event) => setQuery(event.target.value)} maxLength={120} />
          {onCreate && activeFamilies.length > 0 && <button type="button" className={control}
            aria-expanded={creatingNew} aria-controls={`${fieldId}-create`} onClick={() => {
              setCreatingNew(value => !value);
              setNewName(query);
              setFamilyId('');
              setError('');
            }}>+ Crear</button>}
        </div>
        <select aria-label="Filtrar objetivos por familia" className={`${control} max-w-full`} value={familyFilter}
          onChange={event => setFamilyFilter(event.target.value)}>
          <option value="">Todas las familias</option>
          {activeFamilies.map(family => <option key={family.id} value={family.id}>{family.name}</option>)}
        </select>
        {query.trim() && familyFilter && <p className={`text-xs ${muted}`}>La búsqueda incluye todas las familias.</p>}
        {!options.length && onSeed && <button type="button" className={control} onClick={seed}>Cargar catálogo inicial</button>}
        {creatingNew && <div id={`${fieldId}-create`} className={`flex flex-wrap gap-2 rounded-xl border p-2 ${tag}`}>
          <input aria-label="Nombre del nuevo objetivo" placeholder="Nombre del nuevo objetivo" className={control} value={newName}
            onChange={event => setNewName(event.target.value)} maxLength={120} />
          <select aria-label="Familia del nuevo objetivo" className={control} value={familyId} onChange={event => setFamilyId(event.target.value)}>
            <option value="">Selecciona la familia</option>
            {activeFamilies.map((family) => <option key={family.id} value={family.id}>{family.name}</option>)}
          </select>
          <button type="button" className={control} disabled={!key || !familyId || Boolean(duplicate)} onClick={create}>Crear y añadir</button>
          {duplicate && <p className={`w-full text-xs ${muted}`}>Ya existe un objetivo con ese nombre.</p>}
        </div>}
        {available.length > 0 ? <div className="max-h-56 space-y-3 overflow-y-auto" aria-label="Objetivos disponibles">
          {available.map(({ family, objectives }) => <section key={family.id}>
            <h4 className={`mb-1.5 flex items-center gap-1.5 text-xs font-semibold ${muted}`}>
              <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ backgroundColor: trainingObjectiveFamilyColor(family) }} />
              {family.name}
            </h4>
            <ul className="flex flex-wrap gap-1.5">{objectives.map(row => <li key={row.id}>
              <button type="button" className={`rounded-full border px-2 py-1 text-xs ${tag}`}
                onClick={() => onChange(updateObjectiveSelection(selection, row.id, 'add'))}>+ {row.name}</button>
            </li>)}</ul>
          </section>)}
        </div> : (query.trim() || familyFilter) && <p className={`text-xs ${muted}`}>No hay objetivos disponibles para esta búsqueda.</p>}
      </div>
    </details>}
    {error && <p role="alert" className={light ? 'text-sm text-red-800' : 'text-sm text-red-200'}>{error}</p>}
  </fieldset>;
}
