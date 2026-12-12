import { useId, useRef, useState } from 'react';
import { objectiveNameKey, trainingObjectiveError, updateObjectiveSelection } from '../../data/trainingObjectivesStore.js';

// onCreate persiste en el catálogo, actualiza el origen de options y devuelve la fila creada.
export default function TrainingObjectiveSelector({
  options, families, selection, onChange, onCreate, onSeed, entries = [], disabled = false, allowPrimary = true, light = false,
}) {
  const control = light ? 'rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900'
    : 'rounded-xl border border-white/15 bg-slate-950 px-3 py-2 text-sm text-white';
  const fieldId = useId();
  const queryId = `${fieldId}-query`;
  const [query, setQuery] = useState('');
  const [familyId, setFamilyId] = useState('');
  const [familyFilter, setFamilyFilter] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const activeFamilies = families.filter((family) => !family.archived_at);
  const activeIds = new Set(activeFamilies.map(({ id }) => id));
  const byId = new Map(options.map((row) => [row.id, row]));
  for (const entry of entries) {
    byId.set(entry.id, { ...byId.get(entry.id), ...entry });
  }
  const key = objectiveNameKey(query);
  const available = (key || familyFilter ? options : []).filter((row) =>
    (!familyFilter || row.family_id === familyFilter) && !row.archived_at && activeIds.has(row.family_id) &&
    !selection.objectiveIds.includes(row.id) && objectiveNameKey(row.name).includes(key));

  async function create() {
    if (disabled || busy.current || !onCreate || !key || !activeIds.has(familyId)) return;
    busy.current = true; setCreating(true); setError('');
    try {
      const saved = await onCreate({ name: query, family_id: familyId });
      onChange(updateObjectiveSelection(selection, saved.id, 'add'));
      setQuery('');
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

  return <fieldset disabled={disabled || creating} className={light ? 'space-y-2 text-slate-900' : 'space-y-2 text-white'}>
    <legend className="text-sm font-bold">Objetivos de entrenamiento</legend>
    <label htmlFor={queryId} className="block text-xs">Buscar un objetivo</label>
    <input id={queryId} className={`${control} w-full`} value={query} onChange={(event) => setQuery(event.target.value)} maxLength={120} />
    <select aria-label="Filtrar objetivos por familia" className={control} value={familyFilter}
      onChange={event => { setFamilyFilter(event.target.value); setFamilyId(event.target.value); }}>
      <option value="">Todas las familias</option>
      {activeFamilies.map(family => <option key={family.id} value={family.id}>{family.name}</option>)}
    </select>
    {!options.length && onSeed && <button type="button" className={control} onClick={seed}>Cargar catálogo inicial</button>}
    <ul className="max-h-40 space-y-1 overflow-y-auto" aria-label="Objetivos disponibles">
      {available.map((row) => <li key={row.id}><button type="button" className={control}
        onClick={() => onChange(updateObjectiveSelection(selection, row.id, 'add'))}>{row.name}</button></li>)}
    </ul>
    {onCreate && key && !options.some((row) => objectiveNameKey(row.name) === key) && activeFamilies.length > 0 &&
      <div className="flex flex-wrap gap-2">
        <select aria-label="Familia del nuevo objetivo" className={control} value={familyId} onChange={(event) => setFamilyId(event.target.value)}>
          <option value="">Selecciona la familia</option>{activeFamilies.map((family) => <option key={family.id} value={family.id}>{family.name}</option>)}
        </select>
        <button type="button" className={control} disabled={!familyId} onClick={create}>{creating ? 'Creando…' : `Crear «${query.trim()}»`}</button>
      </div>}
    <ul className="flex flex-wrap gap-2" aria-label="Objetivos seleccionados">{selection.objectiveIds.map((id) => {
      const row = byId.get(id);
      const isPrimary = selection.primaryObjectiveId === id;
      const archived = row?.archived_at || families.find(family => family.id === row?.family_id)?.archived_at;
      return <li key={id} className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 px-2 py-1 text-sm">
        <span>{row?.name || 'Objetivo no disponible'}{archived ? ' · Archivado' : ''}</span>
        {allowPrimary && <button type="button" aria-pressed={isPrimary}
          className={`rounded px-1 text-xs ${light ? 'text-blue-800' : 'text-caudal-electric'}`}
          onClick={() => onChange(updateObjectiveSelection(selection, id, 'primary'))}>{isPrimary ? 'Principal' : 'Marcar como principal'}</button>}
        <button type="button" className="rounded px-1 text-xs" aria-label={`Quitar ${row?.name || 'objetivo'}`}
          onClick={() => onChange(updateObjectiveSelection(selection, id, 'remove'))}>Quitar</button>
      </li>;
    })}</ul>
    {error && <p role="alert" className={light ? 'text-sm text-red-800' : 'text-sm text-red-200'}>{error}</p>}
  </fieldset>;
}
