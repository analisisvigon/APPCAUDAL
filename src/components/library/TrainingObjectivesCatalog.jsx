import { useEffect, useRef, useState } from 'react';
import { loadAuthorizedSportsContexts } from '../../sports/authorizedContext.js';
import { loadTrainingObjectives, objectiveNameKey, saveTrainingObjective, seedTrainingObjectives,
  trainingObjectiveError } from '../../data/trainingObjectivesStore.js';

const control = 'rounded-xl border border-white/15 bg-slate-950 px-3 py-2 text-sm text-white';
const action = 'rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm font-bold text-white disabled:opacity-50';
const primary = 'rounded-xl bg-caudal-electric px-3 py-2 text-sm font-black text-slate-950 disabled:opacity-50';

export default function TrainingObjectivesCatalog({ client, clubId, contextId, locked = false }) {
  const [access, setAccess] = useState(null);
  const [chosen, setChosen] = useState('');
  const scope = `${clubId || ''}:${contextId || ''}:${locked}`;
  useEffect(() => {
    let active = true;
    loadAuthorizedSportsContexts(client).then((rows) => {
      if (!active) return;
      const contexts = rows.filter((row) => (!clubId || row.clubId === clubId) &&
        (!locked || row.id === contextId) && ['owner', 'staff'].includes(row.role));
      const preferred = contexts.find((row) => row.id === contextId) ||
        (contexts.length === 1 ? contexts[0] : null);
      setChosen(preferred?.id || '');
      setAccess({ scope, contexts });
    }).catch((error) => { if (active) setAccess({ scope, error }); });
    return () => { active = false; };
  }, [client, clubId, contextId, locked, scope]);

  const current = access?.scope === scope ? access : null;
  const context = current?.contexts?.find((row) => row.id === chosen);
  return <section className="space-y-4 rounded-2xl border border-white/10 bg-[#0b1424] p-4 sm:p-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <h2 className="text-xl font-black text-white">Objetivos de entrenamiento</h2>
      {current?.contexts?.length > 1 && <label className="grid gap-1 text-xs text-slate-300">Equipo y temporada
        <select className={control} value={chosen} onChange={(event) => setChosen(event.target.value)}>
          <option value="">Selecciona un equipo y temporada</option>
          {current.contexts.map((row) => <option key={row.id} value={row.id}>{row.teamName} · {row.seasonLabel}</option>)}
        </select>
      </label>}
    </div>
    {!current && <p role="status" className="text-sm text-slate-300">Comprobando acceso…</p>}
    {current?.error && <p role="alert" className="text-sm text-red-200">{trainingObjectiveError(current.error)}</p>}
    {current?.contexts?.length === 0 && <p className="text-sm text-slate-300">No hay equipos autorizados para este catálogo.</p>}
    {context && <CatalogForTeam key={context.id} client={client} context={context} />}
  </section>;
}

function CatalogForTeam({ client, context }) {
  const [catalog, setCatalog] = useState(null);
  const [canWrite, setCanWrite] = useState(false);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');
  const [familyId, setFamilyId] = useState('');
  const [filter, setFilter] = useState('active');
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const canEdit = canWrite && context.role === 'owner';

  useEffect(() => {
    let active = true;
    setCatalog(null); setCanWrite(false); setError('');
    Promise.all([loadTrainingObjectives(client, context.teamId),
      context.seasonStatus === 'open' && context.isActiveSeason
        ? client.rpc('can_write_club_team_season', { target_club_team_season_id: context.id }) : null,
    ]).then(([data, access]) => {
      if (active) { setCatalog(data); setCanWrite(access?.data === true && !access.error); }
    }).catch((cause) => { if (active) setError(trainingObjectiveError(cause)); });
    return () => { active = false; };
  }, [client, context.id, context.teamId, context.seasonStatus, context.isActiveSeason, reload]);

  const start = (kind, row = {}) => {
    setStatus(''); setError(''); setDraft({ kind, name: '', description: '', sort_order: 1000, ...row });
  };
  async function mutate(operation, success) {
    if (!canWrite || busy.current) return;
    busy.current = true; setSaving(true); setError(''); setStatus('');
    try { await operation(); setStatus(success); }
    catch (cause) { setError(trainingObjectiveError(cause)); }
    finally { busy.current = false; setSaving(false); }
  }
  const save = (next) => mutate(async () => {
    const saved = await saveTrainingObjective(client, context.id, next.kind, next);
    const collection = next.kind === 'family' ? 'families' : 'objectives';
    setCatalog((previous) => ({ ...previous, [collection]:
      [...previous[collection].filter((row) => row.id !== saved.id), saved].sort(compareRows) }));
    setDraft(null);
  }, 'Catálogo actualizado.');
  const archive = (kind, row) => save({ ...row, kind, archived_at: !row.archived_at });
  const seed = () => mutate(async () => {
    await seedTrainingObjectives(client, context.id);
    setCatalog(await loadTrainingObjectives(client, context.teamId));
  }, 'Catálogo inicial disponible.');

  if (!catalog) return error ? <div className="space-y-2"><p role="alert" className="text-sm text-red-200">{error}</p>
    <button className={action} type="button" onClick={() => setReload((value) => value + 1)}>Reintentar</button></div>
    : <p role="status" className="text-sm text-slate-300">Cargando catálogo…</p>;

  const { families, objectives } = catalog;
  const activeFamilies = families.filter((row) => !row.archived_at);
  const search = objectiveNameKey(query);
  const matchesState = (row) => filter === 'all' || Boolean(row.archived_at) === (filter === 'archived');
  const visible = families.filter((family) => !familyId || family.id === familyId).map((family) => ({ family,
    rows: objectives.filter((row) => row.family_id === family.id && matchesState(row) && objectiveNameKey(row.name).includes(search)),
  })).filter(({ family, rows }) => rows.length || (!search && matchesState(family)));
  const rowActions = (kind, row) => canEdit && <div className="flex flex-wrap gap-2">
    <button type="button" disabled={saving} className={action} onClick={() => start(kind, row)}>Editar</button>
    <button type="button" disabled={saving} className={action} onClick={() => archive(kind, row)}>{row.archived_at ? 'Reactivar' : 'Archivar'}</button>
  </div>;

  return <>
    <p className="text-xs text-slate-400">{context.teamName} · {context.seasonLabel}{canWrite ? '' : ' · Solo lectura'}</p>
    <div className="flex flex-wrap gap-2">
      <input className={control} aria-label="Buscar por nombre" placeholder="Buscar por nombre" value={query} onChange={(event) => setQuery(event.target.value)} />
      <select className={control} aria-label="Filtrar por familia" value={familyId} onChange={(event) => setFamilyId(event.target.value)}>
        <option value="">Todas las familias</option>{families.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select>
      <select className={control} aria-label="Estado" value={filter} onChange={(event) => setFilter(event.target.value)}>
        <option value="active">Activos</option><option value="archived">Archivados</option><option value="all">Todos</option>
      </select>
      {canWrite && <>
        <button type="button" disabled={saving} className={action} onClick={() => start('family')}>Nueva familia</button>
        <button type="button" disabled={saving || !activeFamilies.length} className={primary} onClick={() =>
          start('objective', { family_id: activeFamilies.find((row) => row.id === familyId)?.id || activeFamilies[0]?.id })}>Nuevo objetivo</button>
      </>}
      {canEdit && !families.some((row) => row.seed_key) && <button type="button" disabled={saving} className={action} onClick={seed}>Cargar catálogo inicial</button>}
    </div>
    {status && <p role="status" className="text-sm text-emerald-200">{status}</p>}
    {error && <div className="flex flex-wrap items-center gap-2"><p role="alert" className="text-sm text-red-200">{error}</p>
      <button type="button" className={action} onClick={() => { setDraft(null); setReload((value) => value + 1); }}>Actualizar catálogo</button></div>}
    {draft && <form className="space-y-2 rounded-xl border border-white/15 bg-white/[0.03] p-3"
      onSubmit={(event) => { event.preventDefault(); void save(draft); }}>
      <h3 className="font-bold">{draft.id ? 'Editar' : 'Crear'} {draft.kind === 'family' ? 'familia' : 'objetivo'}</h3>
      <fieldset disabled={saving || !canWrite} className="grid gap-2 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">Nombre<input className={control} required maxLength={120} value={draft.name}
          onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
        {draft.kind === 'objective' && <label className="grid gap-1 text-sm">Familia
          <select className={control} value={draft.family_id || ''} required onChange={(event) => setDraft({ ...draft, family_id: event.target.value })}>
            <option value="">Selecciona la familia</option>{families.filter((row) => !row.archived_at || row.id === draft.family_id).map((row) =>
              <option key={row.id} value={row.id}>{row.name}</option>)}
          </select></label>}
        <label className="grid gap-1 text-sm sm:col-span-2">Descripción opcional<textarea className={control} rows={2} maxLength={2000}
          value={draft.description || ''} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></label>
        {draft.id && canEdit && <label className="grid gap-1 text-sm">Orden<input className={control} type="number" min="0" max="2147483647" required
          value={draft.sort_order} onChange={(event) => setDraft({ ...draft, sort_order: event.target.value === '' ? '' : Number(event.target.value) })} /></label>}
        <div className="flex flex-wrap items-end gap-2 sm:col-span-2"><button className={primary} type="submit">Guardar</button>
          <button type="button" className={action} onClick={() => setDraft(null)}>Cancelar</button></div>
      </fieldset>
    </form>}
    {!visible.length && <p className="text-sm text-slate-400">{families.length ? 'No hay resultados con estos filtros.' : 'El catálogo de este equipo está vacío.'}</p>}
    <div className="space-y-2">{visible.map(({ family, rows }) => <details key={family.id} open={Boolean(search || familyId) || undefined}
      className="rounded-xl border border-white/10 bg-white/[0.025] px-3 py-2">
      <summary className="cursor-pointer text-sm font-bold">{family.name} <span className="ml-1 text-xs font-normal text-slate-400">{family.archived_at ? 'Archivada · ' : ''}{rows.length} objetivos</span></summary>
      {family.description && <p className="mt-1 text-sm text-slate-400">{family.description}</p>}
      {canEdit && <div className="mt-2">{rowActions('family', family)}</div>}
      <ul className="mt-2 divide-y divide-white/10">{rows.map((row) => <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
        <div><strong className="text-sm">{row.name}</strong>{row.archived_at && <span className="ml-2 text-xs text-slate-400">Archivado</span>}
          {row.description && <p className="text-xs text-slate-400">{row.description}</p>}</div>
        {rowActions('objective', row)}
      </li>)}</ul>
    </details>)}</div>
  </>;
}

const compareRows = (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'es') || a.id.localeCompare(b.id);
