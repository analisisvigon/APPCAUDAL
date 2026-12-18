import { useEffect, useRef, useState } from 'react';
import PlannedSessionDocument from './PlannedSessionDocument';
import PlannedSessionBatchPrint from './PlannedSessionBatchPrint';
import { listExternalSessions, loadExternalSession, saveExternalSession, deleteExternalSession, hydrateExternalSession } from '../../data/externalSessionsStore.js';
import { newExternalSession, externalIdentity, externalPrintData, externalIssues, copyExternalSession, blankExternalActivity, snapshotExternalTask, externalRoster, externalDistribution, updateExternalActivity } from '../../utils/externalSessions.js';
import { getPlannedLibraryValue, plannedExerciseTaskDuration } from '../../utils/plannedSessions.js';
import { autoPlayerLayout, movePlayerBoardLayout, reconcilePlayerLayoutWithRoster, validateDistribution } from '../../utils/plannedSessionDistributions.js';
import { exerciseDimensionsPayload, fieldIsMeasured, metresFromZone, taskZoneMetres, zoneFromMetres } from '../../utils/plannedSessionFieldScale.js';
import { validateSessionActivityImage, SESSION_ACTIVITY_IMAGE_MAX_COUNT } from '../../utils/plannedSessionActivityImages.js';
import { checkPlannedTaskContent, checkPlannedTaskSeries, listPlannedLibraryTasks, loadPlannedContexts } from '../../data/plannedSessionsStore.js';
import { loadTaskObjectives, readObjectiveScope } from '../../data/trainingObjectiveAssignments.js';
import { printPlannedSessionDocument } from '../../utils/plannedSessionPrintOrientation.js';
import { assertPlannedSessionPrintFits } from '../../utils/plannedSessionPrintLayout.js';
import { copyExternalToTeam, saveExternalActivityAsTask, imageFile, imageData } from './externalSessionTransfers.jsx';

const panel = 'rounded-2xl border border-white/10 bg-[#0b1a2d]/85 p-4 sm:p-5';
const input = 'min-h-11 w-full rounded-xl border border-white/15 bg-[#071325] px-3 py-2 text-sm text-white';
const button = 'min-h-10 rounded-xl border border-white/15 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40';
const primary = `${button} bg-caudal-electric !text-slate-950`;
const normalized = value => String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es');
const filtersEmpty = { title: '', observed_team: '', category: '', coach: '', from: '', to: '', objectives: '' };
const emptyPositionMap = new Map();
const noAvailability = {};
const noGuests = [];

export default function ExternalSessionsSection({ client, membership, userId, onDirtyChange, onOpenTeamDraft, onBusyChange }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState(null);
  const [baseline, setBaseline] = useState(null);
  const [filters, setFilters] = useState(filtersEmpty);
  const [selection, setSelection] = useState([]);
  const [busy, setBusy] = useState(false);
  const operation = useRef(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [issues, setIssues] = useState([]);
  const [library, setLibrary] = useState([]);
  const [libraryLoading, setLibraryLoading] = useState(true);
  const [libraryError, setLibraryError] = useState('');
  const [contexts, setContexts] = useState([]);
  const [transfer, setTransfer] = useState(null);
  const [partial, setPartial] = useState(null);
  const [mcOptions, setMcOptions] = useState([]);
  const [pitchAppearance, setPitchAppearance] = useState('green');
  const [batch, setBatch] = useState(null);
  const printRef = useRef(null);
  const dirty = Boolean(session && (!baseline || JSON.stringify(session) !== JSON.stringify(baseline)));
  useEffect(() => { onDirtyChange?.(dirty || busy); }, [dirty, busy, onDirtyChange]);
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  const refresh = async () => {
    const next = await listExternalSessions(client, userId);
    setRows(next); setSelection(current => current.filter(id => next.some(row => row.id === id)));
  };
  useEffect(() => {
    let active = true;
    listExternalSessions(client, userId).then(data => { if (active) setRows(data); })
      .catch(cause => { if (active) setError(`No se pudo consultar el archivo. ${cause.message}`); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [client, userId]);
  useEffect(() => {
    let active = true;
    async function loadLibrary() {
      const available = await loadPlannedContexts(client, membership?.club_id);
      const authorized = (await Promise.all(available.filter(row => row.status === 'open').map(async row => {
        const { data, error } = await client.rpc('can_write_club_team_season', { target_club_team_season_id: row.id });
        if (error) throw error;
        return data === true ? row : null;
      }))).filter(Boolean);
      if (active) setContexts(authorized);
      const [series, content] = await Promise.all([checkPlannedTaskSeries(client), checkPlannedTaskContent(client)]);
      const tasks = await listPlannedLibraryTasks(client, membership?.club_id, series, content);
      const objectiveContext = authorized[0] || available[0];
      if (objectiveContext) {
        const scope = await readObjectiveScope(client, objectiveContext.id);
        if (scope?.canReadCatalog) {
          const entries = await loadTaskObjectives(client, tasks.map(task => task.id), scope.teamId);
          tasks.forEach(task => { task.objectiveEntries = entries.get(task.id)?.selection || []; });
        }
      }
      if (active) setLibrary(tasks);
    }
    loadLibrary().catch(cause => { if (active) setLibraryError(cause.message); }).finally(() => { if (active) setLibraryLoading(false); });
    return () => { active = false; };
  }, [client, membership?.club_id]);
  useEffect(() => {
    if (!batch) return undefined;
    let active = true;
    const title = document.title;
    const finish = () => { if (active) { setBatch(null); setBusy(false); operation.current = false; } };
    async function print() {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await document.fonts?.ready;
      await Promise.all([...printRef.current.querySelectorAll('img')].map(img => img.decode?.()));
      if (!active) return;
      assertPlannedSessionPrintFits(printRef.current);
      document.title = 'Sesiones externas';
      window.addEventListener('afterprint', finish, { once: true });
      printPlannedSessionDocument();
    }
    print().catch(cause => { if (active) { setError(cause.message); finish(); } });
    return () => { active = false; document.title = title; window.removeEventListener('afterprint', finish); };
  }, [batch]);
  useEffect(() => {
    let active = true;
    setMcOptions([]);
    if (transfer?.kind !== 'team' || !transfer.contextId) return undefined;
    client.from('planned_training_sessions').select('mc_number').eq('club_team_season_id', transfer.contextId)
      .not('mc_number', 'is', null).then(({ data, error }) => {
        if (!active || error) return;
        const assigned = [...new Set((data || []).map(row => row.mc_number).filter(number => Number.isInteger(number) && number > 0))].sort((a,b) => a-b);
        const next = (assigned.at(-1) || 0) + 1;
        setMcOptions(next <= 9999 ? [...assigned,next] : assigned);
      });
    return () => { active = false; };
  }, [client, transfer?.kind, transfer?.contextId]);
  const run = async action => {
    if (operation.current) return;
    operation.current = true; setBusy(true); setError(''); setNotice('');
    try { await action(); } catch (cause) { setError(cause.message || 'No se pudo completar la operación.'); if (cause.partialDraft) { setPartial(cause.partialDraft); setTransfer(null); } if (cause.createdTask || cause.creationUncertain) setTransfer(null); }
    finally { operation.current = false; setBusy(false); }
  };
  const discard = () => !dirty || window.confirm('Hay cambios sin guardar. ¿Descartarlos?');
  const edit = row => { if (discard()) run(async () => { const loaded = hydrateExternalSession(await loadExternalSession(client, userId, row.id)); setSession(loaded); setBaseline(loaded); setIssues([]); }); };
  const create = () => { if (!busy && discard()) { setSession(newExternalSession()); setBaseline(null); setIssues([]); setError(''); setNotice(''); } };
  const changeDocument = update => setSession(current => ({ ...current, document: update(current.document) }));
  const updateEditor = update => changeDocument(current => { const editor = update(current.editor); return { ...current, editor, distribution: externalDistribution(current, editor.slots) }; });
  const updateSlot = (id, update) => updateEditor(editor => ({ ...editor, slots: editor.slots.map(slot => slot.id === id ? update(slot) : slot) }));
  const updateTask = (slotId, itemId, key, value) => updateSlot(slotId, slot => updateExternalActivity(slot, itemId, key, value));
  const save = () => run(async () => {
    const problems = externalIssues(session); setIssues(problems);
    if (problems.length) throw new Error(problems[0].message);
    const dimensions = exerciseDimensionsPayload(session.document.exerciseDimensions, session.document.editor.slots);
    const distributionIssue = validateDistribution(session.document.distribution, session.document.roster, session.document.editor.slots);
    if (distributionIssue) throw new Error(distributionIssue);
    const field = session.document.fieldDimensions;
    if ((field.length_m || field.width_m) && !fieldIsMeasured(field)) throw new Error('Indica largo y ancho válidos del campo o deja ambos vacíos.');
    if (fieldIsMeasured(field) && dimensions.some(row => row.length_m > Number(field.length_m) || row.width_m > Number(field.width_m))) throw new Error('Las dimensiones de un ejercicio exceden las del campo.');
    const saved = hydrateExternalSession(await saveExternalSession(client, userId, session));
    setSession(saved); setBaseline(saved); setNotice('Sesión externa guardada.'); await refresh();
  });
  const duplicate = row => run(async () => {
    const original = hydrateExternalSession(await loadExternalSession(client, userId, row.id));
    const copy = hydrateExternalSession(await saveExternalSession(client, userId, copyExternalSession(original)));
    if (!dirty) { setSession(copy); setBaseline(copy); } await refresh(); setNotice('Copia independiente guardada.');
  });
  const remove = row => { if (window.confirm(`¿Eliminar definitivamente «${row.title}»?`)) run(async () => {
    await deleteExternalSession(client, userId, row);
    if (session?.id === row.id) { setSession(null); setBaseline(null); }
    await refresh(); setNotice('Sesión eliminada.');
  }); };
  const exportRows = async ids => {
    if (operation.current || !ids.length) return;
    operation.current = true; setBusy(true); setError('');
    try { setBatch(await Promise.all(ids.map(async id => externalPrintData(hydrateExternalSession(await loadExternalSession(client, userId, id)))))); }
    catch (cause) { setError(cause.message); setBusy(false); operation.current = false; }
  };
  const replaceItem = (slotId, itemId, replacement, images = []) => changeDocument(doc => ({ ...doc, editor: { ...doc.editor, slots: doc.editor.slots.map(slot => {
    if (slot.id !== slotId) return slot;
    const items = slot.items.map(item => item.id === itemId ? replacement : item);
    return { ...slot, items, duration: plannedExerciseTaskDuration(items, slot.duration) };
  }) }, activityImages: { ...doc.activityImages, [itemId]: images } }));
  const selectLibraryTask = (slotId, itemId, taskId) => run(async () => {
    const task = library.find(row => row.id === taskId);
    if (!task) throw new Error('La tarea no está disponible.');
    const previous = session.document.editor.slots.flatMap(slot => slot.items).find(item => item.id === itemId);
    if (previous.kind === 'library_task' && !window.confirm('¿Sustituir la copia de la tarea?')) return;
    const references = task.representationImage ? (Array.isArray(task.representationImage) ? task.representationImage : [task.representationImage]) : [];
    const images = await Promise.all(references.map(async ref => imageData(await imageFile(ref))));
    replaceItem(slotId, itemId, snapshotExternalTask(itemId, task), images);
    const metres = taskZoneMetres({ items: [snapshotExternalTask(itemId, task)] });
    if (metres) changeDocument(doc => { const measure = doc.exerciseDimensions[slotId] || metres; return { ...doc, exerciseDimensions: { ...doc.exerciseDimensions, [slotId]: measure }, distribution: { ...doc.distribution, space_zones: doc.distribution.space_zones.map(zone => zone.slot_id === slotId ? zoneFromMetres(zone, doc.fieldDimensions, measure) || zone : zone) } }; });
  });
  const removeItem = (slotId, itemId) => changeDocument(doc => {
    const images = { ...doc.activityImages }; delete images[itemId];
    return { ...doc, activityImages: images, editor: { ...doc.editor, slots: doc.editor.slots.map(slot => slot.id === slotId ? { ...slot, items: slot.items.filter(item => item.id !== itemId) } : slot) } };
  });
  const removeSlot = slotId => { if (window.confirm('¿Retirar este ejercicio y sus actividades?')) changeDocument(doc => {
    const images = { ...doc.activityImages }; doc.editor.slots.find(slot => slot.id === slotId).items.forEach(item => delete images[item.id]);
    const slots = doc.editor.slots.filter(slot => slot.id !== slotId); const dimensions = { ...doc.exerciseDimensions }; delete dimensions[slotId];
    return { ...doc, editor: { ...doc.editor, slots }, activityImages: images, exerciseDimensions: dimensions, distribution: externalDistribution(doc, slots) };
  }); };
  const reorder = (array, index, target) => { const next = [...array]; if (index >= 0 && target >= 0 && target < next.length) [next[index], next[target]] = [next[target], next[index]]; return next; };
  const moveSlot = (id, direction) => updateEditor(editor => {
    const index = editor.slots.findIndex(slot => slot.id === id); const siblings = editor.slots.map((slot, i) => slot.phase === editor.slots[index].phase ? i : -1).filter(i => i !== -1);
    return { ...editor, slots: reorder(editor.slots, index, siblings[siblings.indexOf(index) + direction] ?? -1) };
  });
  const moveItemToSlot = (sourceId, itemId, targetId) => updateEditor(editor => {
    const source = editor.slots.find(slot => slot.id === sourceId); const target = editor.slots.find(slot => slot.id === targetId); const item = source?.items.find(entry => entry.id === itemId);
    if (!item || source.items.length < 2 || !target || target.items.length >= 2 || sourceId === targetId) return editor;
    return { ...editor, slots: editor.slots.map(slot => { const items = slot.id === sourceId ? slot.items.filter(entry => entry.id !== itemId) : slot.id === targetId ? [...slot.items, item] : slot.items; return items === slot.items ? slot : { ...slot, items, duration: plannedExerciseTaskDuration(items, slot.duration) }; }) };
  });
  const imagesUpdate = (id, update) => changeDocument(doc => ({ ...doc, activityImages: { ...doc.activityImages, [id]: update(doc.activityImages[id] || []) } }));
  const addImages = (id, files) => run(async () => {
    if ((session.document.activityImages[id]?.length || 0) + files.length > SESSION_ACTIVITY_IMAGE_MAX_COUNT) throw new Error(`Máximo ${SESSION_ACTIVITY_IMAGE_MAX_COUNT} imágenes por actividad.`);
    const images = await Promise.all(files.map(file => imageData(validateSessionActivityImage(file)))); imagesUpdate(id, current => [...current, ...images]);
  });
  const changeRoster = text => changeDocument(doc => { const roster = externalRoster(text, doc.roster); return { ...doc, roster, rosterText: text, distribution: reconcilePlayerLayoutWithRoster(roster.length ? doc.distribution : { ...doc.distribution, formation_key: null }, roster, emptyPositionMap) }; });
  const changeZone = (slotId, patch) => changeDocument(doc => { const zones = doc.distribution.space_zones.map(zone => zone.slot_id === slotId ? { ...zone, ...patch } : zone); const zone = zones.find(row => row.slot_id === slotId); return { ...doc, distribution: { ...doc.distribution, space_zones: zones }, exerciseDimensions: fieldIsMeasured(doc.fieldDimensions) && ('w' in patch || 'h' in patch) ? { ...doc.exerciseDimensions, [slotId]: metresFromZone(zone, doc.fieldDimensions) } : doc.exerciseDimensions }; });
  const changeDimension = (slotId, key, value) => changeDocument(doc => { const dimensions = { ...doc.exerciseDimensions, [slotId]: { ...doc.exerciseDimensions[slotId], [key]: value } }; return { ...doc, exerciseDimensions: dimensions, distribution: { ...doc.distribution, space_zones: doc.distribution.space_zones.map(zone => zone.slot_id === slotId ? zoneFromMetres(zone, doc.fieldDimensions, dimensions[slotId]) || zone : zone) } }; });
  const openTransfer = (kind, row, task = null, slot = null) => setTransfer({ kind, row, task, slot, contextId: contexts[0]?.id || '', date: '', mc: '', objective: task?.externalObjectives?.filter(Boolean).join(' · ') || (task && getPlannedLibraryValue(task, 'objective')) || '' });
  const executeTransfer = () => {
    if (transfer.kind === 'team' && !discard()) return;
    return run(async () => {
    const context = contexts.find(row => row.id === transfer.contextId);
    if (!context) throw new Error('Selecciona un CTS abierto y autorizado.');
    if (transfer.kind === 'task') {
      await saveExternalActivityAsTask(client, userId, context, transfer.row, transfer.slot, transfer.task, transfer.objective);
      setTransfer(null); setNotice('Nueva tarea guardada en la biblioteca del equipo seleccionado.');
    } else {
      const source = hydrateExternalSession(await loadExternalSession(client, userId, transfer.row.id));
      const draft = await copyExternalToTeam(client, userId, context, source, transfer.date, transfer.mc);
      setTransfer(null); setNotice(`Borrador del equipo creado (${draft.id}).`); onOpenTeamDraft?.({ id: draft.id, contextId: context.id });
    }
    });
  };
  const changeField = (key, value) => changeDocument(current => {
    const fieldDimensions = { ...current.fieldDimensions, [key]: value };
    return { ...current, fieldDimensions, distribution: { ...current.distribution, space_zones: current.distribution.space_zones.map(zone => zoneFromMetres(zone, fieldDimensions, current.exerciseDimensions[zone.slot_id]) || zone) } };
  });
  const changeZoneMetres = (id, dimensions) => {
    const zone = doc.distribution.space_zones.find(row => row.slot_id === id);
    const scaled = zoneFromMetres(zone, doc.fieldDimensions, dimensions);
    if (!scaled) { setError('Las dimensiones exceden el campo.'); return false; }
    changeDocument(current => ({ ...current, exerciseDimensions: { ...current.exerciseDimensions, [id]: dimensions }, distribution: { ...current.distribution, space_zones: current.distribution.space_zones.map(row => row.slot_id === id ? scaled : row) } }));
    return true;
  };
  const matched = rows.filter(row => Object.entries(filters).every(([key, value]) => !value || (key === 'from' ? row.session_date && row.session_date >= value : key === 'to' ? row.session_date && row.session_date <= value : normalized(key === 'objectives' ? row.objectives?.join(' ') : row[key]).includes(normalized(value)))));
  const doc = session?.document;
  return <main className="space-y-4 pb-24">
    <header className={panel}><h2 className="text-2xl font-black text-white">Sesiones externas</h2><p className="text-sm text-slate-400">Archivo personal de entrenamientos observados.</p><div className="mt-3 flex flex-wrap gap-2"><button className={primary} disabled={busy || loading || !userId} onClick={create}>Nueva sesión externa</button><button className={button} disabled={busy || !selection.length} onClick={() => exportRows(selection)}>Exportar selección PDF ({selection.length})</button></div></header>
    {!!error && <p role="alert" className="rounded-xl bg-red-950 p-3 text-red-100">{error}</p>}{partial && <button className={button} onClick={() => { if (discard()) onOpenTeamDraft?.(partial); }}>Abrir borrador incompleto</button>}{notice && <p role="status" className="rounded-xl bg-emerald-950 p-3 text-emerald-100">{notice}</p>}
    <section className={panel} aria-label="Archivo de sesiones externas">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[['title','Buscar por nombre'],['observed_team','Club o equipo'],['category','Categoría'],['coach','Entrenador'],['from','Desde','date'],['to','Hasta','date'],['objectives','Objetivos']].map(([key,label,type]) => <label key={key} className="text-xs text-slate-300">{label}<input className={input} type={type || 'search'} value={filters[key]} onChange={event => setFilters(current => ({ ...current, [key]: event.target.value }))} /></label>)}<button className={button} onClick={() => setFilters(filtersEmpty)}>Limpiar filtros</button></div>
      <div className="mt-4 flex gap-3 items-center"><button className={button} disabled={busy || !matched.length} onClick={() => setSelection(current => [...new Set([...current, ...matched.map(row => row.id)])])}>Seleccionar visibles</button><button className={button} onClick={() => setSelection([])}>Limpiar selección</button></div>
      {loading ? <p>Cargando archivo…</p> : !matched.length ? <p className="mt-4 text-slate-400">No hay sesiones externas para estos filtros.</p> : <ul className="mt-3 divide-y divide-white/10">{matched.map(row => <li key={row.id} className="flex flex-wrap items-center gap-3 py-3"><input type="checkbox" aria-label={`Seleccionar ${row.title}`} checked={selection.includes(row.id)} onChange={event => setSelection(current => event.target.checked ? [...current, row.id] : current.filter(id => id !== row.id))} /><div className="flex-1 min-w-40"><button className="font-bold text-white text-left" disabled={busy} onClick={() => edit(row)}>{row.title}</button><p className="text-xs text-slate-400">{[row.observed_team,row.category,row.coach,row.session_date].filter(Boolean).join(' · ')}</p><p className="text-xs text-slate-400">{row.objectives?.join(' · ')}</p></div><div className="flex flex-wrap gap-2"><button className={button} disabled={busy} onClick={() => edit(row)}>Consultar / editar</button><button className={button} disabled={busy} onClick={() => duplicate(row)}>Duplicar</button><button className={button} disabled={busy} onClick={() => exportRows([row.id])}>PDF</button><button className={button} disabled={busy || !contexts.length} onClick={() => openTransfer('team', row)}>Duplicar al equipo</button><button className={button} disabled={busy} onClick={() => { if (session?.id !== row.id || discard()) remove(row); }}>Eliminar</button></div></li>)}</ul>}
    </section>
    {doc && <section className="space-y-3" aria-label="Ficha de sesión externa"><div className={`${panel} flex flex-wrap gap-2 items-center`}><h3 className="mr-auto font-bold text-white">{session.title || 'Nueva sesión externa'}</h3><span className="text-sm text-slate-400">{dirty ? 'Cambios sin guardar' : 'Guardada'}</span><button className={primary} disabled={busy || !dirty} onClick={save}>Guardar cambios</button><button className={button} disabled={busy} onClick={() => { if (discard()) { setSession(null); setBaseline(null); } }}>Cerrar ficha</button></div>
      <PlannedSessionDocument key={session.id} editor={{ ...doc.editor, id: session.id, revision: session.revision }} selected={externalIdentity(session)} canEdit busy={busy} fieldIssue={(field, slotId, itemId) => issues.find(issue => issue.field === field && issue.slotId === slotId && issue.itemId === itemId)?.message}
        external={{ ...session, onChange: (key,value) => setSession(current => ({ ...current, [key]: value })), onRosterChange: changeRoster, onGroupsChange: value => changeDocument(current => ({ ...current, groups: value })) }} pitchAppearance={pitchAppearance} onPitchAppearanceChange={setPitchAppearance}
        updateEditor={updateEditor} updateSlot={updateSlot} updateTask={updateTask} moveSlot={moveSlot} moveItem={(slotId,itemId,direction) => updateSlot(slotId, slot => { const index = slot.items.findIndex(item => item.id === itemId); return { ...slot, items: reorder(slot.items,index,index+direction) }; })} moveItemToSlot={moveItemToSlot}
        addExercise={phase => updateEditor(editor => ({ ...editor, slots: [...editor.slots, { id: crypto.randomUUID(), phase, duration: '', items: [blankExternalActivity()] }] }))} addTask={id => updateSlot(id, slot => slot.items.length < 2 ? { ...slot, items: [...slot.items, blankExternalActivity()] } : slot)} removeTask={(slotId,itemId) => { if (window.confirm('¿Retirar esta actividad?')) removeItem(slotId,itemId); }} removeSlot={removeSlot} changePhase={(id,phase) => updateSlot(id,slot => ({ ...slot, phase }))}
        libraryTasks={library} libraryLoading={libraryLoading} libraryError={libraryError} selectLibraryTask={selectLibraryTask} switchToFreeTask={(slotId,itemId) => { if (window.confirm('¿Sustituir por una actividad libre?')) replaceItem(slotId,itemId,blankExternalActivity(itemId)); }}
        roster={doc.roster} guests={noGuests} frozen selectedMembershipIds={[]} availability={noAvailability} positionById={emptyPositionMap} distribution={doc.distribution}
        onFormationChange={formation => changeDocument(current => ({ ...current, distribution: { ...current.distribution, formation_key: current.roster.length ? formation : null, player_layout: autoPlayerLayout(current.roster, emptyPositionMap, formation) } }))} onPlayerMove={(id,target) => changeDocument(current => ({ ...current, distribution: { ...current.distribution, player_layout: movePlayerBoardLayout(current.distribution.player_layout,id,target,current.distribution.formation_key) } }))}
        fieldDimensions={doc.fieldDimensions} printedFieldDimensions={doc.fieldDimensions} boardV11Enabled onFieldDimensionsChange={changeField} onZoneChange={changeZone} onZoneMetresChange={changeZoneMetres}
        exerciseDimensionsSupported exerciseDimensions={doc.exerciseDimensions} printedExerciseDimensions={doc.exerciseDimensions} onExerciseDimensionChange={changeDimension} exerciseDimensionIssue={() => ''} seriesSupported contentSupported libraryVideoLinksSupported
        onFixBoardDefault={() => {}} playerDefaultBlockReason="Configuración personal de esta sesión" fieldDefaultBlockReason="Configuración personal de esta sesión" onMaterialChange={value => updateEditor(editor => ({ ...editor, header: { ...editor.header, material: value } }))}
        activityImages={doc.activityImages} onAddActivityImages={addImages} onRemoveActivityImage={(id,image) => imagesUpdate(id,images => images.filter(row => row.id !== image.id))} onMoveActivityImage={(id,from,to) => imagesUpdate(id,images => reorder(images,from,to))} onReplaceActivityImage={(id,image,file) => run(async () => { const replacement = await imageData(validateSessionActivityImage(file)); imagesUpdate(id,images => images.map(row => row.id === image.id ? replacement : row)); })}
        onSaveAsTask={(slot,task) => openTransfer('task',session,task,slot)} />
    </section>}
    {transfer && <div className="fixed inset-0 z-[100] bg-black/75 flex justify-center items-center p-4"><section role="dialog" aria-modal="true" className={`${panel} w-full max-w-lg space-y-3`}><h3 className="text-xl font-bold text-white">{transfer.kind === 'task' ? 'Guardar actividad en Tareas' : 'Duplicar como borrador del equipo'}</h3><label className="block text-sm text-white">Equipo y temporada<select className={input} value={transfer.contextId} disabled={busy} onChange={event => setTransfer(current => ({ ...current, contextId: event.target.value }))}><option value="">Seleccionar CTS abierto</option>{contexts.map(context => <option key={context.id} value={context.id}>{context.team_name} · {context.label}</option>)}</select></label>
      {transfer.kind === 'task' ? <label className="block text-sm text-white">Objetivo principal (requerido en Tareas)<input className={input} value={transfer.objective} onChange={event => setTransfer(current => ({ ...current, objective: event.target.value }))} /></label> : <><label className="block text-sm text-white">Fecha<input className={input} type="date" min={contexts.find(context => context.id === transfer.contextId)?.starts_on} max={contexts.find(context => context.id === transfer.contextId)?.ends_on} value={transfer.date} onChange={event => setTransfer(current => ({ ...current, date: event.target.value }))} /></label><label className="block text-sm text-white">Microciclo<input className={input} type="number" min="1" max="9999" list="external-copy-microcycles" value={transfer.mc} onChange={event => setTransfer(current => ({ ...current, mc: event.target.value }))} /><datalist id="external-copy-microcycles">{mcOptions.map(number => <option key={number} value={number} />)}</datalist></label><p className="text-xs text-slate-300">La copia se crea con actividades libres, sus textos y objetivos. Las pizarras se conservan como imágenes y los nombres de los jugadores observados quedan en el archivo externo.</p></>}
      {error && <p role="alert" className="text-red-200">{error}</p>}<div className="flex gap-2"><button className={button} disabled={busy} onClick={() => setTransfer(null)}>Cancelar</button><button className={primary} disabled={busy || !transfer.contextId} onClick={executeTransfer}>Crear copia</button></div></section></div>}
    {batch && <PlannedSessionBatchPrint sessions={batch} printRef={printRef} pitchAppearance={pitchAppearance} />}
  </main>;
}
