import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import TrainingTaskDiagramCanvas from './TrainingTaskDiagramCanvas';
import TrainingTaskBoardToolbar from './TrainingTaskBoardToolbar';
import TrainingTaskTeamsPanel, { TrainingTaskRosterToolbar } from './TrainingTaskTeamsPanel';
import {
  cloneDiagramElements,
  createDiagramHistory,
  duplicateDiagramElement,
  moveDiagramHistory,
  pushDiagramHistory,
} from '../../utils/diagramEditorState';
import {
  deleteSetPieceElement,
  applySetPieceArrowStyle,
  getSetPieceArrowStyle,
  getSetPieceDeleteAction,
  getSetPieceHistoryAction,
} from '../../utils/setPieceEditorInteractions';
import {
  createTrainingTaskEditorSceneV1,
  getTrainingTaskEditorPayloadSize,
  readTrainingTaskEditorPayload,
  serializeTrainingTaskEditorScene,
} from '../../utils/trainingTaskEditorPayload';
import {
  adaptLegacyTrainingBoardElement,
  drawTrainingTaskBoardElement,
  getTrainingConditionalMaterial,
  getTrainingBoardColor,
  placeTrainingTaskBoardElement,
  resizeTrainingBoardMaterial,
  resizeTrainingTaskPresetSpace,
  rotateTrainingBoardElement,
  moveTrainingBoardElement,
  getTrainingTaskPresetSpaceDivisions,
  getTrainingTaskPresetSpaceSubzones,
  calculateTrainingTaskInteractionSummary,
  getTrainingTaskExternalBoxPlacement,
  getTrainingTaskMetricLabelPlacements,
  formatTrainingTaskMetricInputValue,
  formatTrainingTaskMetricValue,
  getTrainingTaskMetricLocale,
  getTrainingTaskSpacePreset,
  setTrainingTaskPresetSpaceDivision,
  PARTICIPANT_ROLES,
  TRAINING_BOARD_PALETTE,
  TRAINING_BOARD_TEAM_OPTIONS,
} from '../../utils/trainingTaskBoardElements';
import {
  assignTrainingTaskPlayer, createTrainingTaskRosterParticipant, getTrainingTaskAssignment,
  getTrainingTaskPlayerRefKey, isTrainingTaskPlayerPlaced, normalizeTrainingTaskAssignments,
  removeTrainingTaskAssignment, removeTrainingTaskPlayerFromBoard, resolveTrainingTaskPlayerRef,
  setTrainingTaskTeamColor, syncTrainingTaskPlacedPlayers,
} from '../../utils/trainingTaskRoster';
import {
  accreditTrainingTaskZone,
  applyTrainingTaskZoneMetres,
  getTrainingTaskSpatialCaption,
  getTrainingTaskSpatialPosition,
  getTrainingTaskZoneMetres,
  readTrainingTaskSpace,
  synchronizeTrainingTaskSpatialMetadata,
  activateTrainingTaskMetricCalibration,
  applyTrainingTaskMetricZoneDimensions,
  createTrainingTaskMeasurement,
  createTrainingTaskMetricCalibration,
  getTrainingTaskBoardBounds,
  getTrainingTaskMeasurementDistance,
  getTrainingTaskMetricZoneDimensions,
  readTrainingTaskMetricCalibration,
  setTrainingTaskMeasurementDistance,
  updateTrainingTaskMetricPitch,
} from '../../utils/trainingTaskSpatial';
import {
  calculateTrainingTaskConditionalProfile,
  getTrainingTaskConditionalCoachView,
  getTrainingTaskConditionalProfilePanelLayout,
  getTrainingTaskConditionalProfilePanelPlacement,
  TRAINING_TASK_CONDITIONAL_GOALS,
  TRAINING_TASK_CONDITIONAL_SOURCES,
} from '../../utils/trainingTaskConditionalProfile';
import {
  getTrainingTaskExternalLoadAssessment,
  TRAINING_TASK_EXTERNAL_LOAD_MODEL,
} from '../../utils/trainingTaskExternalLoad';
import {
  getTrainingTaskSpaceResizeSnapshotKey,
  prepareTrainingTaskSpaceDimensionApplication,
} from '../../utils/trainingTaskSpaceDimensionApplication';

const buttonClass = 'min-h-10 rounded-xl bg-white/[0.07] px-3 text-[11px] font-black text-slate-200 outline-none hover:bg-white/[0.12] focus-visible:ring-2 focus-visible:ring-caudal-electric disabled:opacity-35';
const inputClass = 'min-h-10 rounded-xl border border-white/10 bg-white px-3 text-xs font-bold text-slate-950 outline-none focus:ring-2 focus:ring-caudal-electric';
const TRACE_TYPES = new Set(['arrow', 'curved_arrow', 'dashed_arrow', 'double_arrow', 'line', 'dashed_line']);
const ROTATABLE_TYPES = new Set(['pole', 'mannequin', 'goal', 'mini_goal', 'conditional_material', 'preset_space']);
const COLOR_TYPES = new Set(['participant', 'player', 'opponent', 'cone', 'pole', 'mannequin', 'hoop', 'goal', 'mini_goal', 'conditional_material', 'preset_space', 'arrow', 'curved_arrow', 'dashed_arrow', 'double_arrow', 'line', 'dashed_line', 'zone', 'text']);

function ConditionalProfileReservedPanel({
  profile,
  mode,
  onModeChange,
  goalKey,
  onGoalChange,
  coachView,
  advancedLayout,
  externalLoadAssessment,
  externalLoadSimulationKey,
  dimensionResizePreview,
  dimensionResizePreviewStale,
  dimensionResizeFeedback,
  onPreviewDimensions,
  onApplyDimensions,
  onCancelDimensionPreview,
}) {
  if (!profile) return null;
  const modes = [
    { key: 'coach', label: 'Entrenador' },
    { key: 'advanced', label: 'Avanzado' },
  ];
  return <section className="mb-3 rounded-xl border border-amber-300/25 bg-amber-300/[0.06] p-3"
    aria-label="Perfil condicional del espacio seleccionado">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="text-[11px] font-black uppercase tracking-wide text-amber-100">Perfil condicional</h4>
      <div role="group" aria-label="Modo del perfil condicional" className="flex rounded-lg bg-black/25 p-0.5">
        {modes.map((option) => <button key={option.key} type="button" aria-pressed={mode === option.key}
          onClick={() => onModeChange(option.key)}
          className={`rounded-md px-2.5 py-1.5 text-[11px] font-bold ${mode === option.key ? 'bg-amber-200 text-slate-950' : 'text-slate-300'}`}>
          {option.label}
        </button>)}
      </div>
    </div>
    {mode === 'coach' ? <>
      <div className="mt-2">
        <p className="text-[10px] font-black uppercase tracking-wide text-amber-200">Configuración actual</p>
        <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
          <dt className="text-slate-400">Dimensiones</dt><dd className="text-right font-bold text-white">{coachView.dimensions}</dd>
          <dt className="text-slate-400">Jugadores</dt><dd className="text-right font-bold text-white">{coachView.playerCount}</dd>
          <dt className="text-slate-400">Espacio por jugador</dt><dd className="text-right font-bold text-white">{coachView.spacePerPlayer}</dd>
        </dl>
      </div>
      <div className="mt-2">
        <p className="text-[10px] font-black uppercase tracking-wide text-amber-200">Características de la tarea</p>
        <p className="mt-1 text-[11px] leading-4 text-slate-300">{coachView.interpretation}</p>
        <p className="mt-1 text-[10px] leading-4 text-slate-400">Descripción espacial orientativa; no predice efectos físicos, técnicos ni tácticos.</p>
      </div>
      <div className="mt-3">
        <p className="text-[10px] font-black uppercase tracking-wide text-amber-200">¿Qué quieres favorecer?</p>
        <div role="group" aria-label="Objetivo de entrenamiento" className="mt-1.5 grid grid-cols-2 gap-1.5">
          {TRAINING_TASK_CONDITIONAL_GOALS.map((goal) => <button key={goal.key} type="button"
            aria-pressed={goalKey === goal.key}
            onClick={() => onGoalChange(goalKey === goal.key ? '' : goal.key)}
            className={`min-h-8 rounded-lg border px-1.5 py-1 text-[10px] leading-3 font-bold ${goalKey === goal.key ? 'border-amber-200 bg-amber-200 text-slate-950' : 'border-white/10 bg-white/[0.05] text-slate-200'}`}>
            {goal.label}
          </button>)}
        </div>
      </div>
      {coachView.goal ? <>
        <div className="mt-3">
          <p className="text-[10px] font-black uppercase tracking-wide text-amber-200">Propuestas de ajuste</p>
          {coachView.recommendation ? <p className="mt-1 text-[11px] leading-4 text-amber-100">{coachView.recommendation}</p> : null}
          <ConditionalProfileCoachProposals proposal={coachView.proposal}
            onPreviewDimensions={onPreviewDimensions} />
        </div>
      </> : null}
      {dimensionResizePreview ? <ConditionalProfileDimensionPreview
        preview={dimensionResizePreview}
        stale={dimensionResizePreviewStale}
        feedback={dimensionResizeFeedback}
        onApply={onApplyDimensions}
        onCancel={onCancelDimensionPreview}
      /> : dimensionResizeFeedback ? <p className="mt-2 text-[10px] leading-4 text-red-200" role="status">{dimensionResizeFeedback}</p> : null}
      <p className="mt-2 text-[10px] leading-4 text-slate-400">Las propuestas son orientativas: no modifican el espacio ni la plantilla y no garantizan la respuesta del juego.</p>
    </> : <>
      {advancedLayout ? <ConditionalProfileAdvancedPanel layout={advancedLayout} /> : null}
      <ConditionalProfileExternalLoad
        key={externalLoadSimulationKey}
        assessment={externalLoadAssessment}
      />
    </>}
  </section>;
}

function ConditionalProfileCoachProposals({ proposal, onPreviewDimensions }) {
  if (!proposal) return null;
  const formatMetric = (value) => Number.isFinite(value)
    ? formatTrainingTaskMetricValue(value, 1, getTrainingTaskMetricLocale()) : '—';
  if (proposal.type === 'spatial-alternatives') {
    const current = proposal.current;
    const currentDimensions = current.dimensionsM
      ? `${formatMetric(current.dimensionsM.widthM)} × ${formatMetric(current.dimensionsM.heightM)} m`
      : '—';
    const currentFormat = current.format ? ` · ${current.format}` : '';
    return <div className="mt-2 grid gap-1.5">
      <p className="text-[10px] font-bold text-slate-300">
        Actual: {currentDimensions} · {current.fieldPlayerCount} jugadores de campo · {formatMetric(current.areaPerFieldPlayerM2)} m²/jugador de campo{currentFormat}
      </p>
      <div className="grid gap-1.5 sm:grid-cols-2">
        {proposal.alternatives.map((alternative) => <div key={alternative.key}
          className={`rounded-lg border p-2 ${alternative.available ? 'border-white/10 bg-black/20' : 'border-white/[0.06] bg-white/[0.02]'}`}>
          <p className="text-[9px] font-black uppercase text-amber-100">{alternative.label}</p>
          {alternative.available ? <>
            <p className="mt-1 text-[11px] font-black text-white">
              {alternative.type === 'dimensions'
                ? `${formatMetric(alternative.dimensionsM.widthM)} × ${formatMetric(alternative.dimensionsM.heightM)} m`
                : `${alternative.fieldPlayerCount} jugadores de campo · ${alternative.format}`}
            </p>
            <p className="mt-0.5 text-[10px] leading-4 text-slate-300">
              {alternative.type === 'dimensions'
                ? `Manteniendo ${alternative.fieldPlayerCount} jugadores de campo${alternative.format ? ` (${alternative.format})` : ''}.`
                : `Manteniendo ${formatMetric(alternative.dimensionsM.widthM)} × ${formatMetric(alternative.dimensionsM.heightM)} m.`}
            </p>
            <p className="text-[10px] font-bold text-slate-200">
              {formatMetric(alternative.areaPerFieldPlayerM2)} m²/jugador de campo
            </p>
            {alternative.requiresRepositioning ? <p className="mt-1 text-[9px] leading-3 text-amber-100">Requiere recolocar el espacio para respetar los límites del terreno.</p> : null}
            {alternative.type === 'dimensions' ? <button type="button"
              onClick={() => onPreviewDimensions(alternative)}
              className="mt-2 min-h-8 w-full rounded-lg border border-amber-200/30 bg-amber-200/10 px-2 py-1 text-[10px] font-bold text-amber-100 hover:bg-amber-200/20">
              Aplicar dimensiones
            </button> : null}
          </> : <p className="mt-1 text-[10px] leading-4 text-slate-400">{alternative.reason}</p>}
        </div>)}
      </div>
      <p className="text-[10px] leading-4 text-slate-400">{proposal.message} No se modifica la tarea automáticamente.</p>
    </div>;
  }
  if (proposal.type === 'already-reached') {
    return <p className="mt-1 text-[10px] leading-4 text-slate-300">{proposal.text}</p>;
  }
  return <p className="mt-1 text-[10px] leading-4 text-slate-300">{proposal.text}</p>;
}

function ConditionalProfileDimensionPreview({ preview, stale, feedback, onApply, onCancel }) {
  const formatMetric = (value) => Number.isFinite(value)
    ? formatTrainingTaskMetricValue(value, 1, getTrainingTaskMetricLocale()) : '—';
  return <div className="mt-2 rounded-lg border border-amber-200/30 bg-amber-200/[0.06] p-2" aria-live="polite">
    <p className="text-[10px] font-black uppercase tracking-wide text-amber-100">Vista previa · Aplicar dimensiones</p>
    {stale
      ? <p className="mt-1 text-[10px] leading-4 text-red-200">La tarea cambió desde que se generó esta vista previa. Cancélala y genera una nueva antes de aplicar.</p>
      : <>
        <dl className="mt-1 grid grid-cols-2 gap-x-2 gap-y-1 text-[10px]">
          <dt className="text-slate-400">Actual</dt>
          <dd className="text-right font-bold text-white">{formatMetric(preview.currentDimensionsM.widthM)} × {formatMetric(preview.currentDimensionsM.heightM)} m</dd>
          <dt className="text-slate-400">Propuesta</dt>
          <dd className="text-right font-bold text-white">{formatMetric(preview.plan.targetDimensionsM.widthM)} × {formatMetric(preview.plan.targetDimensionsM.heightM)} m</dd>
          <dt className="text-slate-400">Participantes dentro</dt>
          <dd className="text-right font-bold text-white">{preview.plan.currentParticipantCount} → {preview.plan.resultingParticipantCount}</dd>
          <dt className="text-slate-400">Jugadores de campo</dt>
          <dd className="text-right font-bold text-white">{preview.plan.currentFieldPlayerCount} → {preview.plan.resultingFieldPlayerCount}</dd>
          <dt className="text-slate-400">Espacio por jugador de campo</dt>
          <dd className="text-right font-bold text-white">{formatMetric(preview.plan.resultingM2PerFieldPlayer)} m²</dd>
        </dl>
        {preview.plan.repositioned ? <p className="mt-1 text-[10px] leading-4 text-amber-100">
          La ampliación no cabe centrada en la posición actual. Al aceptar, el espacio se recolocará centrado dentro del terreno.
        </p> : null}
        {preview.plan.playersOutside.length ? <p className="mt-1 text-[10px] leading-4 text-amber-100">
          {preview.plan.playersOutside.length} jugador(es) quedarán fuera. Sus fichas conservarán su posición.
        </p> : null}
        <p className="mt-1 text-[10px] leading-4 text-slate-300">
          Superficie resultante: {formatMetric(preview.plan.resultingM2PerParticipant)} m² por participante.
        </p>
      </>}
    {feedback ? <p className="mt-1 text-[10px] leading-4 text-amber-100" role="status">{feedback}</p> : null}
    <div className="mt-2 flex flex-wrap gap-1.5">
      <button type="button" disabled={stale}
        onClick={onApply}
        className="min-h-8 rounded-lg bg-amber-200 px-2.5 py-1 text-[10px] font-black text-slate-950 disabled:opacity-40">
        {preview.plan.repositioned || preview.plan.playersOutside.length
          ? 'Aceptar y aplicar'
          : 'Confirmar y aplicar'}
      </button>
      <button type="button" onClick={onCancel}
        className="min-h-8 rounded-lg border border-white/10 px-2.5 py-1 text-[10px] font-bold text-slate-200">
        Cancelar
      </button>
    </div>
  </div>;
}

function ConditionalProfileAdvancedPanel({ layout }) {
  return <>
    <p className="mt-1 text-[11px] font-bold text-amber-200">{layout.status.text}</p>
    <p className="mt-1 text-sm font-black text-white">{layout.eii.text}</p>
    <ul className="mt-2 grid gap-2">
      {layout.comparisons.map((comparison) => <li key={comparison.key} className="rounded-lg bg-black/20 p-2">
        <p className="text-[11px] font-bold leading-4 text-slate-100">{comparison.text}</p>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-700" aria-hidden="true">
          <div className="h-full rounded-full bg-emerald-400" style={{ width: `${comparison.progress * 100}%` }} />
        </div>
        <p className="mt-1 text-[11px] font-bold text-slate-300">{comparison.barLabel}</p>
      </li>)}
    </ul>
    <p className="mt-2 text-[11px] font-semibold text-slate-300">{layout.acceleration.text}</p>
    <p className="mt-1 text-[11px] font-semibold text-slate-300">{layout.maximumSpeed.text}</p>
    {layout.recommendations.map((recommendation) => <p key={recommendation.text}
      className="mt-1 text-[11px] font-bold leading-4 text-amber-100">{recommendation.text}</p>)}
  </>;
}

function ConditionalProfileExternalLoad({ assessment }) {
  const [showSimulation, setShowSimulation] = useState(false);
  if (!assessment) return null;
  const locale = getTrainingTaskMetricLocale();
  const formatMetric = (value) => Number.isFinite(value)
    ? formatTrainingTaskMetricValue(value, 2, locale) : '—';
  const dimensions = assessment.dimensions
    ? `${formatMetric(assessment.dimensions.widthM)} × ${formatMetric(assessment.dimensions.lengthM)} m`
    : '—';
  const workTime = assessment.totalWorkMinutes !== null
    ? `${assessment.seriesCount} × ${assessment.minutesPerSeries} min = ${assessment.totalWorkMinutes} min`
    : assessment.hasTemporalInput ? 'Datos incompletos' : 'No indicado';
  const timeNote = assessment.totalWorkMinutes === null
    ? 'Sin series y minutos por serie válidos: solo se muestran estimaciones por minuto.'
    : assessment.temporalBasis === 'eight-minute-series'
      ? 'Series de 8 min, duración estudiada. La acumulación entre series supone intensidad constante.'
      : 'Extrapolación temporal respecto a series de 8 min; multiplicar las tasas por T supone intensidad constante.';
  const showMetrics = assessment.status === 'compatible' ||
    assessment.status === 'unconfirmed' && showSimulation;

  const getMetricValue = (metric) => {
    if (assessment.status === 'outside-range') return 'No estimable en este rango';
    if (!['compatible', 'unconfirmed'].includes(assessment.status)) return 'No estimable';
    if (metric.status === 'not-estimable') return 'No estimable en este rango';
    if (assessment.totalWorkMinutes === null) {
      return metric.perMinuteEstimate === null
        ? 'No estimable en este rango'
        : `${formatMetric(metric.perMinuteEstimate)} ${metric.rateUnit}`;
    }
    return metric.perPlayerEstimate === null
      ? 'No estimable en este rango'
      : `${formatMetric(metric.perPlayerEstimate)} ${metric.cumulativeUnit}`;
  };

  return <details className="mt-3 rounded-xl border border-amber-200/20 bg-black/20">
    <summary className="cursor-pointer px-3 py-2 text-[11px] font-black text-amber-100">Carga externa estimada</summary>
    <div className="grid gap-2 px-3 pb-3">
      <p className="text-[10px] font-bold text-amber-200">{TRAINING_TASK_EXTERNAL_LOAD_MODEL.version}</p>
      <p className="text-[10px] font-bold text-slate-200">Estimación por jugador · No medida por GPS</p>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px]">
        <dt className="text-slate-400">Dimensiones</dt><dd className="text-right font-bold text-white">{dimensions}</dd>
        <dt className="text-slate-400">Participantes</dt><dd className="text-right font-bold text-white">{assessment.participantCount ?? '—'}</dd>
        <dt className="text-slate-400">X · m²/participante</dt><dd className="text-right font-bold text-white">{formatMetric(assessment.surfacePerParticipantM2)}</dd>
        <dt className="text-slate-400">Trabajo (sin pausas)</dt><dd className="text-right font-bold text-white">{workTime}</dd>
      </dl>
      <p className="text-[10px] leading-4 text-slate-300">{assessment.message}</p>
      <p className="text-[10px] leading-4 text-slate-400">{timeNote}</p>
      {assessment.status === 'unconfirmed' && assessment.simulationAvailable ? <>
        <button type="button" aria-pressed={showSimulation}
          onClick={() => setShowSimulation((current) => !current)}
          className="min-h-9 rounded-lg border border-amber-200/30 bg-amber-200/10 px-2.5 text-[10px] font-bold text-amber-100 hover:bg-amber-200/15">
          {showSimulation ? 'Ocultar simulación matemática' : 'Ver simulación matemática'}
        </button>
        {showSimulation
          ? <p className="text-[10px] font-bold leading-4 text-amber-200">Simulación matemática del modelo PF. Aplicabilidad científica no confirmada para esta tarea.</p>
          : null}
      </> : null}
      {showMetrics ? <ul className="grid gap-1.5 sm:grid-cols-2">
        {assessment.metrics.map((metric) => <li key={metric.key} className="rounded-lg border border-white/[0.06] bg-white/[0.03] p-2">
          <p className="text-[10px] font-bold leading-4 text-slate-200">{metric.label}</p>
          <p className="mt-0.5 text-[11px] font-black leading-4 text-white">{getMetricValue(metric)}</p>
        </li>)}
      </ul> : null}
      <details className="rounded-lg border border-white/[0.06] px-2 py-1.5">
        <summary className="cursor-pointer text-[10px] font-bold text-slate-300">Ecuaciones, fuente y límites</summary>
        <div className="mt-2 grid gap-2 text-[10px] leading-4 text-slate-400">
          <p><a href={TRAINING_TASK_EXTERNAL_LOAD_MODEL.doi} target="_blank" rel="noreferrer" className="font-bold text-amber-200 underline">{TRAINING_TASK_EXTERNAL_LOAD_MODEL.citation}</a></p>
          <p>Los coeficientes de V1 proceden del Excel del preparador físico. Algunas transcripciones de la tabla 1 difieren; esta adaptación no se presenta como reproducción exacta de las ecuaciones publicadas.</p>
          <p>X = superficie métrica del espacio dividida entre {TRAINING_TASK_EXTERNAL_LOAD_MODEL.participantDenominator.toLowerCase()} No se aplica la exclusión de porteros de Riboli. El intervalo estudiado es {TRAINING_TASK_EXTERNAL_LOAD_MODEL.densityRangeM2PerParticipant.minimum}–{TRAINING_TASK_EXTERNAL_LOAD_MODEL.densityRangeM2PerParticipant.maximum} m²/participante.</p>
          <p>Aplicación automática solo en tareas sénior con formato y reglas compatibles. La categoría sénior no confirma por sí sola el nivel profesional. La referencia de 21 km/h es propia de este modelo y no equivale a HSR, VHSR o sprint de otros estudios.</p>
          <p>R² publicados en el estudio original, no porcentaje de acierto individual ni validación independiente de esta adaptación:</p>
          <ul className="grid gap-0.5">
            {TRAINING_TASK_EXTERNAL_LOAD_MODEL.metrics.map((metric) => <li key={metric.key}>
              {metric.label}: {metric.equation} · R² = {metric.rSquared.toFixed(3)}
            </li>)}
          </ul>
          <p>Las ecuaciones de aceleraciones y desaceleraciones tienen menor capacidad explicativa en el estudio original. Secuencias de referencia: 8 min; fuera de esa duración, acumular tasas × T supone intensidad constante. Las recuperaciones se excluyen.</p>
        </div>
      </details>
    </div>
  </details>;
}

function ElementProperties({ element, players = [], space = null, board = null, conditionalProfile = null, onChange, onDuplicate, onDelete }) {
  const participant = ['participant', 'player', 'opponent'].includes(element.type);
  const labelEditable = participant || ['zone', 'text', 'text_box'].includes(element.type);
  const selectedColor = getTrainingBoardColor(element, element.type === 'text' ? 'white' : 'blue').key;
  const conditionalMaterial = element.type === 'conditional_material'
    ? getTrainingConditionalMaterial(element.materialKey) : null;
  const spacePreset = element.type === 'preset_space'
    ? getTrainingTaskSpacePreset(element.presetKey) : null;
  const spaceDivisions = element.type === 'preset_space'
    ? getTrainingTaskPresetSpaceDivisions(element) : null;
  const spaceSubzones = element.type === 'preset_space'
    ? getTrainingTaskPresetSpaceSubzones(element) : [];
  const metricSpace = element.type === 'preset_space' && readTrainingTaskMetricCalibration(board);
  const realPlayer = element.playerRef ? resolveTrainingTaskPlayerRef(element.playerRef, players) : null;
  const zoneMetres = getTrainingTaskZoneMetres(element, space);
  const metricZone = getTrainingTaskMetricZoneDimensions(element, board);
  const materialPosition = getTrainingTaskSpatialPosition(element, space);
  const metricLocale = getTrainingTaskMetricLocale();
  return <aside className="mt-2 w-full shrink-0 rounded-xl bg-[#071526]/90 p-3 xl:mt-0 xl:w-72" aria-label="Propiedades del elemento seleccionado">
    {conditionalProfile ? <ConditionalProfileReservedPanel {...conditionalProfile} /> : null}
    <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-[9px] font-black uppercase tracking-[0.16em] text-caudal-electric">Elemento seleccionado</p><p className="mt-0.5 text-sm font-black capitalize text-white">{element.role || conditionalMaterial?.name || spacePreset?.label || element.type.replaceAll('_', ' ')}</p></div><div className="flex gap-1.5"><button type="button" disabled={!onDuplicate} onClick={onDuplicate} className={buttonClass}>Duplicar</button><button type="button" onClick={onDelete} className={`${buttonClass} text-red-200`}>Borrar</button></div></div>
    {realPlayer ? <div className="mt-3 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] p-2">{realPlayer.display.image ? <img src={realPlayer.display.image} alt="" className="h-10 w-10 rounded-full object-cover" /> : null}<div className="min-w-0"><p className="truncate text-xs font-black text-white">{realPlayer.display.name}</p><p className="truncate text-[10px] text-slate-500">{realPlayer.display.number ? `#${realPlayer.display.number} · ` : ''}{realPlayer.display.specificPosition || realPlayer.display.position}{realPlayer.unavailable ? ' · no disponible' : ''}</p></div></div> : null}
    <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
      {participant && element.role !== 'coach' && element.role !== 'neutral' ? <label className="grid gap-1 text-[9px] font-black uppercase tracking-wider text-slate-500">Equipo<select value={element.teamKey || 'team-1'} onChange={(event) => onChange({ teamKey: event.target.value })} className={inputClass}>{TRAINING_BOARD_TEAM_OPTIONS.map((team) => <option key={team.key} value={team.key}>{team.label}</option>)}</select></label> : null}
      {participant ? <label className="grid gap-1 text-[9px] font-black uppercase tracking-wider text-slate-500">Rol<select value={element.role || 'player'} onChange={(event) => onChange({ role: event.target.value })} className={inputClass}>{PARTICIPANT_ROLES.map((role) => <option key={role.key} value={role.key}>{role.label}</option>)}</select></label> : null}
      {labelEditable ? <label className="grid gap-1 text-[9px] font-black uppercase tracking-wider text-slate-500">Número / etiqueta<input value={element.label || ''} onChange={(event) => onChange({ label: event.target.value })} maxLength={40} className={inputClass} /></label> : null}
      {TRACE_TYPES.has(element.type) ? <label className="grid gap-1 text-[9px] font-black uppercase tracking-wider text-slate-500">Trazado<select value={getSetPieceArrowStyle(element)} onChange={(event) => onChange(applySetPieceArrowStyle(element, event.target.value))} className={inputClass}><option value="arrow">Flecha</option><option value="curved_arrow">Curva</option><option value="curved_dashed_arrow">Curva discontinua</option><option value="dashed_arrow">Flecha discontinua</option><option value="line">Línea</option><option value="dashed_line">Línea discontinua</option></select></label> : null}
      {element.type === 'zone' ? <label className="grid gap-1 text-[9px] font-black uppercase tracking-wider text-slate-500">Opacidad<select value={element.opacity ?? .18} onChange={(event) => onChange({ opacity: Number(event.target.value) })} className={inputClass}><option value="0.1">10%</option><option value="0.18">18%</option><option value="0.28">28%</option></select></label> : null}
      {['zone', 'preset_space'].includes(element.type) ? <label className="grid gap-1 text-[9px] font-black uppercase tracking-wider text-slate-500">Líneas<select value={element.borderStyle || 'solid'} onChange={(event) => onChange({ borderStyle: event.target.value })} className={inputClass}><option value="solid">Continuas</option><option value="dashed">Discontinuas</option></select></label> : null}
      {ROTATABLE_TYPES.has(element.type) ? <label className="grid gap-1 text-[9px] font-black uppercase tracking-wider text-slate-500">Orientación<select value={Number(element.rotation) || 0} onChange={(event) => onChange(element.type === 'preset_space' ? rotateTrainingBoardElement(element, Number(event.target.value) - (Number(element.rotation) || 0), getTrainingTaskBoardBounds(board)) : { rotation: Number(event.target.value) })} className={inputClass}>{[0, 90, 180, 270].map((rotation) => <option key={rotation} value={rotation}>{rotation}°</option>)}</select></label> : null}
      {['goal', 'mini_goal'].includes(element.type) ? <button type="button" onClick={() => onChange(rotateTrainingBoardElement(element))} className={buttonClass}>Rotar 90°</button> : null}
      {element.type === 'conditional_material' ? <><button type="button" onClick={() => onChange({ rotation: rotateTrainingBoardElement(element).rotation })} className={buttonClass}>Rotar 90°</button><label className="grid gap-1 text-[9px] font-black uppercase tracking-wider text-slate-500">Tamaño · ancho<input type="number" min="3" max="28" value={element.width || conditionalMaterial?.geometry.width || 10} onChange={(event) => onChange(resizeTrainingBoardMaterial(element, { width: event.target.value }))} className={inputClass} /></label><label className="grid gap-1 text-[9px] font-black uppercase tracking-wider text-slate-500">Tamaño · alto<input type="number" min="3" max="24" value={element.height || conditionalMaterial?.geometry.height || 8} onChange={(event) => onChange(resizeTrainingBoardMaterial(element, { height: event.target.value }))} className={inputClass} /></label></> : null}
      {element.type === 'preset_space' ? <>
        <label className="grid gap-1 text-[9px] font-black uppercase tracking-wider text-slate-500">Ancho del espacio{metricSpace ? ' · m' : ''}<input type="number" min="4" max={getTrainingTaskBoardBounds(board).width} step=".5" value={formatTrainingTaskMetricInputValue(element.width)} onChange={(event) => onChange(resizeTrainingTaskPresetSpace(element, { width: event.target.value }, getTrainingTaskBoardBounds(board)))} className={inputClass} /></label>
        <label className="grid gap-1 text-[9px] font-black uppercase tracking-wider text-slate-500">Alto del espacio{metricSpace ? ' · m' : ''}<input type="number" min="4" max={getTrainingTaskBoardBounds(board).height} step=".5" value={formatTrainingTaskMetricInputValue(element.height)} onChange={(event) => onChange(resizeTrainingTaskPresetSpace(element, { height: event.target.value }, getTrainingTaskBoardBounds(board)))} className={inputClass} /></label>
      </> : null}
      {['goal', 'mini_goal'].includes(element.type) ? <><label className="grid gap-1 text-[9px] font-black uppercase tracking-wider text-slate-500">Ancho<input type="number" min="4" max="30" value={element.width || (element.type === 'goal' ? 10 : 6)} onChange={(event) => onChange({ width: Math.max(4, Math.min(30, Number(event.target.value))) })} className={inputClass} /></label><label className="grid gap-1 text-[9px] font-black uppercase tracking-wider text-slate-500">Fondo<input type="number" min="2" max="14" value={element.height || (element.type === 'goal' ? 4.5 : 3)} onChange={(event) => onChange({ height: Math.max(2, Math.min(14, Number(event.target.value))) })} className={inputClass} /></label></> : null}
    </div>
    {element.type === 'zone' && metricZone ? <div className="mt-3 rounded-xl border border-caudal-electric/20 bg-caudal-electric/[0.06] p-2.5">
      <p className="text-[9px] font-black uppercase tracking-wider text-caudal-electric">Dimensiones métricas</p>
      <p className="mt-0.5 text-[10px] text-slate-400">Se actualizan al redimensionar la zona.</p>
      <div className="mt-2 grid grid-cols-2 gap-2"><label className="grid gap-1 text-[9px] font-black uppercase tracking-wider text-slate-500">Largo · m<input type="number" min="0.1" step="0.1" value={formatTrainingTaskMetricInputValue(metricZone.lengthM)} onChange={(event) => onChange(applyTrainingTaskMetricZoneDimensions(element, board, { lengthM: event.target.value, widthM: metricZone.widthM }))} className={inputClass} /></label><label className="grid gap-1 text-[9px] font-black uppercase tracking-wider text-slate-500">Ancho · m<input type="number" min="0.1" step="0.1" value={formatTrainingTaskMetricInputValue(metricZone.widthM)} onChange={(event) => onChange(applyTrainingTaskMetricZoneDimensions(element, board, { lengthM: metricZone.lengthM, widthM: event.target.value }))} className={inputClass} /></label></div>
    </div> : element.type === 'zone' ? <div className="mt-3 rounded-xl border border-caudal-electric/20 bg-caudal-electric/[0.06] p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-[9px] font-black uppercase tracking-wider text-caudal-electric">Escala espacial</p><p className="mt-0.5 text-[10px] text-slate-400">{space ? element.spatialMode === 'measured' ? 'Medidas acreditadas para esta tarea.' : 'Zona visual/provisional.' : 'Añade ancho y largo en Organización para acreditar medidas.'}</p></div>{space ? <button type="button" onClick={() => onChange(accreditTrainingTaskZone(element, space))} className={buttonClass}>{element.spatialMode === 'measured' ? 'Recalcular' : 'Acreditar medidas'}</button> : null}</div>
      {space && zoneMetres ? <div className="mt-2 grid grid-cols-2 gap-2"><label className="grid gap-1 text-[9px] font-black uppercase tracking-wider text-slate-500">Ancho · m<input type="number" min="0.1" step="0.1" value={formatTrainingTaskMetricInputValue(element.spatialMode === 'measured' ? element.zoneWidthM ?? zoneMetres.widthM : zoneMetres.widthM)} onChange={(event) => onChange(applyTrainingTaskZoneMetres(element, space, { widthM: event.target.value, lengthM: element.zoneLengthM ?? zoneMetres.lengthM }))} className={inputClass} /></label><label className="grid gap-1 text-[9px] font-black uppercase tracking-wider text-slate-500">Largo · m<input type="number" min="0.1" step="0.1" value={formatTrainingTaskMetricInputValue(element.spatialMode === 'measured' ? element.zoneLengthM ?? zoneMetres.lengthM : zoneMetres.lengthM)} onChange={(event) => onChange(applyTrainingTaskZoneMetres(element, space, { widthM: element.zoneWidthM ?? zoneMetres.widthM, lengthM: event.target.value }))} className={inputClass} /></label></div> : null}
    </div> : null}
    {element.type === 'preset_space' ? <div className="mt-3 rounded-xl border border-caudal-electric/20 bg-caudal-electric/[0.06] p-2.5">
      {metricSpace ? <><p className="text-[9px] font-black uppercase tracking-wider text-caudal-electric">Dimensiones reales</p><p className="mt-1 text-[10px] text-slate-300">{formatTrainingTaskMetricValue(element.width, 2, metricLocale)} × {formatTrainingTaskMetricValue(element.height, 2, metricLocale)} m · {formatTrainingTaskMetricValue(element.width * element.height, 1, metricLocale)} m² · {spaceSubzones.length} subzonas</p><div className="mt-1 grid grid-cols-2 gap-x-2 gap-y-0.5 text-[9px] text-slate-400">{spaceSubzones.map((zone, index) => <span key={zone.id}>Zona {index + 1} · {formatTrainingTaskMetricValue(zone.area, 1, metricLocale)} m²</span>)}</div></> : <p className="text-[10px] text-slate-400">{spaceSubzones.length} subzonas · activa la calibración métrica para ver áreas reales.</p>}
      {spaceDivisions.divisionsX.map((position, index) => {
        const values = spaceDivisions.divisionsX;
        const min = index === 0 ? .05 : values[index - 1] + .05;
        const max = index === values.length - 1 ? .95 : values[index + 1] - .05;
        return <label key={`x-${index}`} className="mt-2 grid gap-1 text-[9px] font-black uppercase tracking-wider text-slate-500">División vertical {index + 1} · {Math.round(position * 100)}%<input type="range" min={min} max={max} step=".01" value={position} onChange={(event) => onChange(setTrainingTaskPresetSpaceDivision(element, 'x', index, Number(event.target.value)))} className="w-full accent-caudal-electric" /></label>;
      })}
      {spaceDivisions.divisionsY.map((position, index) => {
        const values = spaceDivisions.divisionsY;
        const min = index === 0 ? .05 : values[index - 1] + .05;
        const max = index === values.length - 1 ? .95 : values[index + 1] - .05;
        return <label key={`y-${index}`} className="mt-2 grid gap-1 text-[9px] font-black uppercase tracking-wider text-slate-500">División horizontal {index + 1} · {Math.round(position * 100)}%<input type="range" min={min} max={max} step=".01" value={position} onChange={(event) => onChange(setTrainingTaskPresetSpaceDivision(element, 'y', index, Number(event.target.value)))} className="w-full accent-caudal-electric" /></label>;
      })}
    </div> : null}
    {materialPosition ? <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.035] p-2.5"><p className="text-[9px] font-black uppercase tracking-wider text-caudal-electric">Referencia espacial</p><p className="mt-0.5 text-[11px] text-slate-300">{materialPosition.widthM} m de ancho · {materialPosition.lengthM} m de largo</p><p className="mt-1 text-[10px] leading-4 text-slate-500">La posición se guarda proporcionalmente al espacio de la tarea.</p></div> : null}
    {COLOR_TYPES.has(element.type) ? <div className="mt-3"><p className="text-[9px] font-black uppercase tracking-wider text-slate-500">Color</p><div className="mt-1.5 flex flex-wrap gap-2">{Object.values(TRAINING_BOARD_PALETTE).map((color) => <button key={color.key} type="button" title={color.label} aria-label={`Color ${color.label}`} aria-pressed={selectedColor === color.key} onClick={() => onChange({ colorKey: color.key })} className={`h-9 w-9 rounded-full border-2 shadow-sm ${selectedColor === color.key ? 'scale-110 border-caudal-electric ring-2 ring-caudal-electric/30' : 'border-white/40'}`} style={{ backgroundColor: color.value }} />)}</div></div> : null}
  </aside>;
}

const initialEditorState = (payload) => {
  const parsed = readTrainingTaskEditorPayload(payload);
  if (parsed.kind === 'v1') return { parsed, scene: parsed.scene };
  if (parsed.kind === 'empty') return { parsed, scene: createTrainingTaskEditorSceneV1({
    metricCalibration: createTrainingTaskMetricCalibration('full'),
  }) };
  return { parsed, scene: null };
};

export default function TrainingTaskBoardEditor({ payload = {}, onPayloadChange = null, readOnly = false, showEmpty = true, players = [], spaceWidthM = null, spaceLengthM = null, compact = false, viewportFit = false, conditionalProfileEnabled = false, taskType = '', stageKeys = [], exerciseRules = '', seriesCount = null, minutesPerSeries = null }) {
  const [{ parsed, scene: initialScene }] = useState(() => initialEditorState(payload));
  const [scene, setScene] = useState(initialScene);
  const [hasPayload, setHasPayload] = useState(parsed.kind === 'v1');
  const [selectedId, setSelectedId] = useState('');
  const [snap, setSnap] = useState(false);
  const [showInteractionIndicators, setShowInteractionIndicators] = useState(false);
  const [showSubzoneInteractionIndicators, setShowSubzoneInteractionIndicators] = useState(false);
  const [showConditionalProfile, setShowConditionalProfile] = useState(false);
  const [conditionalProfileMode, setConditionalProfileMode] = useState('coach');
  const [conditionalProfileGoal, setConditionalProfileGoal] = useState('');
  const [dimensionResizePreview, setDimensionResizePreview] = useState(null);
  const [dimensionResizeFeedback, setDimensionResizeFeedback] = useState('');
  const [activeTool, setActiveTool] = useState('select');
  const [measurementStart, setMeasurementStart] = useState(null);
  const [temporaryMeasurement, setTemporaryMeasurement] = useState(null);
  const [persistMeasurements, setPersistMeasurements] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const boardRef = useRef(null);
  const sceneRevisionRef = useRef(0);
  const [view, setView] = useState('board');
  const [history, setHistory] = useState(() => createDiagramHistory(initialScene?.board.elements || []));
  const editable = !readOnly && parsed.kind !== 'unsupported' && parsed.kind !== 'invalid';
  const elements = scene?.board.elements || [];
  const assignments = normalizeTrainingTaskAssignments(scene?.assignments);
  const selectedElement = elements.find((element) => element.id === selectedId) || null;
  const selectedView = selectedElement ? adaptLegacyTrainingBoardElement(selectedElement) : null;
  const metricCalibration = readTrainingTaskMetricCalibration(scene?.board);
  const bounds = getTrainingTaskBoardBounds(scene?.board);
  const space = metricCalibration ? null : readTrainingTaskSpace(spaceWidthM, spaceLengthM);
  const interactionMetricScale = metricCalibration ? { x: 1, y: 1 } : space
    ? { x: space.widthM / 100, y: space.lengthM / 72 } : null;
  const interactionSummary = (showInteractionIndicators || showSubzoneInteractionIndicators || showConditionalProfile) &&
    selectedView && interactionMetricScale && ['zone', 'preset_space'].includes(selectedView.type)
    ? calculateTrainingTaskInteractionSummary(selectedView, elements, interactionMetricScale)
    : null;
  const selectedInteractionIndicators = showInteractionIndicators && interactionSummary?.global
    ? { spaceId: selectedView.id, ...interactionSummary.global } : null;
  const selectedSubzoneInteractionIndicators = showSubzoneInteractionIndicators &&
    selectedView?.type === 'preset_space' && interactionSummary?.subzones.length
    ? { spaceId: selectedView.id, subzones: interactionSummary.subzones } : null;
  const conditionalProfileSummary = conditionalProfileEnabled && showConditionalProfile &&
    interactionSummary?.global
    ? calculateTrainingTaskConditionalProfile({
      taskType,
      stageKeys,
      exerciseRules,
      space: selectedView,
      elements,
      interactionSummary,
    })
    : null;
  const conditionalProfileLayout = conditionalProfileSummary && conditionalProfileMode === 'advanced'
    ? getTrainingTaskConditionalProfilePanelLayout(conditionalProfileSummary, bounds, getTrainingTaskMetricLocale())
    : null;
  const profileMetricLabelObstacles = conditionalProfileLayout && metricCalibration?.showZoneDimensions
    ? [...getTrainingTaskMetricLabelPlacements(elements, bounds, getTrainingTaskMetricLocale(), {
      minimumFractionDigits: 0,
    }).values()]
      .map((label) => ({
        left: label.x,
        top: label.y,
        right: label.x + label.width,
        bottom: label.y + label.height,
      }))
    : [];
  const profileObstacles = [
    ...elements.filter((element) => element.id !== selectedView?.id),
    ...profileMetricLabelObstacles,
  ];
  const globalPanelPlacement = selectedInteractionIndicators && selectedView
    ? getTrainingTaskExternalBoxPlacement(selectedView, bounds, { width: 30, height: 9.8 }, profileObstacles)
    : null;
  const conditionalProfilePlacement = conditionalProfileLayout && selectedView
    ? getTrainingTaskConditionalProfilePanelPlacement(selectedView, bounds, conditionalProfileLayout, [
      ...profileObstacles,
      ...(globalPanelPlacement ? [{
        left: globalPanelPlacement.x,
        top: globalPanelPlacement.y,
        right: globalPanelPlacement.x + globalPanelPlacement.width,
        bottom: globalPanelPlacement.y + globalPanelPlacement.height,
      }] : []),
    ])
    : null;
  const conditionalProfileFallbackLayout = conditionalProfileLayout && !conditionalProfilePlacement?.clear
    ? conditionalProfileLayout : null;
  const conditionalProfileCoachView = conditionalProfileSummary
    ? getTrainingTaskConditionalCoachView({
      profile: conditionalProfileSummary,
      goalKey: conditionalProfileGoal,
      space: selectedView,
      bounds,
      coordinateScale: interactionMetricScale,
      locale: getTrainingTaskMetricLocale(),
    })
    : null;
  const dimensionResizeSnapshotKey = getTrainingTaskSpaceResizeSnapshotKey({
    selectedSpaceId: selectedId,
    space: selectedView,
    elements,
    profile: conditionalProfileSummary,
    goalKey: conditionalProfileGoal,
    bounds,
    coordinateScale: interactionMetricScale,
    pitchType: scene?.board?.pitchType,
    revision: sceneRevisionRef.current,
  });
  const dimensionResizePreviewStale = Boolean(dimensionResizePreview &&
    dimensionResizePreview.snapshotKey !== dimensionResizeSnapshotKey);
  const visibleDimensionResizePreview = dimensionResizePreview?.spaceId === selectedId
    ? dimensionResizePreview : null;
  const getCurrentDimensionAlternative = (alternativeKey, targetDimensionsM = null) => {
    if (!editable || conditionalProfileMode !== 'coach' || !showConditionalProfile ||
        !conditionalProfileSummary || !selectedView) return null;
    const currentCoachView = getTrainingTaskConditionalCoachView({
      profile: conditionalProfileSummary,
      goalKey: conditionalProfileGoal,
      space: selectedView,
      bounds,
      coordinateScale: interactionMetricScale,
      locale: getTrainingTaskMetricLocale(),
    });
    const alternative = currentCoachView?.proposal?.alternatives?.find(({ key }) => key === alternativeKey);
    if (!alternative?.available) return null;
    if (targetDimensionsM && (
      Number(alternative.dimensionsM?.widthM) !== Number(targetDimensionsM.widthM) ||
      Number(alternative.dimensionsM?.heightM) !== Number(targetDimensionsM.heightM)
    )) return null;
    return alternative;
  };
  const previewProposedDimensions = (alternative) => {
    setDimensionResizeFeedback('');
    const currentAlternative = getCurrentDimensionAlternative('dimensions', alternative?.dimensionsM);
    if (!currentAlternative) {
      setDimensionResizeFeedback('La propuesta cambió y ya no se puede aplicar. Revisa las dimensiones y vuelve a intentarlo.');
      return;
    }
    const plan = prepareTrainingTaskSpaceDimensionApplication({
      space: selectedView,
      targetDimensionsM: currentAlternative.dimensionsM,
      bounds,
      coordinateScale: interactionMetricScale,
      elements,
    });
    if (!plan.valid) {
      setDimensionResizeFeedback(plan.reason);
      return;
    }
    setDimensionResizePreview({
      spaceId: selectedId,
      alternativeKey: 'dimensions',
      goalKey: conditionalProfileGoal,
      snapshotKey: dimensionResizeSnapshotKey,
      currentDimensionsM: {
        widthM: Number(selectedView.width) * Number(interactionMetricScale.x),
        heightM: Number(selectedView.height) * Number(interactionMetricScale.y),
      },
      plan,
    });
  };
  const applyDimensionResizePreview = () => {
    if (!dimensionResizePreview || dimensionResizePreviewStale ||
        dimensionResizePreview.spaceId !== selectedId) return;
    const alternative = getCurrentDimensionAlternative(
      dimensionResizePreview.alternativeKey,
      dimensionResizePreview.plan.targetDimensionsM,
    );
    if (!alternative) {
      setDimensionResizeFeedback('La propuesta ya no es válida para la configuración actual. No se aplicó ningún cambio.');
      return;
    }
    const plan = prepareTrainingTaskSpaceDimensionApplication({
      space: selectedView,
      targetDimensionsM: alternative.dimensionsM,
      bounds,
      coordinateScale: interactionMetricScale,
      elements,
    });
    if (!plan.valid) {
      setDimensionResizeFeedback(`${plan.reason} No se aplicó ningún cambio.`);
      return;
    }
    const samePlan = plan.space.x === dimensionResizePreview.plan.space.x &&
      plan.space.y === dimensionResizePreview.plan.space.y &&
      plan.space.width === dimensionResizePreview.plan.space.width &&
      plan.space.height === dimensionResizePreview.plan.space.height &&
      plan.repositioned === dimensionResizePreview.plan.repositioned &&
      plan.playersOutside.length === dimensionResizePreview.plan.playersOutside.length;
    if (!samePlan) {
      setDimensionResizePreview({
        ...dimensionResizePreview,
        snapshotKey: dimensionResizeSnapshotKey,
        plan,
      });
      setDimensionResizeFeedback('La vista previa se actualizó. Revísala y confirma de nuevo.');
      return;
    }
    updateElements(elements.map((element) => element.id === selectedId ? plan.space : element));
    setDimensionResizePreview(null);
    setDimensionResizeFeedback('');
  };
  const cancelDimensionResizePreview = () => {
    setDimensionResizePreview(null);
    setDimensionResizeFeedback('');
  };
  const conditionalProfileExternalLoad = conditionalProfileSummary &&
    conditionalProfileMode === 'advanced'
    ? getTrainingTaskExternalLoadAssessment({
      profile: conditionalProfileSummary,
      taskType,
      stageKeys,
      exerciseRules,
      widthM: Number(selectedView?.width) * Number(interactionMetricScale?.x),
      lengthM: Number(selectedView?.height) * Number(interactionMetricScale?.y),
      seriesCount,
      minutesPerSeries,
    })
    : null;
  const selectedConditionalProfile = conditionalProfileSummary && conditionalProfileMode === 'advanced'
    ? { spaceId: selectedView.id, ...conditionalProfileSummary }
    : null;
  const conditionalProfileInspector = conditionalProfileSummary && conditionalProfileCoachView
    ? {
      profile: conditionalProfileSummary,
      mode: conditionalProfileMode,
      onModeChange: setConditionalProfileMode,
      goalKey: conditionalProfileGoal,
      onGoalChange: setConditionalProfileGoal,
      coachView: conditionalProfileCoachView,
      advancedLayout: conditionalProfileFallbackLayout,
      externalLoadAssessment: conditionalProfileExternalLoad,
      externalLoadSimulationKey: JSON.stringify([
        selectedView.id,
        taskType,
        stageKeys,
        exerciseRules,
        conditionalProfileExternalLoad?.status,
      ]),
      dimensionResizePreview: visibleDimensionResizePreview,
      dimensionResizePreviewStale,
      dimensionResizeFeedback,
      onPreviewDimensions: previewProposedDimensions,
      onApplyDimensions: applyDimensionResizePreview,
      onCancelDimensionPreview: cancelDimensionResizePreview,
    }
    : null;
  const interactionToggle = (
    <button type="button" className={`${buttonClass} ${showInteractionIndicators ? 'bg-caudal-electric text-slate-950 hover:bg-caudal-electric/90' : ''}`}
      aria-pressed={showInteractionIndicators}
      disabled={!interactionMetricScale}
      title={interactionMetricScale ? 'Mostrar u ocultar EIT, EII y jugadores del espacio seleccionado' : 'Activa la calibración métrica o define las dimensiones de la tarea'}
      onClick={() => setShowInteractionIndicators((current) => !current)}>
      EIT/EII
    </button>
  );
  const subzoneInteractionToggle = (
    <button type="button" className={`${buttonClass} ${showSubzoneInteractionIndicators ? 'bg-caudal-electric text-slate-950 hover:bg-caudal-electric/90' : ''}`}
      aria-pressed={showSubzoneInteractionIndicators}
      disabled={!interactionMetricScale}
      title={interactionMetricScale ? 'Mostrar u ocultar EIT, EII y jugadores por subzona del espacio seleccionado' : 'Activa la calibración métrica o define las dimensiones de la tarea'}
      onClick={() => setShowSubzoneInteractionIndicators((current) => !current)}>
      EII por zonas
    </button>
  );
  const conditionalProfileToggle = (
    <button type="button" className={`${buttonClass} ${showConditionalProfile ? 'bg-caudal-electric text-slate-950 hover:bg-caudal-electric/90' : ''}`}
      aria-pressed={showConditionalProfile}
      disabled={!interactionMetricScale}
      title={interactionMetricScale ? 'Mostrar u ocultar el perfil condicional del espacio seleccionado' : 'Activa la calibración métrica o define las dimensiones de la tarea'}
      onClick={() => setShowConditionalProfile((current) => !current)}>
      Perfil condicional
    </button>
  );
  const conditionalSourcesInfo = conditionalProfileEnabled ? (
    <details className="relative">
      <summary aria-label="Fuentes y condiciones científicas del perfil condicional"
        title="Fuentes y condiciones científicas"
        className={`${buttonClass} flex w-10 list-none items-center justify-center [&::-webkit-details-marker]:hidden`}>
        <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4 fill-none stroke-current stroke-[1.7]">
          <circle cx="10" cy="10" r="8" />
          <path d="M10 9v5M10 6h.01" strokeLinecap="round" />
        </svg>
      </summary>
      <div role="dialog" aria-label="Referencias y condiciones del perfil condicional"
        className="absolute right-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-white/15 bg-[#071327] p-3 text-left shadow-2xl">
        <p className="text-[11px] font-black uppercase tracking-wide text-caudal-electric">
          Referencias espaciales · No medido por GPS
        </p>
        <p className="mt-1 text-[10px] leading-4 text-slate-300">
          En el modo compatible, las barras usan m² por jugador de campo y respetan las condiciones de cada referencia. Si tipo, categoría, formato o reglas no se confirman, comparan solo el EII geométrico con las superficies publicadas; no estiman demanda aplicable ni porcentajes de carga física. Superar una referencia tampoco garantiza exposición real.
        </p>
        {conditionalProfileSummary?.limitation ? <p className="mt-1 text-[10px] leading-4 text-amber-200">
          Situación actual: {conditionalProfileSummary.limitation}
        </p> : null}
        <p className="mt-1 text-[10px] leading-4 text-slate-400">
          Aceleraciones, frenadas y velocidad máxima no se calculan aquí.
        </p>
        <ul className="mt-2 grid gap-2">
          {TRAINING_TASK_CONDITIONAL_SOURCES.map((source) => (
            <li key={source.id} className="text-[10px] leading-4 text-slate-400">
              <a href={source.url} target="_blank" rel="noreferrer" className="font-bold text-white underline decoration-white/30 underline-offset-2">
                {source.citation}
              </a>
              <span className="block">{source.summary}</span>
            </li>
          ))}
        </ul>
      </div>
    </details>
  ) : null;

  const commitScene = (nextScene, { recordHistory = true } = {}) => {
    const nextMetricCalibration = readTrainingTaskMetricCalibration(nextScene?.board);
    const serialized = serializeTrainingTaskEditorScene({ ...nextScene, board: { ...nextScene.board,
      elements: nextMetricCalibration ? nextScene.board.elements
        : synchronizeTrainingTaskSpatialMetadata(nextScene.board.elements, space) } });
    sceneRevisionRef.current += 1;
    setScene(serialized);
    setHasPayload(true);
    if (recordHistory) setHistory((current) => pushDiagramHistory(current, serialized.board.elements));
    onPayloadChange?.(serialized);
  };

  const updateElements = (nextElements, options = {}) => {
    if (!editable || !scene) return;
    const retainedIds = new Set(nextElements.map((element) => element.id));
    const retainedMeasurements = (scene.board.measurements || []).filter((measurement) => (
      (measurement.from?.kind !== 'element' || retainedIds.has(measurement.from.elementId)) &&
      (measurement.to?.kind !== 'element' || retainedIds.has(measurement.to.elementId))
    ));
    commitScene({
      ...scene,
      board: { ...scene.board, elements: cloneDiagramElements(nextElements),
        ...(scene.board.measurements ? { measurements: retainedMeasurements } : {}) },
    }, options);
  };

  const moveHistory = (direction) => {
    const movement = moveDiagramHistory(history, direction);
    if (!movement.changed) return;
    setHistory(movement.history);
    updateElements(movement.elements, { recordHistory: false });
    setSelectedId(movement.elements.some((element) => element.id === selectedId) ? selectedId : '');
  };

  const deleteSelected = () => {
    if (!selectedElement) return;
    updateElements(deleteSetPieceElement(elements, selectedId));
    setSelectedId('');
  };

  const duplicateSelected = () => {
    if (!selectedElement || selectedElement.playerRef) return;
    const copy = moveTrainingBoardElement(
      duplicateDiagramElement(selectedElement, undefined, 0), 4, 4, bounds,
    );
    updateElements([...elements, copy]);
    setSelectedId(copy.id);
  };

  const updateSelected = (fields) => {
    if (!selectedElement) return;
    let nextAssignments = assignments;
    let nextFields = fields;
    if (selectedElement.playerRef) {
      const current = getTrainingTaskAssignment(assignments, selectedElement.playerRef);
      if (current) {
        const teamKey = fields.teamKey || current.teamKey;
        const colorKey = fields.colorKey || assignments.teamColors[teamKey] || current.colorKey;
        nextAssignments = { ...assignments, players: assignments.players.map((entry) => entry === current ? { ...entry, ...fields, teamKey, colorKey } : entry) };
        nextFields = { ...fields, colorKey };
      }
    }
    commitScene({ ...scene, assignments: nextAssignments, board: { ...scene.board, elements: elements.map((element) => element.id === selectedId ? { ...element, ...nextFields } : element) } });
  };

  const insertElement = (tool, geometry) => {
    if (!editable) return;
    if (tool.startsWith('roster:')) {
      const key = tool.slice(7);
      const assignment = assignments.players.find((entry) => getTrainingTaskPlayerRefKey(entry.playerRef) === key);
      if (!assignment) return;
      const existing = elements.find((element) => element.playerRef && getTrainingTaskPlayerRefKey(element.playerRef) === key);
      if (existing) { setSelectedId(existing.id); setActiveTool('select'); return; }
      const rosterElement = createTrainingTaskRosterParticipant(assignment, geometry?.point);
      updateElements([...elements, rosterElement]);
      setSelectedId(rosterElement.id); setActiveTool('select'); return;
    }
    const element = geometry?.point
      ? placeTrainingTaskBoardElement(tool, geometry.point, undefined, bounds)
      : drawTrainingTaskBoardElement(tool, geometry?.start, geometry?.end, undefined, bounds);
    updateElements([...elements, element]);
    setSelectedId(element.id);
  };

  const updateAssignments = (nextAssignments) => commitScene({ ...scene, assignments: nextAssignments, board: { ...scene.board, elements: syncTrainingTaskPlacedPlayers(elements, nextAssignments) } });
  const assignPlayer = (player, teamKey) => updateAssignments(assignTrainingTaskPlayer(assignments, player, teamKey));
  const removeAssignment = (assignment) => {
    if (isTrainingTaskPlayerPlaced(elements, assignment.playerRef) && !window.confirm('Este jugador está colocado en el campo. Al desasignarlo también se quitará su ficha. ¿Continuar?')) return;
    const nextAssignments = removeTrainingTaskAssignment(assignments, assignment.playerRef);
    commitScene({ ...scene, assignments: nextAssignments, board: { ...scene.board, elements: removeTrainingTaskPlayerFromBoard(elements, assignment.playerRef) } });
    if (selectedElement?.playerRef && getTrainingTaskPlayerRefKey(selectedElement.playerRef) === getTrainingTaskPlayerRefKey(assignment.playerRef)) setSelectedId('');
  };
  const changeTeamColor = (teamKey, colorKey) => updateAssignments(setTrainingTaskTeamColor(assignments, teamKey, colorKey));
  const updateMetricSettings = (fields) => commitScene({
    ...scene,
    board: { ...scene.board, metricCalibration: { ...metricCalibration, ...fields } },
  }, { recordHistory: false });

  useEffect(() => {
    if (!dimensionResizePreview) return;
    if (!editable || !showConditionalProfile || conditionalProfileMode !== 'coach' ||
        !conditionalProfileSummary || dimensionResizePreview.spaceId !== selectedId) {
      setDimensionResizePreview(null);
      setDimensionResizeFeedback('');
    }
  }, [conditionalProfileMode, conditionalProfileSummary, dimensionResizePreview, editable, selectedId, showConditionalProfile]);

  const measurePoint = (endpoint) => {
    if (!measurementStart) {
      setMeasurementStart(endpoint);
      setTemporaryMeasurement(null);
      return;
    }
    const measurement = createTrainingTaskMeasurement(measurementStart, endpoint);
    setMeasurementStart(null);
    if (persistMeasurements) {
      commitScene({ ...scene, board: { ...scene.board,
        measurements: [...(scene.board.measurements || []), measurement] } }, { recordHistory: false });
    } else setTemporaryMeasurement(measurement);
    setActiveTool('select');
  };

  useEffect(() => {
    if (!expanded) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    boardRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      requestAnimationFrame(() => boardRef.current?.querySelector('button')?.focus());
    };
  }, [expanded]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Tab' && expanded && boardRef.current) {
        const focusable = [...boardRef.current.querySelectorAll('button:not([disabled]), select:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex="0"]')];
        if (focusable.length && event.shiftKey && (document.activeElement === focusable[0] || document.activeElement === boardRef.current)) {
          event.preventDefault();
          focusable.at(-1).focus();
        } else if (focusable.length && !event.shiftKey && document.activeElement === focusable.at(-1)) {
          event.preventDefault();
          focusable[0].focus();
        }
        return;
      }
      if (event.key === 'Escape' && expanded) {
        event.preventDefault();
        setExpanded(false);
        return;
      }
      if (!editable) return;
      if (event.key === 'Escape' && activeTool !== 'select') {
        event.preventDefault();
        setActiveTool('select');
        setMeasurementStart(null);
        return;
      }
      if (event.key === 'Escape' && selectedElement) {
        event.preventDefault();
        setSelectedId('');
        return;
      }
      const historyAction = getSetPieceHistoryAction(event);
      if (historyAction) {
        event.preventDefault();
        moveHistory(historyAction);
        return;
      }
      if (getSetPieceDeleteAction(event, Boolean(selectedElement)) === 'delete') {
        event.preventDefault();
        deleteSelected();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (parsed.kind === 'unsupported' || parsed.kind === 'invalid') {
    return (
      <section className="rounded-2xl border border-amber-300/20 bg-amber-300/[0.08] p-4" aria-label="Estado de la pizarra">
        <p className="text-sm font-black text-amber-100">Pizarra no editable con esta versión</p>
        <p className="mt-1 text-xs leading-5 text-amber-100/75">
          {parsed.kind === 'unsupported'
            ? 'Fue creada con una versión del editor que esta aplicación no reconoce. Se conservará sin cambios.'
            : `Los datos de la pizarra no son válidos para el editor actual. Se conservarán sin cambios${parsed.error ? `: ${parsed.error}` : '.'}`}
        </p>
      </section>
    );
  }

  if (readOnly && parsed.kind === 'empty' && !showEmpty) return null;

  const size = getTrainingTaskEditorPayloadSize(hasPayload ? scene : {});
  const board = (
    <section ref={boardRef} tabIndex={expanded ? -1 : undefined} role={expanded ? 'dialog' : undefined} aria-modal={expanded ? 'true' : undefined} className={`min-w-0 ${compact ? 'p-1.5' : 'p-2 sm:p-3'} ${expanded ? 'fixed inset-0 z-[2147483647] flex h-[100dvh] flex-col overflow-hidden bg-[#050d18] shadow-2xl' : `rounded-[1.25rem] bg-black/15 ${viewportFit ? 'lg:flex lg:h-full lg:min-h-0 lg:flex-col lg:overflow-hidden' : ''}`}`} aria-labelledby="training-task-board-title">
      <div className={viewportFit && !readOnly && !expanded ? 'lg:flex lg:shrink-0 lg:items-center lg:gap-3' : ''}>
      {!compact ? <div className={`flex shrink-0 flex-wrap items-start justify-between gap-3 ${viewportFit && !readOnly && !expanded ? 'lg:min-w-0 lg:flex-1' : ''}`}>
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-caudal-electric">Diseño de la tarea</p>
          <h3 id="training-task-board-title" className="mt-1 text-base font-black text-white">Pizarra profesional de entrenamiento</h3>
          <p className={`mt-1 text-xs text-slate-500 ${viewportFit && !expanded ? 'lg:hidden' : ''}`}>{readOnly ? 'Vista de la organización guardada.' : 'Opcional. Abrir la pizarra no añade datos hasta que realices un cambio.'}</p>
        </div>
        <div className="flex items-end gap-2">{!readOnly ? <label className="grid gap-1 text-[9px] font-black uppercase tracking-wider text-slate-500">Terreno<select value={scene.board.pitchType === 'penalty-area' ? 'half' : scene.board.pitchType} onChange={(event) => commitScene({ ...scene, board: metricCalibration ? updateTrainingTaskMetricPitch(scene.board, event.target.value) : { ...scene.board, pitchType: event.target.value } })} className="min-h-10 rounded-xl border border-white/10 bg-white px-3 text-xs font-bold text-slate-950"><option value="full">Campo completo</option><option value="half">Medio campo</option><option value="blank">Terreno sin líneas</option></select></label> : null}<button type="button" className={buttonClass} onClick={() => setExpanded((current) => !current)}>{expanded ? 'Cerrar vista' : 'Ampliar pizarra'}</button></div>
      </div> : <div className="flex shrink-0 items-center justify-between gap-2 px-1 pb-1"><p id="training-task-board-title" className="text-[10px] font-black uppercase tracking-[0.14em] text-caudal-electric">Pizarra · {metricCalibration ? '105 × 60 m' : getTrainingTaskSpatialCaption(space)}</p><button type="button" className={buttonClass} onClick={() => setExpanded((current) => !current)}>{expanded ? 'Cerrar vista' : 'Ampliar pizarra'}</button></div>}

      {!compact ? <div className={`mt-3 flex shrink-0 gap-1 rounded-xl bg-black/20 p-1 ${viewportFit && !expanded ? 'lg:mt-0 lg:w-64' : ''}`} role="tablist" aria-label="Vista del diseño"><button type="button" role="tab" aria-selected={view === 'board'} onClick={() => setView('board')} className={`${buttonClass} flex-1 ${view === 'board' ? 'bg-caudal-electric text-slate-950' : ''}`}>Pizarra</button><button type="button" role="tab" aria-selected={view === 'teams'} onClick={() => setView('teams')} className={`${buttonClass} flex-1 ${view === 'teams' ? 'bg-caudal-electric text-slate-950' : ''}`}>Equipos · {assignments.players.length}</button></div> : null}
      </div>
      {view === 'teams' ? <div className={expanded ? 'min-h-0 flex-1 overflow-y-auto' : viewportFit ? 'lg:min-h-0 lg:flex-1 lg:overflow-y-auto' : ''}><TrainingTaskTeamsPanel players={players} assignments={assignments} elements={elements} readOnly={readOnly} onAssign={assignPlayer} onRemove={removeAssignment} onTeamColor={changeTeamColor} /></div> : null}
      {view === 'board' && !readOnly ? <div className={`mt-2 shrink-0 ${viewportFit && !expanded ? 'lg:flex lg:items-center lg:gap-2' : ''}`}>
        <div className={viewportFit && !expanded ? 'min-w-0 lg:flex-1' : ''}><TrainingTaskBoardToolbar activeTool={activeTool} onToolChange={(tool) => { setActiveTool(tool); if (tool !== 'select') setSelectedId(''); }} /><TrainingTaskRosterToolbar assignments={assignments} players={players} elements={elements} activeTool={activeTool} onToolChange={(tool) => { setActiveTool(tool); setSelectedId(''); }} /></div>
        <div className={`mt-2 flex shrink-0 flex-wrap items-center gap-1.5 ${viewportFit && !expanded ? 'lg:mt-0' : ''}`} aria-label="Acciones de la pizarra">
        <button type="button" className={buttonClass} disabled={history.index <= 0} onClick={() => moveHistory('undo')}>Deshacer</button>
        <button type="button" className={buttonClass} disabled={history.index >= history.entries.length - 1} onClick={() => moveHistory('redo')}>Rehacer</button>
        {!metricCalibration ? <button type="button" className={buttonClass} aria-pressed={snap} onClick={() => setSnap((current) => !current)}>Imán</button> : null}
        <button type="button" className={buttonClass} disabled={!selectedElement || Boolean(selectedElement?.playerRef)} onClick={duplicateSelected}>Duplicar</button>
        <button type="button" className={`${buttonClass} text-amber-100`} disabled={!selectedElement} onClick={deleteSelected}>Borrar</button>
        <button type="button" className={`${buttonClass} text-red-200`} disabled={!elements.length} onClick={() => { updateElements([]); setSelectedId(''); }}>Limpiar</button>
        </div>
      </div> : null}

      {view === 'board' && !readOnly ? <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-black/15 p-2" aria-label="Precisión métrica de la pizarra">
        {metricCalibration ? <>
          <span className="mr-1 text-[10px] font-black uppercase tracking-wider text-caudal-electric">Campo calibrado · 105 × 60 m</span>
          <button type="button" className={buttonClass} aria-pressed={metricCalibration.showGrid} onClick={() => updateMetricSettings({ showGrid: !metricCalibration.showGrid })}>Cuadrícula</button>
          <button type="button" className={buttonClass} aria-pressed={metricCalibration.snapToGrid} onClick={() => updateMetricSettings({ snapToGrid: !metricCalibration.snapToGrid })}>Ajustar</button>
          <button type="button" className={buttonClass} aria-pressed={metricCalibration.showZoneDimensions} onClick={() => updateMetricSettings({ showZoneDimensions: !metricCalibration.showZoneDimensions })}>Medidas de zonas</button>
          {interactionToggle}
          {subzoneInteractionToggle}
          {conditionalProfileEnabled ? <>{conditionalSourcesInfo}{conditionalProfileToggle}</> : null}
          <button type="button" className={buttonClass} aria-pressed={metricCalibration.showMeasurements} onClick={() => updateMetricSettings({ showMeasurements: !metricCalibration.showMeasurements })}>Líneas medidas</button>
          <label className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-wider text-slate-500">Paso<select value={metricCalibration.gridStepM} onChange={(event) => updateMetricSettings({ gridStepM: Number(event.target.value) })} className="min-h-10 rounded-xl border border-white/10 bg-white px-2 text-xs font-bold text-slate-950"><option value="1">1 m</option><option value="2">2 m</option><option value="5">5 m</option><option value="10">10 m</option></select></label>
          <button type="button" className={`${buttonClass} ${activeTool === 'measure' ? 'bg-caudal-electric text-slate-950' : ''}`} aria-pressed={activeTool === 'measure'} onClick={() => { setActiveTool('measure'); setSelectedId(''); setMeasurementStart(null); }}>Medir distancia</button>
          <label className="flex min-h-10 items-center gap-2 rounded-xl bg-white/[0.05] px-3 text-[10px] font-bold text-slate-300"><input type="checkbox" checked={persistMeasurements} onChange={(event) => setPersistMeasurements(event.target.checked)} />Conservar medida</label>
        </> : <><button type="button" className={buttonClass} onClick={() => {
          if (elements.length && !window.confirm('La pizarra conservará exactamente la composición visual actual y pasará a usar coordenadas reales del campo 105 × 60 m. Esta acción se guardará en la tarea. ¿Continuar?')) return;
          commitScene({ ...scene, board: activateTrainingTaskMetricCalibration(scene.board) });
        }}>Activar campo 105 × 60 m</button>{interactionToggle}{subzoneInteractionToggle}{conditionalProfileEnabled ? <>{conditionalSourcesInfo}{conditionalProfileToggle}</> : null}</>}
      </div> : null}

      {view === 'board' && metricCalibration && !readOnly && (scene.board.measurements?.length || temporaryMeasurement) ? <div className="mt-2 grid gap-1.5 rounded-xl border border-white/10 bg-black/15 p-2 sm:grid-cols-2 xl:grid-cols-3">
        {(scene.board.measurements || []).map((measurement, index) => { const distance = getTrainingTaskMeasurementDistance(measurement, elements); const adjustable = measurement.to?.kind === 'element'; return <div key={measurement.id} className="flex items-center gap-2 rounded-lg bg-white/[0.05] p-2"><span className="min-w-0 flex-1 text-[10px] font-bold text-slate-300">Medida {index + 1} · {distance?.toFixed(1) || '—'} m</span>{adjustable ? <input type="number" min="0.1" step="0.1" aria-label={`Distancia exacta de la medida ${index + 1}`} value={distance?.toFixed(1) || ''} onChange={(event) => updateElements(setTrainingTaskMeasurementDistance(measurement, elements, event.target.value, scene.board))} className="h-9 w-20 rounded-lg bg-white px-2 text-xs font-bold text-slate-950" /> : null}<button type="button" className={`${buttonClass} min-h-9 px-2 text-red-200`} onClick={() => commitScene({ ...scene, board: { ...scene.board, measurements: scene.board.measurements.filter((entry) => entry.id !== measurement.id) } }, { recordHistory: false })}>Quitar</button></div>; })}
        {temporaryMeasurement ? <div className="flex items-center gap-2 rounded-lg bg-white/[0.05] p-2"><span className="min-w-0 flex-1 text-[10px] font-bold text-slate-300">Medida temporal · {getTrainingTaskMeasurementDistance(temporaryMeasurement, elements)?.toFixed(1)} m</span><button type="button" className={`${buttonClass} min-h-9 px-2`} onClick={() => setTemporaryMeasurement(null)}>Ocultar</button></div> : null}
      </div> : null}

      {view === 'board' && !readOnly && activeTool !== 'select' ? <p className="mt-1.5 text-center text-[10px] font-bold text-caudal-electric">{activeTool === 'measure' ? measurementStart ? 'Selecciona el segundo punto u objeto' : 'Selecciona el primer punto u objeto' : activeTool === 'zone' || TRACE_TYPES.has(activeTool) ? 'Arrastra sobre el campo para dibujar' : 'Haz clic en el campo para colocar · Escape para seleccionar'}</p> : null}
      {view === 'board' ? <div className={`${compact ? 'mt-1' : 'mt-2'} min-w-0 gap-2 ${expanded ? 'flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row' : viewportFit ? 'lg:flex lg:min-h-0 lg:flex-1 lg:overflow-hidden' : 'xl:flex'}`}>
        <div className={`w-full min-w-0 flex-1 rounded-xl bg-[#0b1e16] p-1 shadow-[0_18px_45px_rgba(0,0,0,.25)] ${expanded ? 'flex min-h-0 items-center justify-center overflow-hidden' : viewportFit ? 'overflow-hidden lg:flex lg:min-h-0 lg:items-center lg:justify-center' : 'overflow-auto'}`}>
          <div className={`${readOnly || expanded || viewportFit ? 'min-w-0' : 'min-w-[520px]'} overflow-hidden rounded-lg ${expanded ? 'flex h-full max-h-full w-full items-center justify-center' : viewportFit ? 'lg:flex lg:h-full lg:max-h-full lg:w-full lg:items-center lg:justify-center' : ''}`}>
          <TrainingTaskDiagramCanvas
            elements={elements}
            pitchType={scene.board.pitchType === 'penalty-area' ? 'half' : scene.board.pitchType}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onChange={updateElements}
            activeTool={activeTool}
            onInsert={insertElement}
            readOnly={!editable}
            snap={metricCalibration ? metricCalibration.snapToGrid : snap}
            metricCalibration={metricCalibration}
            interactionIndicators={selectedInteractionIndicators}
            subzoneInteractionIndicators={selectedSubzoneInteractionIndicators}
            conditionalProfileIndicators={selectedConditionalProfile}
            measurements={scene.board.measurements || []}
            temporaryMeasurement={temporaryMeasurement}
            onMeasurePoint={measurePoint}
            players={players}
            fitViewport={expanded ? 'all' : viewportFit ? 'desktop' : false}
            spaceResizePreview={dimensionResizePreviewStale ? null : visibleDimensionResizePreview?.plan.space}
          />
          </div>
        </div>
        {!readOnly && selectedView ? <div className={expanded ? 'max-h-[28dvh] min-h-0 overflow-y-auto lg:max-h-none lg:w-60 lg:shrink-0 xl:w-72' : viewportFit ? 'lg:min-h-0 lg:w-60 lg:shrink-0 lg:overflow-y-auto xl:w-72' : ''}><ElementProperties element={selectedView} players={players} space={space} board={scene.board} conditionalProfile={conditionalProfileInspector} onChange={updateSelected} onDuplicate={selectedElement.playerRef ? null : duplicateSelected} onDelete={deleteSelected} /></div> : null}
      </div> : null}
      {!readOnly ? <p className={`mt-2 text-right text-[10px] font-bold ${size.exceedsLimit ? 'text-red-200' : 'text-slate-600'}`}>{size.bytes.toLocaleString('es-ES')} / 262.144 bytes</p> : null}
    </section>
  );
  return expanded ? createPortal(board, document.body) : board;
}
