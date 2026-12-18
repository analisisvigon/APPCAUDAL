import { useEffect, useRef, useState } from 'react';
import FreeActivityClassification from '../FreeActivityClassification.jsx';
import TrainingObjectiveSelector from './TrainingObjectiveSelector.jsx';
import { objectiveSelection } from '../../data/trainingObjectiveAssignments.js';
import { splitTrainingObjectiveText, trainingObjectiveNames } from '../../utils/trainingObjectiveText.js';
import { externalItemObjectives } from '../../utils/externalSessions.js';
import { plannedSessionArtwork } from '../../utils/plannedSessionArtwork.js';
import { readTrainingTaskEditorPayload } from '../../utils/trainingTaskEditorPayload.js';
import {
  getPlannedDuration, getPlannedLibrarySource, getPlannedLibraryValue, PLANNED_PHASES,
  getPlannedLibraryVideoUrls, getPlannedFreeVideoUrls, normalizePlannedVideoUrls,
  sessionExerciseMaterials, sessionMaterialKey,
  PLANNED_MICROCYCLE_OPTIONS, isPlannedMicrocycle, plannedMicrocycleDisplay,
} from '../../utils/plannedSessions';
import { needsPlannedTextFragmentation, needsPlannedWideSheet, planPlannedSessionPrintSheets, planPlannedSessionSheets } from '../../utils/plannedSessionSheetPages';
import { getPlannedSessionBoardTeams } from '../../utils/plannedSessionBoardTeams';
import { printPlannedSessionDocument } from '../../utils/plannedSessionPrintOrientation';
import { assertPlannedSessionPrintFits, fitPlannedSessionPrint, plannedSessionPrintReport } from '../../utils/plannedSessionPrintLayout';
import TrainingTaskBoardPreview from './TrainingTaskBoardPreview';
import TrainingTaskBoardEditor from './TrainingTaskBoardEditor';
import PlannedSessionPrint from './PlannedSessionPrint';
import SessionPitchAppearance from './SessionPitchAppearance';
import PlannedSessionRoster from './PlannedSessionRoster';
import PlannedSessionActivityImageGrid from './PlannedSessionActivityImageGrid';
import { assertHistoricalImagesReady } from '../../utils/plannedSessionActivityImages.js';
import { SessionPlayerDistribution, SessionSpaceDistribution } from './PlannedSessionDistributionBoards';
import { sessionPlayerCounts } from '../../utils/plannedSessionPlayers';
import { selectPrintableDistribution } from '../../utils/plannedSessionDistributions';
import { OWN_CLUB_IDENTITY, getOwnClubDisplayName } from '../../constants/clubIdentity';
import './plannedSessionDocument.css';

const PhaseName = ({ phase }) => PLANNED_PHASES.find((entry) => entry.key === phase)?.label || phase;
const CAUDAL_TEAM_ID = '85a16f33-9fe5-44d4-b85d-37d73651ebf6';
const A4_LANDSCAPE_WIDTH_PX = 297 * 96 / 25.4;

function SheetField({ label, value, onChange, disabled, issue, type = 'text', multiline = false,
  printMirror = multiline, positiveOptionalInteger = false, className = '', suggestions = [], suggestionListId = '', hint = '', maxLength }) {
  const handleChange = (nextValue) => {
    if (!positiveOptionalInteger || nextValue === '' || /^[1-9]\d*$/.test(nextValue)) onChange(nextValue);
  };
  return <label className={`planned-sheet-field ${printMirror ? 'planned-sheet-field-print-mirror' : ''} ${className}`}>
    <span>{label}</span>
    {multiline ? <textarea value={value ?? ''} onChange={(event) => handleChange(event.target.value)} disabled={disabled}
      maxLength={maxLength}
      aria-invalid={Boolean(issue)} /> : <input type={type} value={value ?? ''}
      list={suggestionListId || undefined}
      min={positiveOptionalInteger ? 1 : undefined} step={positiveOptionalInteger ? 1 : undefined}
      inputMode={positiveOptionalInteger ? 'numeric' : undefined}
      onClick={(event) => {
        if (!disabled && ['date', 'time'].includes(type)) {
          try { event.currentTarget.showPicker?.(); } catch { /* El control nativo sigue disponible. */ }
        }
      }}
      onChange={(event) => handleChange(event.target.value)} disabled={disabled} aria-invalid={Boolean(issue)} />}
    {suggestionListId ? <datalist id={suggestionListId}>{suggestions.map((name) => <option key={name} value={name} />)}</datalist> : null}
    {hint ? <span className="planned-sheet-reserved-hint">{hint}</span> : null}
    {printMirror ? <span className="planned-sheet-print-text" aria-hidden="true">{value ?? ''}</span> : null}
    {issue ? <small role="alert">{issue}</small> : null}
  </label>;
}

function PendingArea({ label, children, className = '' }) {
  return <div className={`planned-sheet-pending ${className}`} aria-label={`${label}: área reservada`}>
    <b>{label}</b>{children}
  </div>;
}

function ActivityImages({ task, images, persisted, disabled, onAdd, onRemove, onReplace, onMove }) {
  return <div className="planned-activity-images-editor">
    {images.length ? <PlannedSessionActivityImageGrid images={images} /> : <PendingArea label="Pizarra o imágenes de la actividad" />}
    {!persisted ? <small>La sesión y esta actividad se guardarán antes de iniciar la subida.</small> : null}
    <div className="planned-activity-image-actions">
      <label className="planned-activity-image-upload" aria-disabled={disabled}>Añadir imágenes
        <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={disabled}
          onChange={(event) => { const files = [...event.target.files]; event.target.value = ''; if (files.length) onAdd(task.id, files, persisted); }} />
      </label>
      {images.map((image, index) => <div key={image.id} className="planned-activity-image-row">
        <span title={image.originalName}>{index + 1}. {image.originalName}</span>
        <button type="button" disabled={disabled || index === 0} onClick={() => onMove(task.id, index, index - 1)} aria-label={`Mover ${image.originalName} a la izquierda`}>←</button>
        <button type="button" disabled={disabled || index === images.length - 1} onClick={() => onMove(task.id, index, index + 1)} aria-label={`Mover ${image.originalName} a la derecha`}>→</button>
        <label aria-disabled={disabled}>Sustituir<input type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled}
          onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) onReplace(task.id, image, file); }} /></label>
        <button type="button" disabled={disabled} onClick={() => onRemove(task.id, image)}>Quitar</button>
      </div>)}
    </div>
  </div>;
}

function VideoLinksEditor({ urls = [], disabled, onChange }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const next = normalizePlannedVideoUrls([...urls, draft]);
    if (next.length !== urls.length) onChange(next);
    setDraft('');
  };
  return <div className="planned-video-links-editor" aria-label="Vídeos del ejercicio">
    {urls.map((url, index) => <div className="planned-video-link-row" key={url}>
      <a href={url} target="_blank" rel="noreferrer">Vídeo {index + 1}</a>
      <button type="button" disabled={disabled} onClick={() => onChange(urls.filter((_, position) => position !== index))}>Quitar</button>
    </div>)}
    {!disabled ? <div className="planned-video-link-add"><input type="url" value={draft} placeholder="https://…" aria-label="Nuevo enlace HTTPS" onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); add(); } }} /><button type="button" onClick={add} disabled={!draft.trim()}>Añadir vídeo</button></div> : null}
  </div>;
}

function SheetIdentity({ selected, page, leagueLogoUrl, cancelled }) {
  return <header className="planned-sheet-identity">
    {(!selected.external && (selected.team_id === CAUDAL_TEAM_ID || [OWN_CLUB_IDENTITY.name, OWN_CLUB_IDENTITY.shortName].includes(selected.team_name)))
      && OWN_CLUB_IDENTITY.crest
      ? <img src={OWN_CLUB_IDENTITY.crest} alt={`Escudo de ${OWN_CLUB_IDENTITY.shortName}`} onError={(event) => { event.currentTarget.style.visibility = 'hidden'; }} />
      : <div className="planned-sheet-team-crest-pending" aria-label="Espacio reservado para el escudo del equipo">{!selected.external && <span className="planned-sheet-reserved-hint">Escudo pendiente</span>}</div>}
    <div><strong>{selected.team_id === CAUDAL_TEAM_ID ? getOwnClubDisplayName(selected.team_name) : selected.team_name}</strong><span>{selected.label} · Hoja {page}</span>
      {cancelled ? <span className="planned-sheet-cancelled">ANULADA</span> : null}</div>
    <div className={`planned-sheet-federation${leagueLogoUrl ? ' planned-sheet-federation-logo' : ''}`} aria-label="Escudo de Liga">
      {leagueLogoUrl ? <img src={leagueLogoUrl} alt="Escudo de Liga" referrerPolicy="no-referrer" /> : null}
    </div>
  </header>;
}

function LibraryTaskPicker({ task, slotId, tasks, loading, error, disabled, onSelect, onFree }) {
  const [query, setQuery] = useState('');
  const [taskType, setTaskType] = useState('');
  const types = [...new Set(tasks.map((row) => row.task_type).filter(Boolean))].sort();
  const matched = tasks.filter((row) =>
    (!taskType || row.task_type === taskType) &&
    row.name?.toLocaleLowerCase('es').includes(query.trim().toLocaleLowerCase('es')));
  return <div className="planned-sheet-library-picker">
    <span>{task.kind === 'library_task' ? 'Copia de Biblioteca' : 'Actividad libre'}</span>
    {!disabled ? <details>
      <summary>{task.kind === 'library_task' ? 'Cambiar tarea de Biblioteca' : 'Añadir tarea desde Biblioteca'}</summary>
      <div className="planned-sheet-library-panel">
        <label>Buscar por nombre <input value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        {types.length > 1 ? <label>Tipo deportivo <select value={taskType} onChange={(event) => setTaskType(event.target.value)}>
          <option value="">Todos</option>{types.map((type) => <option key={type} value={type}>{type}</option>)}
        </select></label> : null}
        {loading ? <p>Cargando tareas autorizadas…</p> : null}
        {error ? <p role="alert">{error}</p> : null}
        {!loading && !error && !matched.length ? <p>No hay tareas visibles para este filtro y club.</p> : null}
        <div className="planned-sheet-library-results">
          {matched.slice(0, 30).map((row) => <button type="button" key={row.id}
            onClick={(event) => { onSelect(slotId, task.id, row.id); event.currentTarget.closest('details').open = false; }}>
            <strong>{row.name}</strong><small>{[row.task_type, row.game_phase, row.duration_minutes && `${row.duration_minutes} min`].filter(Boolean).join(' · ')}</small>
          </button>)}
        </div>
        {matched.length > 30 ? <p>Mostrando 30 de {matched.length}; acota la búsqueda.</p> : null}
      </div>
    </details> : null}
    {!disabled && task.kind === 'library_task' ? <button type="button" onClick={() => onFree(slotId, task.id)}>Crear actividad libre</button> : null}
  </div>;
}

function ExerciseBlock({ slot, number, phase, canEdit, busy, issue, updateSlot, updateTask,
  moveSlot, phaseIndex, phaseCount, changePhase, removeSlot, addTask, removeTask,
  swapTasks, moveTaskToSlot, targets, fieldIssue, libraryTasks, libraryLoading,
  libraryError, selectLibraryTask, switchToFreeTask, openBoard,
  exerciseDimensionsSupported, exerciseDimensions, onExerciseDimensionChange, exerciseDimensionIssue,
  seriesSupported, contentSupported, libraryVideoLinksSupported, activityImages, persistedItemIds,
  libraryTaskImages, objectiveCatalog, canEditObjectives, openObjectives,
  onAddActivityImages, onRemoveActivityImage, onReplaceActivityImage, onMoveActivityImage, external, onSaveAsTask }) {
  if (!slot) return <div className="planned-sheet-exercise planned-sheet-exercise-empty">
    <h3><PhaseName phase={phase} /></h3><p className="planned-sheet-reserved-hint">Sin ejercicio planificado en esta fase.</p>
  </div>;
  const dual = slot.items.length === 2;
  return <section className={`planned-sheet-exercise ${dual ? 'planned-sheet-exercise-dual' : ''} ${issue ? 'planned-sheet-exercise-error' : ''} ${needsPlannedTextFragmentation(slot) ? 'planned-sheet-exercise-continuation' : ''}`}
    data-planned-slot-id={slot.id}>
    <div className="planned-sheet-exercise-heading">
      <strong>{phase === 'main' ? `Tarea ${number}` : <PhaseName phase={phase} />}</strong>
      <span>Ejercicio {number}{dual ? ' · Tareas A y B simultáneas' : ''}</span>
    </div>
    <div className={`planned-sheet-task-columns ${dual ? 'planned-sheet-task-columns-dual' : ''}`}>
      {slot.items.map((task, index) => {
        const taskActivityImages = activityImages[task.id] || [];
        const hasFreeImages = task.kind === 'free' && taskActivityImages.length > 0;
        const { payload: boardPayload, boardKind, hasBoard, images, unavailableImages } =
          plannedSessionArtwork(task, taskActivityImages, libraryTaskImages);
        const boardTeams = task.kind === 'library_task' || external ? getPlannedSessionBoardTeams(boardPayload) : [];
        const secondary = [
          ['objective', 'Objetivo'], ['technical_content', 'Contenido técnico'],
          ['tactical_content', 'Contenido táctico general (heredado)'],
          ['tactical_content_offensive', 'Contenido táctico ofensivo', true],
          ['tactical_content_defensive', 'Contenido táctico defensivo', true],
          ['observations', 'Observaciones de la tarea'],
        ];
        const secondaryValue = field => field === 'objective' ? splitTrainingObjectiveText(getPlannedLibraryValue(task, field)).manual
          : getPlannedLibraryValue(task, field);
        const hasSecondary = secondary.some(([field]) => String(secondaryValue(field) ?? '').trim());
        const hasMaterial = String(getPlannedLibraryValue(task, 'material') ?? '').trim();
        const count = getPlannedLibraryValue(task, 'series_count');
        const perSeries = getPlannedLibraryValue(task, 'minutes_per_series');
        const hasSeries = count !== null && count !== undefined && count !== '' ||
          perSeries !== null && perSeries !== undefined && perSeries !== '';
        const objectiveEntries = task.objectiveEntries ?? (task.kind === 'library_task' && !task.snapshot
          ? libraryTasks.find(entry => entry.id === task.sourceTaskId)?.objectiveEntries : []);
        const objectives = trainingObjectiveNames(objectiveEntries, task.objectiveSelection, objectiveCatalog?.options);
        const objectiveLine = external ? <SheetField label="Objetivos de entrenamiento (uno por línea)" multiline value={externalItemObjectives(task).join('\n')} disabled={!canEdit || busy}
          onChange={value => updateTask(slot.id, task.id, 'externalObjectives', value.split('\n'))} /> : (objectives.length > 0 || (objectiveCatalog?.teamId && objectiveEntries && canEditObjectives)) &&
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 px-2 py-1 text-xs">
            {objectives.length > 0 && <span className="min-w-0 [overflow-wrap:anywhere]"><strong>Objetivos:</strong> {objectives.join(' · ')}</span>}
            {objectiveCatalog?.canWrite && objectiveEntries && canEditObjectives && <button type="button"
              className="rounded border border-slate-400 px-1.5 py-0.5 text-blue-900" disabled={busy}
              onClick={() => openObjectives(task.id)}>Editar objetivos</button>}
          </div>;
        return <div className={`planned-sheet-task ${task.kind === 'library_task' ? 'planned-sheet-library-task' : ''}`} key={task.id}>
        <div className="planned-sheet-task-head">Tarea {String.fromCharCode(65 + index)}{index === 0 ? ' · principal' : ' · simultánea'}</div>
        <LibraryTaskPicker task={task} slotId={slot.id} tasks={libraryTasks} loading={libraryLoading}
          error={libraryError} disabled={!canEdit || busy || hasFreeImages} onSelect={selectLibraryTask} onFree={switchToFreeTask} />
        {external && canEdit && <div className="planned-sheet-task-tools"><button type="button" disabled={busy} onClick={() => onSaveAsTask(slot, task)}>Guardar como nueva tarea</button></div>}
        {external && task.kind === 'library_task' && <details className="planned-sheet-task-tools"><summary>Tipología, fase y momento</summary><FreeActivityClassification value={task.statisticalClassification} disabled={!canEdit || busy} onChange={value => updateTask(slot.id, task.id, 'statisticalClassification', value)} /></details>}
        {hasFreeImages ? <small className="planned-activity-image-lock-note">Quita las imágenes antes de sustituir o retirar esta actividad.</small> : null}
        {task.kind === 'library_task' ? <>
          {!task.snapshot ? <p className="planned-sheet-copy-note">Vista previa. La dosificación se personaliza solo para esta sesión al guardar la copia.</p> : null}
          <SheetField label="Nombre" value={getPlannedLibraryValue(task, 'name')} className="planned-sheet-objective"
            disabled={!canEdit || busy || !task.snapshot}
            issue={fieldIssue('name', slot.id, task.id)}
            onChange={(value) => updateTask(slot.id, task.id, 'name', value)} />
          {objectiveLine}
          <div className="planned-sheet-task-body">
            <div className="planned-sheet-explanation"><b>EXPLICACIÓN</b>
              <SheetField label="DESARROLLO" value={getPlannedLibraryValue(task, 'description')} multiline printMirror
                className="planned-sheet-description"
                disabled={!canEdit || busy || !task.snapshot}
                onChange={(value) => updateTask(slot.id, task.id, 'description', value)} />
              {(contentSupported && canEdit && task.snapshot) ||
                  String(getPlannedLibraryValue(task, 'exercise_rules') ?? '').trim()
                ? <SheetField label="Reglas del ejercicio" value={getPlannedLibraryValue(task, 'exercise_rules')}
                  multiline printMirror maxLength={10000}
                  disabled={!canEdit || busy || !task.snapshot || !contentSupported}
                  issue={fieldIssue('exercise_rules', slot.id, task.id)}
                  onChange={(value) => updateTask(slot.id, task.id, 'exercise_rules', value)} /> : null}
              {(canEdit && task.snapshot) || hasSecondary || hasMaterial ? <details className="planned-sheet-task-details">
                <summary>Más detalles{hasSecondary || hasMaterial ? ' · con contenido' : ''}</summary>
                {(canEdit && task.snapshot) || hasMaterial
                  ? <SheetField label="Material" value={getPlannedLibraryValue(task, 'material')} multiline
                    disabled={!canEdit || busy || !task.snapshot}
                    onChange={(value) => updateTask(slot.id, task.id, 'material', value)} /> : null}
                {secondary.map(([field, label, needsContent]) => (canEdit && task.snapshot &&
                    (field !== 'tactical_content' || String(getPlannedLibrarySource(task).tactical_content ?? '').trim()) &&
                    (!needsContent || contentSupported)) ||
                    String(secondaryValue(field) ?? '').trim()
                  ? <SheetField key={field} label={label} value={secondaryValue(field)} multiline
                    maxLength={needsContent ? 10000 : undefined}
                    disabled={!canEdit || busy || !task.snapshot || (needsContent && !contentSupported)}
                    issue={fieldIssue(field, slot.id, task.id)}
                    onChange={(value) => updateTask(slot.id, task.id, field, value)} /> : null)}
              </details> : null}
            </div>
            <div className="planned-sheet-representation"><b>REPRESENTACIÓN GRÁFICA</b>
              {hasBoard && <div className="planned-sheet-board-visual"><TrainingTaskBoardPreview payload={boardPayload} /></div>}
              {images.length > 0 && <PlannedSessionActivityImageGrid className="planned-sheet-board-visual planned-sheet-artwork-images" images={images} />}
              {!hasBoard && !images.length && <div className="planned-sheet-board-visual">
                <span>{['invalid', 'unsupported'].includes(boardKind) ? 'Pizarra de la copia no disponible' : 'Sin pizarra en la copia'}</span>
              </div>}
              {unavailableImages > 0
                ? <small className="planned-sheet-library-image-unavailable">Imagen original no disponible.</small> : null}
              {boardTeams.length ? <div className="planned-sheet-team-lists" aria-label="Equipos y jugadores asignados en la pizarra">
                {boardTeams.map((team) => <div className="planned-sheet-team-line" key={team.key}
                  style={{ borderLeftColor: team.colorValue || '#333' }}>
                  <strong>{team.colorName.toLocaleUpperCase('es')}</strong>
                  <span className="planned-sheet-team-name"> · {team.teamName}:</span>
                  <span> {team.players.join(', ')}</span>
                </div>)}
              </div> : null}
              {task.snapshot && canEdit && !busy && ['empty', 'v1'].includes(boardKind)
                ? <button type="button" className="planned-sheet-board-edit" onClick={() => openBoard(task.id)}>Editar pizarra de la copia</button> : null}
              {external && <ActivityImages task={task} images={taskActivityImages} persisted disabled={!canEdit || busy} onAdd={onAddActivityImages} onRemove={onRemoveActivityImage} onReplace={onReplaceActivityImage} onMove={onMoveActivityImage} />}
              {['unsupported', 'invalid'].includes(boardKind)
                ? <small>Formato de pizarra no compatible: solo lectura.</small> : null}
            </div>
          </div>
          <div className="planned-sheet-task-foot">
            {seriesSupported && (task.snapshot || hasSeries) ? <div className="planned-sheet-task-series">
              <SheetField label="N.º series" type="number" positiveOptionalInteger value={count ?? ''}
                disabled={!canEdit || busy} issue={fieldIssue('series', slot.id, task.id)}
                onChange={(value) => updateTask(slot.id, task.id, 'series_count', value)} />
              <SheetField label="Min/serie" type="number" positiveOptionalInteger value={perSeries ?? ''}
                disabled={!canEdit || busy} onChange={(value) => updateTask(slot.id, task.id, 'minutes_per_series', value)} />
            </div> : null}
            <SheetField label="Tiempo propio · min (opcional)" type="number" positiveOptionalInteger value={task.minutes}
              disabled={!canEdit || busy || hasSeries} issue={fieldIssue('minutes', slot.id, task.id)}
              onChange={(value) => updateTask(slot.id, task.id, 'minutes', value)} />
            <div className="planned-sheet-secondary-print-hidden"><span className="planned-sheet-field-label">Vídeos HTTPS</span>
              <VideoLinksEditor urls={getPlannedLibraryVideoUrls(task)} disabled={!canEdit || busy || !libraryVideoLinksSupported}
                onChange={(value) => updateTask(slot.id, task.id, 'video_urls', value)} />
              {!libraryVideoLinksSupported ? <small>Requiere instalar la ampliación de enlaces de sesión.</small> : null}
            </div>
            {!exerciseDimensionsSupported ? <div className="planned-sheet-copy-space">Espacio · {getPlannedLibrarySource(task).space_width_m ?? '—'} × {getPlannedLibrarySource(task).space_length_m ?? '—'} m</div> : null}
          </div>
        </> : <>
        {canEdit && <details className="planned-sheet-task-tools" data-statistical-classification>
          <summary>{external ? "Tipología, fase y momento" : "Clasificación estadística"}</summary>
          <FreeActivityClassification value={task.statisticalClassification} disabled={busy}
            onChange={value => updateTask(slot.id, task.id, 'statisticalClassification', value)} />
        </details>}
        <SheetField label="Nombre" value={task.title} className="planned-sheet-objective" disabled={!canEdit || busy}
          issue={fieldIssue('title', slot.id, task.id)} onChange={(value) => updateTask(slot.id, task.id, 'title', value)} />
        {objectiveLine}
        <div className="planned-sheet-task-body">
          <div className="planned-sheet-explanation">
            <b>EXPLICACIÓN</b>
            <SheetField label="DESARROLLO" value={task.description} multiline className="planned-sheet-description"
              disabled={!canEdit || busy}
              issue={fieldIssue('description', slot.id, task.id)} onChange={(value) => updateTask(slot.id, task.id, 'description', value)} />
            <SheetField label="Comentarios" value={task.comments} multiline className="planned-sheet-secondary-print-hidden" disabled={!canEdit || busy}
              issue={fieldIssue('comments', slot.id, task.id)} onChange={(value) => updateTask(slot.id, task.id, 'comments', value)} />
          </div>
          <div className="planned-sheet-representation">
            <b>REPRESENTACIÓN GRÁFICA</b>
            {external && hasBoard && <TrainingTaskBoardPreview payload={boardPayload} />}
            {external && canEdit && <button type="button" className="planned-sheet-board-edit" disabled={busy} onClick={() => openBoard(task.id)}>Editar pizarra</button>}
            <ActivityImages task={task} images={taskActivityImages}
              persisted={Boolean(external) || persistedItemIds.has(task.id)} disabled={!canEdit || busy}
              onAdd={onAddActivityImages} onRemove={onRemoveActivityImage}
              onReplace={onReplaceActivityImage} onMove={onMoveActivityImage} />
          </div>
        </div>
        <div className="planned-sheet-task-foot">
          {external && <><div className="planned-sheet-task-series"><SheetField label="N.º series" type="number" positiveOptionalInteger value={count ?? ''} disabled={!canEdit || busy} onChange={value => updateTask(slot.id, task.id, 'series_count', value)} /><SheetField label="Min/serie" type="number" positiveOptionalInteger value={perSeries ?? ''} disabled={!canEdit || busy} onChange={value => updateTask(slot.id, task.id, 'minutes_per_series', value)} /></div><SheetField label="Material de la actividad" value={getPlannedLibraryValue(task, 'material') || ''} disabled={!canEdit || busy} onChange={value => updateTask(slot.id, task.id, 'material', value)} /></>}
          <SheetField label="Tiempo propio · min (opcional)" type="number" positiveOptionalInteger value={task.minutes}
            disabled={!canEdit || busy || Boolean(external && hasSeries)} issue={fieldIssue('minutes', slot.id, task.id)}
            onChange={(value) => updateTask(slot.id, task.id, 'minutes', value)} />
          <div className="planned-sheet-secondary-print-hidden"><span className="planned-sheet-field-label">Vídeos HTTPS</span>
            <VideoLinksEditor urls={getPlannedFreeVideoUrls(task)} disabled={!canEdit || busy}
              onChange={(value) => { updateTask(slot.id, task.id, 'video_urls', value); updateTask(slot.id, task.id, 'url', value[0] || ''); }} />
          </div>
        </div>
        </>}
        {canEdit && slot.items.length > 1 ? <div className="planned-sheet-task-tools">
          {index > 0 ? <button type="button" disabled={busy} onClick={() => swapTasks(slot.id, task.id, -1)}>Pasar a Tarea A</button> : null}
          {index > 0 ? <button type="button" disabled={busy || hasFreeImages}
            title={hasFreeImages ? 'Quita primero las imágenes adjuntas' : undefined}
            onClick={() => removeTask(slot.id, task.id)}>Retirar segunda tarea</button> : null}
          {targets.length ? <label>Mover tarea a ejercicio
            <select value={slot.id} disabled={busy} onChange={(event) => moveTaskToSlot(slot.id, task.id, event.target.value)}>
              <option value={slot.id}>Ejercicio {number}</option>
              {targets.map((target) => <option value={target.id} key={target.id}>Ejercicio {target.number}</option>)}
            </select>
          </label> : null}
        </div> : null}
      </div>;
      })}
      {!slot.items.length ? <p className="planned-sheet-empty-task planned-sheet-reserved-hint">Tarea A pendiente · añade una tarea para poder guardar.</p> : null}
    </div>
    <div className="planned-sheet-exercise-foot">
      <SheetField label="Tº total · min" type="number" value={slot.duration} disabled={!canEdit || busy}
        issue={fieldIssue('duration', slot.id)} onChange={(value) => updateSlot(slot.id, (current) => ({ ...current, duration: value }))} />
      {exerciseDimensionsSupported ? <div className="planned-sheet-exercise-measures">
        {canEdit ? <>
          <label>Largo (m)<input type="number" min="0.01" max="500" step="0.01"
            value={exerciseDimensions?.length_m ?? ''} disabled={busy}
            onChange={(event) => onExerciseDimensionChange(slot.id, 'length_m', event.target.value)} /></label>
          <label>Ancho (m)<input type="number" min="0.01" max="500" step="0.01"
            value={exerciseDimensions?.width_m ?? ''} disabled={busy}
            onChange={(event) => onExerciseDimensionChange(slot.id, 'width_m', event.target.value)} /></label>
        </> : null}
        {exerciseDimensions?.length_m && exerciseDimensions?.width_m ? <span className="planned-sheet-exercise-measures-text">
          {exerciseDimensions.length_m} × {exerciseDimensions.width_m} m</span> : null}
        {exerciseDimensionIssue ? <small role="alert">{exerciseDimensionIssue}</small> : null}
      </div> : <PendingArea label="Espacio de trabajo" className="planned-sheet-space-pending" />}
    </div>
    {fieldIssue('items', slot.id) ? <p className="planned-sheet-inline-error">{fieldIssue('items', slot.id)}</p> : null}
    {canEdit ? <div className="planned-sheet-tools" aria-label={`Edición del ejercicio ${number}`}>
      <button type="button" disabled={busy || phaseIndex === 0} onClick={() => moveSlot(slot.id, -1)}>↑ Subir ejercicio</button>
      <button type="button" disabled={busy || phaseIndex === phaseCount - 1} onClick={() => moveSlot(slot.id, 1)}>↓ Bajar ejercicio</button>
      <label>Cambiar de fase <select value={slot.phase} disabled={busy} onChange={(event) => changePhase(slot.id, event.target.value)}>
        {PLANNED_PHASES.map((entry) => <option value={entry.key} key={entry.key}>{entry.label}</option>)}
      </select></label>
      {slot.items.length < 2 ? <button type="button" disabled={busy} onClick={() => addTask(slot.id)}>
        {slot.items.length ? '+ Añadir segunda tarea' : '+ Añadir Tarea A'}</button> : null}
      <button type="button" disabled={busy || slot.items.some((item) => item.kind === 'free' && (activityImages[item.id] || []).length)}
        title={slot.items.some((item) => item.kind === 'free' && (activityImages[item.id] || []).length) ? 'Quita primero las imágenes adjuntas' : undefined}
        onClick={() => removeSlot(slot.id, number)}>Retirar ejercicio</button>
    </div> : null}
  </section>;
}

export default function PlannedSessionDocument({ editor, selected, canEdit, busy, fieldIssue,
  objectiveCatalog, canEditObjectives,
  pitchAppearance = 'green', onPitchAppearanceChange,
  updateEditor, updateSlot, updateTask, moveSlot, moveItem, moveItemToSlot,
  addExercise, addTask, removeTask, removeSlot, changePhase, libraryTasks = [], libraryLoading,
  libraryError, selectLibraryTask, switchToFreeTask, roster, guests = [], frozen,
  selectedMembershipIds, availability, onSelectPlayer, onAvailability, onGuestsChange, canEditGuests = false,
  distribution, printedPlayerDistribution, printedSpaceDistribution, fieldDimensions, printedFieldDimensions,
  boardV11Enabled, onFieldDimensionsChange, onZoneMetresChange, onFixBoardDefault,
  playerDefaultBlockReason, fieldDefaultBlockReason,
  exerciseDimensionsSupported, exerciseDimensions, printedExerciseDimensions, seriesSupported = false,
  contentSupported = false, libraryVideoLinksSupported = false,
  onExerciseDimensionChange, exerciseDimensionIssue,
  boardsError, positionById, onFormationChange, onZoneChange, onPlayerMove,
  leagueLogoUrl, sessionValue, printedSessionValue, valueSupported, onValueChange,
  mcNumber = '', printedMcNumber = '', mcEnabled = false, mcOptions = [], onMcChange,
  materialAutofillEnabled = false, materialAvailable = false,
  onMaterialChange, onEnableMaterialAutofill, manualMaterial = [], onPinMaterialManually,
  locationOptions = [], opponentOptions = [], suggestionsError = '',
  activityImages = {}, persistedItemIds = new Set(), onAddActivityImages = () => {},
  libraryTaskImages = {},
  onRemoveActivityImage = () => {}, onReplaceActivityImage = () => {}, onMoveActivityImage = () => {}, external = null, onSaveAsTask = () => {} }) {
  const [zoom, setZoom] = useState(100);
  const [fitZoom, setFitZoom] = useState(100);
  const viewportRef = useRef(null);
  const printRef = useRef(null);
  const [printOverflow, setPrintOverflow] = useState(false);
  const [printReport, setPrintReport] = useState(null);
  const [boardTaskId, setBoardTaskId] = useState(null);
  const [objectiveTaskId, setObjectiveTaskId] = useState(null);
  const objectiveDialog = useRef(null);
  const objectiveLocation = editor.slots.flatMap(slot => slot.items.map(item => ({ slotId: slot.id, item })))
    .find(({ item }) => item.id === objectiveTaskId);
  const activeObjectives = objectiveLocation?.item;
  const activeEntries = activeObjectives?.objectiveEntries ??
    (activeObjectives?.snapshot ? [] : libraryTasks.find(task => task.id === activeObjectives?.sourceTaskId)?.objectiveEntries) ?? [];
  useEffect(() => {
    if (objectiveLocation && objectiveDialog.current && !objectiveDialog.current.open) objectiveDialog.current.showModal();
  }, [objectiveTaskId, Boolean(objectiveLocation)]);
  useEffect(() => { setObjectiveTaskId(null); setPrintReport(null); }, [editor.id]);
  useEffect(() => { setBoardTaskId(null); }, [editor.id, editor.revision]);
  useEffect(() => {
    if (zoom !== 'fit' || !viewportRef.current) return undefined;
    const viewport = viewportRef.current;
    const updateFitZoom = () => setFitZoom(Math.min(100,
      Math.max(25, Math.floor((viewport.clientWidth - 16) / A4_LANDSCAPE_WIDTH_PX * 100))));
    updateFitZoom();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateFitZoom);
      observer.observe(viewport);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateFitZoom);
    return () => window.removeEventListener('resize', updateFitZoom);
  }, [zoom]);
  const sheets = planPlannedSessionSheets(editor.slots);
  const printEditor = { ...editor, slots: editor.slots.map(slot => ({
    ...slot, items: slot.items.map(item => ({
      ...item, printObjectiveNames: external ? externalItemObjectives(item).map(name => name.trim()).filter(Boolean) : trainingObjectiveNames(
        item.objectiveEntries ?? (item.snapshot ? [] : libraryTasks.find(task => task.id === item.sourceTaskId)?.objectiveEntries),
        item.objectiveSelection, objectiveCatalog?.options),
    })),
  })) };
  const printSheets = planPlannedSessionPrintSheets(printEditor.slots);
  useEffect(() => {
    const root = printRef.current;
    if (!root) return undefined;
    let frame = 0;
    let active = true;
    const measure = () => {
      setPrintOverflow(fitPlannedSessionPrint(root).length > 0);
    };
    const schedule = () => {
      if (!active) return;
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(measure);
    };
    schedule();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    root.querySelectorAll('.planned-print-sheet').forEach(sheet => observer?.observe(sheet));
    root.addEventListener('load', schedule, true);
    root.addEventListener('error', schedule, true);
    document.fonts?.ready.then(schedule);
    return () => {
      active = false;
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
      root.removeEventListener('load', schedule, true);
      root.removeEventListener('error', schedule, true);
    };
  }, [editor, selected, roster, guests, availability, selectedMembershipIds,
    printedPlayerDistribution, printedSpaceDistribution, distribution, printedFieldDimensions, printedExerciseDimensions,
    printedMcNumber, printedSessionValue, frozen, leagueLogoUrl, positionById, pitchAppearance, objectiveCatalog?.options,
    libraryTasks, activityImages, libraryTaskImages]);
  const measurePrint = () => {
    const report = plannedSessionPrintReport(printRef.current);
    const artwork = editor.slots.flatMap(slot => slot.items.map(item => {
      const { payload, images, unavailableImages, elementCount, boardKind } =
        plannedSessionArtwork(item, activityImages[item.id], libraryTaskImages);
      const source = item.snapshot?.source;
      const originalBoard = source && readTrainingTaskEditorPayload(source.editor_payload);
      return {
        itemId: item.id, name: item.kind === 'library_task' ? getPlannedLibraryValue(item, 'name') : item.title,
        boardSource: Object.hasOwn(item.working || {}, 'editor_payload') ? 'copia editada'
          : item.snapshot ? 'origen del snapshot' : item.kind === 'library_task' ? 'vista previa' : 'actividad libre',
        boardKind, schemaVersion: payload.schemaVersion ?? null, elementCount,
        snapshotBoardKind: originalBoard?.kind ?? null,
        snapshotElementCount: originalBoard?.scene?.board.elements.length ?? null,
        snapshotPreviewPathPresent: Boolean(source?.preview_path),
        snapshotAttachmentPathPresent: Boolean(source?.attachment_path),
        references: Array.isArray(item.snapshot?.media) ? item.snapshot.media.filter(row => row?.kind === 'image').length : null,
        images: images.length, unavailableImages,
      };
    }));
    setPrintReport({ sessionId: editor.id, revision: editor.revision, date: editor.session_date, artwork, ...report });
    setPrintOverflow(fitPlannedSessionPrint(printRef.current).length > 0);
  };
  const downloadPrintReport = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(printReport, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `diagnostico-sesion-${editor.session_date || 'borrador'}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const printDocument = () => {
    if (boardsError) return;
    try {
      assertHistoricalImagesReady(editor.slots, activityImages);
      assertPlannedSessionPrintFits(printRef.current);
      setPrintOverflow(false);
      printPlannedSessionDocument();
    } catch (cause) {
      setPrintOverflow(fitPlannedSessionPrint(printRef.current).length > 0);
      window.alert(cause.message || 'La sesión no cabe completa en dos hojas A4 horizontales.');
    }
  };
  const ordered = PLANNED_PHASES.flatMap((phase) => editor.slots.filter((slot) => slot.phase === phase.key));
  const numberOf = (id) => ordered.findIndex((slot) => slot.id === id) + 1;
  const visibleRoster = frozen ? roster : roster.filter((row) => selectedMembershipIds.includes(row.id));
  const playerCounts = sessionPlayerCounts(visibleRoster, frozen ? availability : {}, guests);
  const exerciseMaterials = materialAutofillEnabled ? sessionExerciseMaterials(editor.slots) : [];
  const field = (label, value, onChange, issue, options = {}) =>
    <SheetField label={label} value={value} onChange={onChange} issue={issue}
      disabled={!canEdit || busy} {...options} />;
  const renderExercise = (slot, phase) => {
    const siblings = ordered.filter((entry) => entry.phase === phase);
    return <ExerciseBlock key={slot?.id || `empty-${phase}`} slot={slot} phase={phase}
      number={slot ? numberOf(slot.id) : 0} canEdit={canEdit} busy={busy}
      issue={slot && ['duration', 'items', 'title', 'name', 'description', 'comments', 'url', 'minutes', 'library', 'series', 'exercise_rules', 'tactical_content_offensive', 'tactical_content_defensive']
        .some((key) => fieldIssue(key, slot.id) || slot.items.some((item) => fieldIssue(key, slot.id, item.id)))}
      updateSlot={updateSlot} updateTask={updateTask} moveSlot={moveSlot}
      phaseIndex={slot ? siblings.findIndex((entry) => entry.id === slot.id) : 0} phaseCount={siblings.length}
      changePhase={changePhase} removeSlot={removeSlot} addTask={addTask} removeTask={removeTask}
      swapTasks={moveItem} moveTaskToSlot={moveItemToSlot}
      targets={slot ? ordered.filter((entry) => entry.id !== slot.id && entry.items.length < 2)
        .map((entry) => ({ id: entry.id, number: numberOf(entry.id) })) : []}
      fieldIssue={fieldIssue} libraryTasks={libraryTasks} libraryLoading={libraryLoading}
      libraryError={libraryError} selectLibraryTask={selectLibraryTask}
      objectiveCatalog={objectiveCatalog} canEditObjectives={canEditObjectives} openObjectives={setObjectiveTaskId}
      switchToFreeTask={switchToFreeTask} openBoard={setBoardTaskId}
      exerciseDimensionsSupported={exerciseDimensionsSupported}
      seriesSupported={seriesSupported}
      contentSupported={contentSupported}
      libraryVideoLinksSupported={libraryVideoLinksSupported}
      exerciseDimensions={slot ? exerciseDimensions[slot.id] : null}
      onExerciseDimensionChange={onExerciseDimensionChange}
      exerciseDimensionIssue={slot ? exerciseDimensionIssue(slot.id) : ''}
      activityImages={activityImages} persistedItemIds={persistedItemIds}
      libraryTaskImages={libraryTaskImages}
      onAddActivityImages={onAddActivityImages} onRemoveActivityImage={onRemoveActivityImage}
      onReplaceActivityImage={onReplaceActivityImage} onMoveActivityImage={onMoveActivityImage} external={external} onSaveAsTask={onSaveAsTask} />;
  };

  const boardLocation = editor.slots.flatMap((slot) => slot.items.map((item) => ({ slotId: slot.id, item })))
    .find(({ item }) => item.id === boardTaskId);
  const printableDistribution = selectPrintableDistribution(
    distribution, printedSpaceDistribution, printedPlayerDistribution,
  );

  return <div className="planned-document" data-planned-session-document>
    <div className="planned-document-toolbar" aria-label="Vista de hojas">
      <span>Plantilla de sesión · A4 horizontal · {printSheets.length} hojas para imprimir</span>
      <SessionPitchAppearance value={pitchAppearance} onChange={onPitchAppearanceChange} />
      <button type="button" onClick={printDocument} disabled={Boolean(boardsError) || Boolean(external && busy)}
        title={boardsError ? 'Recarga las pizarras antes de imprimir' : undefined}>
        Imprimir sesión · A4 horizontal</button>
      <label>Vista <select value={zoom} onChange={(event) => setZoom(event.target.value === 'fit' ? 'fit' : Number(event.target.value))}>
        <option value="fit">Ajustar a pantalla</option>
        <option value={75}>75 %</option><option value={100}>100 %</option><option value={125}>125 %</option>
      </select></label>
      <span>Desliza horizontalmente en móvil para recorrer la hoja.</span>
    </div>
    {printOverflow && <p className="planned-document-print-warning" role="alert">No se puede imprimir todavía: esta sesión no cabe completa y legible en un máximo de dos hojas A4 horizontales.</p>}
    <details className="planned-document-note" onToggle={event => { if (event.currentTarget.open) measurePrint(); }}>
      <summary>Diagnóstico de impresión</summary>
      <button type="button" onClick={measurePrint}>Volver a medir</button>
      {printReport && <>
        <button type="button" className="ml-3" onClick={downloadPrintReport}>Descargar informe JSON</button>
        <p>Imágenes pendientes: {printReport.pendingImages}</p>
        {['normal', 'compacta'].map((label, index) => <div key={label}>
          <strong>Maquetación {label}</strong>
          <ul>{printReport[index ? 'compact' : 'normal'].measurements.map(page => <li key={page.page}>
            Hoja {page.page} · Útil: {page.availablePx.toFixed(1)} px · Ocupada: {page.occupiedPx.toFixed(1)} px ·
            Exceso de cajas: {page.excessPx.toFixed(1)} px ({page.excessMm.toFixed(2)} mm)
            {page.blockers.length === 0 && <div>Sin bloques rechazados por el validador.</div>}
            {page.blockers.map((block, i) => <div key={i}>
              {block.block} · Exceso vertical interno {(block.internalOverflowPx?.y || 0).toFixed(1)} px ·
              Fuera del margen inferior {(block.outsidePagePx?.y || 0).toFixed(1)} px ·
              Exceso horizontal {Math.max(block.internalOverflowPx?.x || 0, block.outsidePagePx?.x || 0).toFixed(1)} px
            </div>)}
          </li>)}</ul>
        </div>)}
      </>}
    </details>
    <div className="planned-document-viewport" ref={viewportRef}>
      <div className="planned-document-pages" style={{ zoom: `${zoom === 'fit' ? fitZoom : zoom}%` }}>
        {sheets.map((sheet, index) => <article className="planned-session-sheet" key={`${sheet.kind}-${index}`}
          data-planned-sheet={sheet.kind}>
          <SheetIdentity selected={selected} page={index + 1} leagueLogoUrl={leagueLogoUrl}
            cancelled={Boolean(editor.cancelled_at)} />
          {sheet.kind === 'cover' ? <>
            {external ? <div className="planned-sheet-cover-meta">
              {field('Título', external.title, value => external.onChange('title', value), null, { maxLength: 300 })}
              {field('Equipo observado', external.observed_team, value => external.onChange('observed_team', value), null)}
              {field('Categoría', external.category, value => external.onChange('category', value), null)}
              {field('Entrenador', external.coach, value => external.onChange('coach', value), null)}
              {field('Día', editor.session_date, value => updateEditor(current => ({ ...current, session_date: value })), null, { type: 'date' })}
              {field('Hora', editor.header.starts_at, value => updateEditor(current => ({ ...current, header: { ...current.header, starts_at: value } })), null, { type: 'time' })}
              {field('Lugar', editor.header.location, value => updateEditor(current => ({ ...current, header: { ...current.header, location: value } })), null)}
              {field('Jugadores', external.player_count, value => external.onChange('player_count', value), null, { type: 'number' })}
              {field('Porteros', external.goalkeeper_count, value => external.onChange('goalkeeper_count', value), null, { type: 'number' })}
            </div> : <div className="planned-sheet-cover-meta">
              {field('Día', editor.session_date, (value) => updateEditor((current) => ({ ...current, session_date: value })), fieldIssue('session_date'), { type: 'date' })}
              {field('Hora', editor.header.starts_at, (value) => updateEditor((current) => ({ ...current, header: { ...current.header, starts_at: value } })), fieldIssue('starts_at'), { type: 'time' })}
              {field('Lugar', editor.header.location, (value) => updateEditor((current) => ({ ...current, header: { ...current.header, location: value } })), fieldIssue('location'),
                { suggestions: locationOptions, suggestionListId: 'planned-session-locations' })}
              <div className="planned-sheet-roster-metric"><b>Participantes</b><span>{frozen || guests.length ? playerCounts.participants : '—'}</span></div>
              {field('Periodo', editor.header.period_label, (value) => updateEditor((current) => ({ ...current, header: { ...current.header, period_label: value } })), fieldIssue('period_label'))}
              <div className="planned-sheet-field planned-sheet-microcycle-pair">
                <label className="planned-sheet-microcycle"><span>Microciclo</span>
                  <input type="number" min="1" max="9999" step="1" list="planned-session-mc-options"
                    value={mcNumber} placeholder="Sin asignar"
                    disabled={!canEdit || busy || !mcEnabled}
                    onChange={(event) => onMcChange?.(event.target.value)} />
                  <datalist id="planned-session-mc-options">{mcOptions.map((number) =>
                    <option key={number} value={number} />)}</datalist>
                  <span className="planned-sheet-microcycle-print" aria-hidden="true">{printedMcNumber ? `MC ${printedMcNumber}` : 'Sin asignar'}</span>
                </label>
                <label className="planned-sheet-microcycle">
                <span>Día respecto al partido</span>
                <select value={editor.header.morphology_pattern || ''}
                  disabled={!canEdit || busy} aria-invalid={Boolean(fieldIssue('morphology_pattern'))}
                  onChange={(event) => updateEditor((current) => ({ ...current,
                    header: { ...current.header, morphology_pattern: event.target.value } }))}>
                  {editor.header.morphology_pattern && !isPlannedMicrocycle(editor.header.morphology_pattern)
                    ? <option value={editor.header.morphology_pattern}>
                      {plannedMicrocycleDisplay(editor.header.morphology_pattern)}</option> : null}
                  {PLANNED_MICROCYCLE_OPTIONS.map(([value, label]) =>
                    <option key={value} value={value}>{label}</option>)}
                </select>
                <span className="planned-sheet-microcycle-print" aria-hidden="true">
                  {plannedMicrocycleDisplay(editor.header.morphology_pattern)}
                </span>
                {fieldIssue('morphology_pattern') ? <small role="alert">{fieldIssue('morphology_pattern')}</small> : null}
                </label>
              </div>
              {field('Rival', editor.header.next_opponent_label, (value) => updateEditor((current) => ({ ...current, header: { ...current.header, next_opponent_label: value } })), fieldIssue('next_opponent_label'),
                { suggestions: opponentOptions.map((row) => row.name), suggestionListId: 'planned-session-opponents',
                  hint: !opponentOptions.length && !suggestionsError ? 'Sin rivales visibles; puedes escribir un nombre.' : '' })}
              <div className="planned-sheet-roster-metric"><b>Lesionados</b><span>{frozen ? playerCounts.injured : '—'}</span></div>
            </div>}
            <div className="planned-sheet-cover-objectives">
              <div className="planned-sheet-side-metrics">
                {!external && <span>Nº sesión <b>{editor.session_number ?? 'Pendiente'}</b></span>}
                <span>Tº sesión <b>{getPlannedDuration(editor.slots)} min</b></span>
              </div>
              <div className="planned-sheet-cover-notes">
                {field('Observaciones', editor.header.notes, (value) => updateEditor((current) => ({ ...current, header: { ...current.header, notes: value } })), fieldIssue('notes'), { multiline: true })}
                {field('Objetivos', editor.header.objectives, (value) => updateEditor((current) => ({ ...current, header: { ...current.header, objectives: value } })), fieldIssue('objectives'), { multiline: true })}
                <div className="planned-sheet-material-field">
                  {field('Material', editor.header.material, (value) => onMaterialChange?.(value), fieldIssue('material'), { multiline: true })}
                  {canEdit && materialAvailable && !materialAutofillEnabled ?
                    <button type="button" disabled={busy} onClick={onEnableMaterialAutofill}
                      title="Conserva el Material actual y activa la sincronización solo para esta sesión">
                      Activar sincronización</button> : null}
                  {materialAutofillEnabled ? <small>Material de tareas y aportes manuales. Quita un elemento aquí para excluirlo de esta sesión.</small> : null}
                  {canEdit && exerciseMaterials.length ? <details className="planned-sheet-material-provenance">
                    <summary>Material procedente de ejercicios</summary>
                    {exerciseMaterials.map((entry) => {
                      const pinned = manualMaterial.some((value) => sessionMaterialKey(value) === sessionMaterialKey(entry));
                      return <div key={sessionMaterialKey(entry)}><span>{entry}</span>
                        <button type="button" disabled={busy || pinned} onClick={() => onPinMaterialManually?.(entry)}>
                          {pinned ? 'Conservado manualmente' : 'Conservar aunque se retire el ejercicio'}</button></div>;
                    })}
                  </details> : null}
                  {!external && !materialAvailable && canEdit ? <small>Autocompletado pendiente de instalar; el Material actual se conserva.</small> : null}
                  {canEdit && editor.slots.some((slot) => slot.items.some((item) => item.kind === 'free')) ?
                    <small>Material de actividades libres: añádelo aquí.</small> : null}
                </div>
                {field('Observaciones post', editor.header.staff_observations,
                  (value) => updateEditor((current) => ({ ...current, header: { ...current.header, staff_observations: value } })),
                  fieldIssue('staff_observations'), { multiline: true })}
              </div>
              <div className="planned-sheet-side-metrics planned-sheet-value-metric">{!external && <>
                <label>VALOR (0–10)
                  <input type="text" inputMode="decimal" autoComplete="off"
                    value={sessionValue ?? ''} disabled={!canEdit || busy || !valueSupported || !editor.id}
                    onChange={(event) => onValueChange(event.target.value)} />
                </label>
                {!editor.id ? <small>Guarda primero el borrador.</small>
                  : !valueSupported ? <small>Disponible tras instalar VALOR.</small> : null}</>}
              </div>
            </div>
            {external ? <div className="planned-sheet-cover-notes planned-sheet-external-roster">
              {field('Jugadores observados (uno por línea)', external.document.rosterText ?? roster.map(row => row.player_name_snapshot).join('\n'), external.onRosterChange, null, { multiline: true })}
              {field('Grupos y organización', external.document.groups, external.onGroupsChange, null, { multiline: true })}
            </div> : <PlannedSessionRoster roster={roster} frozen={frozen} selectedIds={selectedMembershipIds}
              availability={availability} positionById={positionById}
              onSelect={onSelectPlayer} onAvailability={onAvailability}
              guests={guests} onGuestsChange={onGuestsChange}
              canEdit={canEdit && !busy} canEditGuests={canEditGuests && !busy} />}
            <div className="planned-sheet-cover-lower">
              <SessionPlayerDistribution distribution={distribution} roster={frozen ? roster : []}
                availability={availability} positionById={positionById}
                external={Boolean(external)} canEdit={canEdit && !busy && !boardsError}
                onFormationChange={onFormationChange} onPlayerMove={onPlayerMove}
                onFixDefault={boardV11Enabled && !external ? () => onFixBoardDefault('players') : null}
                defaultButtonReason={playerDefaultBlockReason} />
              <SessionSpaceDistribution external={Boolean(external)} zones={distribution.space_zones} slots={editor.slots}
                exerciseDimensions={exerciseDimensionsSupported ? exerciseDimensions : null}
                canEdit={canEdit && !busy && !boardsError}
                onZoneChange={onZoneChange} fieldDimensions={boardV11Enabled ? fieldDimensions : null}
                onFieldDimensionsChange={onFieldDimensionsChange} onZoneMetresChange={onZoneMetresChange}
                onFixDefault={boardV11Enabled && !external ? () => onFixBoardDefault('field') : null}
                defaultButtonReason={fieldDefaultBlockReason} />
              <div className="planned-sheet-cover-activation">
                {sheet.coverOverflow
                  ? <div className="planned-sheet-activation-reference">ACTIVACIÓN · ejercicio en la hoja siguiente</div>
                  : renderExercise(sheet.activation[0], 'activation')}
                {canEdit ? <button type="button" className="planned-sheet-add" disabled={busy}
                  onClick={() => addExercise('activation')}>+ Añadir ejercicio de activación</button> : null}
              </div>
            </div>
          </> : <>
            <div className="planned-sheet-section-title">
              {sheet.kind === 'main' ? 'PARTE PRINCIPAL' : sheet.kind === 'cooldown' ? 'VUELTA A LA CALMA' : 'ACTIVACIÓN · CONTINUACIÓN'}
            </div>
            <div className="planned-sheet-quadrants">
              {(sheet.slots || []).map((slot) => <div key={slot.id} className={slot.items.length > 1 || needsPlannedWideSheet(slot) || sheet.coverOverflow ? 'planned-sheet-quadrant-wide' : ''}>
                {renderExercise(slot, slot.phase)}
              </div>)}
              {(sheet.cooldown || []).map((slot) => <div key={slot.id} className={slot.items.length > 1 || needsPlannedWideSheet(slot) ? 'planned-sheet-quadrant-wide' : ''}>
                {renderExercise(slot, 'cooldown')}
              </div>)}
              {sheet.kind === 'main' && !sheet.cooldown?.length && sheet.slots.length < 4 ?
                <div className="planned-sheet-cooldown-placeholder"><span className="planned-sheet-reserved-hint">VUELTA A LA CALMA · sin ejercicio planificado</span></div> : null}
            </div>
            {!external && <PendingArea label="Datos POST y valoración final" className="planned-sheet-post-pending" />}
            {canEdit ? <div className="planned-sheet-page-tools">
              <button type="button" disabled={busy} onClick={() => addExercise(sheet.kind === 'activation' ? 'activation' : sheet.kind === 'cooldown' ? 'cooldown' : 'main')}>
                + Añadir ejercicio {sheet.kind === 'main' ? 'principal' : sheet.kind === 'cooldown' ? 'de vuelta a la calma' : 'de activación'}
              </button>
              {external && sheet.kind === 'activation' && index === sheets.length - 1 && <button type="button" disabled={busy} onClick={() => addExercise('main')}>+ Añadir ejercicio principal</button>}
              {sheet.kind === 'main' || (external && sheet.kind === 'activation' && index === sheets.length - 1) ? <button type="button" disabled={busy} onClick={() => addExercise('cooldown')}>+ Añadir vuelta a la calma</button> : null}
            </div> : null}
          </>}
        </article>)}
      </div>
    </div>
    {!external && <p className="planned-document-note">Vista editorial de 03B. La exportación PDF definitiva y las zonas marcadas como pendientes no están activadas.</p>}
    <PlannedSessionPrint external={external} editor={printEditor} selected={selected} pages={printSheets} printRef={printRef} pitchAppearance={pitchAppearance}
      activityImages={activityImages}
      libraryTaskImages={libraryTaskImages}
      mcNumber={printedMcNumber}
      leagueLogoUrl={leagueLogoUrl} sessionValue={printedSessionValue}
      roster={frozen ? roster : []} guests={guests} availability={availability}
      distribution={printableDistribution}
      fieldDimensions={boardV11Enabled ? printedFieldDimensions : null}
      exerciseDimensions={exerciseDimensionsSupported ? printedExerciseDimensions : {}}
      playerDistribution={printableDistribution}
      positionById={positionById} />
    {objectiveLocation && objectiveCatalog?.teamId && <dialog ref={objectiveDialog} onClose={() => setObjectiveTaskId(null)}
      aria-label="Editar objetivos" className="planned-sheet-secondary-print-hidden m-auto w-[min(90vw,42rem)] rounded-2xl bg-slate-950 p-5 text-white backdrop:bg-black/60">
      <button type="button" className="mb-3 rounded border border-white/20 px-3 py-1"
        onClick={() => objectiveDialog.current?.close()}>Cerrar objetivos</button>
      <TrainingObjectiveSelector {...objectiveCatalog} entries={activeEntries}
        selection={activeObjectives.objectiveSelection ?? objectiveSelection(activeEntries)}
        disabled={!canEditObjectives || !objectiveCatalog.canWrite || busy}
        onChange={value => updateTask(objectiveLocation.slotId, activeObjectives.id, 'objectiveSelection', value)} />
    </dialog>}
    {boardLocation && (external || boardLocation.item.kind === 'library_task') ? <div className="planned-board-dialog-backdrop">
      <div className="planned-board-dialog" role="dialog" aria-modal="true" aria-label="Editar pizarra de la copia">
        <div className="planned-board-dialog-head"><strong>Pizarra de la copia de Sesiones</strong>
          <button type="button" onClick={() => setBoardTaskId(null)}>Cerrar pizarra</button></div>
        <TrainingTaskBoardEditor key={boardLocation.item.id} players={external ? roster.map(row => ({ id: row.player_id, name: row.player_name_snapshot })) : []}
          payload={plannedSessionArtwork(boardLocation.item).payload}
          readOnly={!canEdit || busy || (!external && !boardLocation.item.snapshot)}
          onPayloadChange={(payload) => updateTask(boardLocation.slotId, boardLocation.item.id, 'editor_payload', payload)} />
      </div>
    </div> : null}
  </div>;
}
