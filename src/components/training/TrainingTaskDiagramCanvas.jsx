import { useId, useMemo, useRef, useState } from 'react';
import { getSetPieceCurveControlPoint } from '../../utils/setPieceEditorInteractions';
import {
  adaptLegacyTrainingBoardElement,
  getTrainingConditionalMaterial,
  getTrainingBoardColor,
  moveTrainingBoardElement,
  getTrainingTaskPresetSpaceDivisions,
  getTrainingTaskExternalBoxPlacement,
  getTrainingTaskInteractionSubzoneLabelPlacements,
  getTrainingTaskSpacePresetLines,
  getTrainingTaskPresetSpaceLocalPoint,
  getTrainingTaskMetricLabelPlacements,
  formatTrainingTaskInteractionValue,
  getTrainingTaskMetricLocale,
  resizeTrainingTaskPresetSpace,
  setTrainingTaskPresetSpaceDivision,
  resizeTrainingBoardZone,
  sortTrainingBoardElements,
} from '../../utils/trainingTaskBoardElements';
import { resolveTrainingTaskPlayerRef } from '../../utils/trainingTaskRoster';
import TrainingTaskConditionalMaterialGraphic from './TrainingTaskConditionalMaterialGraphic';
import {
  getTrainingTaskBoardBounds,
  getTrainingTaskMeasurementDistance,
  readTrainingTaskMetricCalibration,
  resolveTrainingTaskMeasurementPoint,
  snapTrainingTaskMetricValue,
} from '../../utils/trainingTaskSpatial';

const TRACE_TYPES = new Set(['arrow', 'curved_arrow', 'dashed_arrow', 'double_arrow', 'line', 'dashed_line']);
const DRAW_TOOLS = new Set(['arrow', 'curved_arrow', 'dashed_arrow', 'line', 'dashed_line', 'zone']);
const MEASURABLE_ELEMENT_TYPES = new Set(['participant', 'player', 'opponent', 'ball', 'cone', 'pole', 'mannequin', 'hoop', 'goal', 'mini_goal', 'block', 'conditional_material']);
const participantCountLabel = (count) => `${count} ${count === 1 ? 'jugador' : 'jugadores'}`;
const wrapProfileText = (text, maxCharacters) => {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  words.forEach((word) => {
    if (line && `${line} ${word}`.length > maxCharacters) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  });
  if (line) lines.push(line);
  return lines;
};

const getConditionalProfilePanelLayout = (profile, bounds, locale) => {
  const area = formatTrainingTaskInteractionValue(profile.spaceAreaM2, locale);
  const eii = profile.geometricEiiM2 === null
    ? '—' : `${formatTrainingTaskInteractionValue(profile.geometricEiiM2, locale)} m²/jug.`;
  const apf = profile.areaPerFieldPlayer === null
    ? '—' : `${formatTrainingTaskInteractionValue(profile.areaPerFieldPlayer, locale)} m²/jug. campo`;
  const teams = profile.teamCount ? `${profile.teamCount}` : '—';
  const fixedRows = [
    `EIT: ${area} m² · EII: ${eii}`,
    `${participantCountLabel(profile.playerCount)} · ${profile.fieldPlayerCount} de campo · ${profile.goalkeeperCount} porteros · ${profile.neutralCount} comodines · ${teams} equipos`,
    `Área por jugador de campo: ${apf}`,
  ];
  const comparisons = profile.spatialComparisons || [];
  const guidanceRows = [
    profile.accelerationsGuidance,
    `Velocidad máxima: ${profile.maximumSpeed}`,
    ...(profile.recommendations || []),
  ].filter(Boolean);
  const limitation = comparisons.length ? '' : profile.limitation;
  const longestText = [
    ...fixedRows,
    ...guidanceRows,
    limitation,
    ...comparisons.map((comparison) => `${comparison.label} · ${comparison.comparator === 'more-than' ? '>' : ''}${comparison.reference} m²/jug.`),
  ].filter(Boolean).reduce((longest, text) => Math.max(longest, text.length), 0);
  const width = Math.min(bounds.width, Math.max(35, Math.min(58, longestText * .66 + 3.2)));
  const maxCharacters = Math.max(24, Math.floor((width - 3.2) / .72));
  const wrappedRows = fixedRows.flatMap((text) => wrapProfileText(text, maxCharacters));
  const wrappedLimitation = limitation ? wrapProfileText(limitation, maxCharacters) : [];
  const wrappedGuidance = guidanceRows.flatMap((text) => wrapProfileText(text, maxCharacters));
  const comparisonRows = comparisons.map((comparison) => {
    const target = `${comparison.comparator === 'more-than' ? '>' : ''}${formatTrainingTaskInteractionValue(comparison.reference, locale)}`;
    const current = formatTrainingTaskInteractionValue(profile.areaPerFieldPlayer, locale);
    return {
      ...comparison,
      label: `${comparison.label} · ${current} / ${target} m²/jug.`,
      progress: Math.max(0, Math.min(1, profile.areaPerFieldPlayer / comparison.reference)),
    };
  });
  const headerHeight = 5.2;
  const textRowHeight = 1.95;
  const comparisonRowHeight = 3.5;
  const height = headerHeight +
    wrappedRows.length * textRowHeight +
    wrappedLimitation.length * textRowHeight +
    comparisonRows.length * comparisonRowHeight +
    wrappedGuidance.length * textRowHeight +
    (comparisonRows.length ? 1.6 : 0) +
    1.4;
  return {
    width,
    height: Math.min(bounds.height, height),
    fixedRows: wrappedRows,
    limitationRows: wrappedLimitation,
    guidanceRows: wrappedGuidance,
    comparisons: comparisonRows,
    title: `Perfil condicional. Orientativo, no medido por GPS. EIT ${area} metros cuadrados. EII ${eii}. ${participantCountLabel(profile.playerCount)}.`,
  };
};
const snapValue = (value, snap, calibration) => snap
  ? calibration ? snapTrainingTaskMetricValue(value, calibration) : Math.round(value / 4) * 4
  : value;

function TrainingPitch({ pitchType, monochrome = false, width = 100, height = 72, metric = false }) {
  const ink = monochrome ? '#374151' : 'rgba(255,255,255,.82)';
  const line = { fill: 'none', stroke: ink, strokeWidth: 0.48 };
  if (metric) {
    const centerY = height / 2;
    const goalWidth = 7.32;
    const penaltyWidth = Math.min(height - 2, goalWidth + 33);
    const goalAreaWidth = Math.min(height - 2, goalWidth + 11);
    const penaltyTop = (height - penaltyWidth) / 2;
    const goalAreaTop = (height - goalAreaWidth) / 2;
    const edge = .35;
    const goalX = width - edge;
    const penaltyX = Math.max(edge, goalX - 16.5);
    const goalAreaX = Math.max(edge, goalX - 5.5);
    return <>
      <rect width={width} height={height} rx="1.5" fill={monochrome ? '#ffffff' : '#176b3a'} />
      {!monochrome && Array.from({ length: 8 }, (_, stripe) => <rect key={stripe} x={stripe * width / 8} width={width / 8} height={height} fill={stripe % 2 ? '#ffffff' : '#071f14'} opacity={stripe % 2 ? 0.025 : 0.035} />)}
      {pitchType === 'blank' ? null : <g {...line}>
        <rect x={edge} y={edge} width={width - edge * 2} height={height - edge * 2} rx=".5" />
        {pitchType === 'half' ? <>
          <line x1={edge} y1={edge} x2={edge} y2={height - edge} />
          <path d={`M${edge} ${centerY - 9.15} A9.15 9.15 0 0 1 ${edge} ${centerY + 9.15}`} />
        </> : <>
          <line x1={width / 2} y1={edge} x2={width / 2} y2={height - edge} />
          <circle cx={width / 2} cy={centerY} r="9.15" />
          <circle cx={width / 2} cy={centerY} r=".45" fill={ink} stroke="none" />
          <rect x={edge} y={penaltyTop} width="16.5" height={penaltyWidth} />
          <rect x={edge} y={goalAreaTop} width="5.5" height={goalAreaWidth} />
          <rect x="0" y={(height - goalWidth) / 2} width={edge + .8} height={goalWidth} />
          <circle cx={11} cy={centerY} r=".42" fill={ink} stroke="none" />
        </>}
        <rect x={penaltyX} y={penaltyTop} width={goalX - penaltyX} height={penaltyWidth} />
        <rect x={goalAreaX} y={goalAreaTop} width={goalX - goalAreaX} height={goalAreaWidth} />
        <rect x={goalX - .15} y={(height - goalWidth) / 2} width={edge + .8} height={goalWidth} />
        <circle cx={goalX - 11} cy={centerY} r=".42" fill={ink} stroke="none" />
      </g>}
    </>;
  }
  return <>
    <rect width={width} height={height} rx={Math.min(width, height) * .035} fill={monochrome ? '#ffffff' : '#176b3a'} />
    {!monochrome && [0, 1, 2, 3, 4, 5, 6, 7].map((stripe) => <rect key={stripe} x={stripe * width / 8} width={width / 8} height={height} fill={stripe % 2 ? '#ffffff' : '#071f14'} opacity={stripe % 2 ? 0.025 : 0.035} />)}
    <g transform={`scale(${width / 100} ${height / 72})`}>
    {pitchType === 'blank' ? null : pitchType === 'half' ? <g {...line}>
      <rect x="1" y="1" width="98" height="70" rx="1.5" />
      <line x1="1" y1="1" x2="1" y2="71" />
      <path d="M1 27 A9 9 0 0 1 1 45" />
      <rect x="79" y="17" width="20" height="38" />
      <rect x="92" y="27" width="7" height="18" />
      <rect x="98" y="30" width="2" height="12" />
      <circle cx="87" cy="36" r="0.8" fill={monochrome ? ink : 'rgba(255,255,255,.86)'} stroke="none" />
      <path d="M79 29 A10 10 0 0 0 79 43" />
    </g> : <g {...line}>
      <rect x="1" y="1" width="98" height="70" rx="1.5" />
      <line x1="50" y1="1" x2="50" y2="71" />
      <circle cx="50" cy="36" r="9" />
      <circle cx="50" cy="36" r="0.7" fill={monochrome ? ink : 'rgba(255,255,255,.86)'} stroke="none" />
      <rect x="1" y="17" width="19" height="38" /><rect x="1" y="27" width="7" height="18" />
      <rect x="80" y="17" width="19" height="38" /><rect x="92" y="27" width="7" height="18" />
      <rect x="0" y="30" width="2" height="12" /><rect x="98" y="30" width="2" height="12" />
      <path d="M20 29 A10 10 0 0 1 20 43 M80 29 A10 10 0 0 0 80 43" />
    </g>}
    </g>
  </>;
}

function Ball({ x, y }) {
  return <g><circle cx={x} cy={y} r="1.35" fill="#fff" stroke="#111827" strokeWidth=".35" /><path d={`M${x} ${y - .65}l.55 .4-.22 .65h-.66l-.22-.65Z`} fill="#111827" /></g>;
}

function TraceHandle({ x, y, filled = false, onPointerDown }) {
  return <g onPointerDown={onPointerDown} className="diagram-draggable"><circle cx={x} cy={y} r="2.8" fill="transparent" /><circle cx={x} cy={y} r="1.15" fill={filled ? '#38bdf8' : '#fff'} stroke={filled ? '#fff' : '#38bdf8'} strokeWidth=".35" pointerEvents="none" /></g>;
}

function Material({ element, color }) {
  const { x, y, type } = element;
  const transform = `rotate(${Number(element.rotation) || 0} ${x} ${y})`;
  if (type === 'ball') return <Ball x={x} y={y} />;
  if (type === 'cone') return <g transform={transform}><path d={`M${x} ${y - 1.5}L${x - 1.35} ${y + 1.15}H${x + 1.35}Z`} fill={color} stroke="rgba(255,255,255,.8)" strokeWidth=".28" /><line x1={x - 1.8} y1={y + 1.3} x2={x + 1.8} y2={y + 1.3} stroke="#172033" strokeWidth=".4" /></g>;
  if (type === 'pole') return <g transform={transform}><line x1={x - 3} y1={y} x2={x + 3} y2={y} stroke={color} strokeWidth=".75" strokeLinecap="round" /><circle cx={x - 3} cy={y} r=".45" fill="#fff" /><circle cx={x + 3} cy={y} r=".45" fill="#fff" /></g>;
  if (type === 'mannequin') return <g transform={transform} fill="none" stroke={color} strokeWidth=".65" strokeLinecap="round" strokeLinejoin="round"><circle cx={x} cy={y - 2.2} r=".8" /><path d={`M${x - 1.5} ${y - .8}Q${x} ${y - 1.8} ${x + 1.5} ${y - .8}M${x} ${y - 1.4}V${y + 2}M${x - 1.5} ${y + 2}H${x + 1.5}`} /></g>;
  if (type === 'hoop') return <circle cx={x} cy={y} r="2.1" fill="none" stroke={color} strokeWidth=".65" />;
  if (type === 'block') return <g stroke={color} strokeWidth="1.1" strokeLinecap="round"><line x1={x - 2.2} y1={y - 2.2} x2={x + 2.2} y2={y + 2.2} /><line x1={x + 2.2} y1={y - 2.2} x2={x - 2.2} y2={y + 2.2} /></g>;
  if (['goal', 'mini_goal'].includes(type)) {
    const width = Number(element.width) || (type === 'goal' ? 10 : 6);
    const depth = Number(element.height) || (type === 'goal' ? 4.5 : 3);
    const left = x - width / 2; const right = x + width / 2; const front = y - depth / 2; const back = y + depth / 2;
    const inset = Math.min(width * .16, 1.4); const backLeft = left + inset; const backRight = right - inset;
    const netLines = type === 'goal' ? [0.25, 0.5, 0.75] : [0.5];
    return <g transform={transform} fill="none" stroke={color} strokeLinecap="round" strokeLinejoin="round"><path d={`M${left} ${front}H${right}`} strokeWidth=".9" /><path d={`M${left} ${front}L${backLeft} ${back}H${backRight}L${right} ${front}`} strokeWidth=".42" opacity=".9" />{netLines.map((ratio) => <line key={ratio} x1={left + width * ratio} y1={front} x2={backLeft + (backRight - backLeft) * ratio} y2={back} strokeWidth=".25" opacity=".5" />)}<path d={`M${backLeft} ${back}H${backRight}`} strokeWidth=".3" opacity=".55" /></g>;
  }
  return null;
}

export default function TrainingTaskDiagramCanvas({ elements = [], pitchType = 'full', selectedId = '', activeTool = 'select', onSelect, onChange, onInsert, readOnly = false, snap = false, players = [], renderMode = 'editor', fitViewport = false, pitchAppearance = 'green', metricCalibration = null, measurements = [], temporaryMeasurement = null, onMeasurePoint = null, interactionIndicators = null, subzoneInteractionIndicators = null, conditionalProfileIndicators = null }) {
  const monochrome = pitchAppearance === 'bw';
  const preview = renderMode === 'preview';
  const svgRef = useRef(null);
  const dragRef = useRef(null);
  const insertionRef = useRef(null);
  const [insertionDraft, setInsertionDraft] = useState(null);
  const markerId = `training-arrow-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const rendered = useMemo(() => sortTrainingBoardElements(elements), [elements]);
  const selected = elements.find((element) => element.id === selectedId) || null;
  const boundsContext = { pitchType, metricCalibration };
  const calibration = readTrainingTaskMetricCalibration(boundsContext);
  const bounds = getTrainingTaskBoardBounds(boundsContext);
  const metricLocale = getTrainingTaskMetricLocale();
  const legacyHalfDisplay = Boolean(calibration && pitchType === 'half');
  const displayBounds = legacyHalfDisplay ? { width: 100, height: 72 } : bounds;
  const displayToMetricX = bounds.width / displayBounds.width;
  const displayToMetricY = bounds.height / displayBounds.height;
  const metricLabelPlacements = useMemo(
    () => calibration?.showZoneDimensions
      ? getTrainingTaskMetricLabelPlacements(elements, bounds, metricLocale, {
        minimumFractionDigits: preview ? 1 : 0,
      })
      : new Map(),
    [elements, bounds.width, bounds.height, calibration?.showZoneDimensions, metricLocale, preview],
  );
  const renderInteractionPanels = (element) => {
    const showGlobal = interactionIndicators?.spaceId === element.id;
    const subzones = subzoneInteractionIndicators?.spaceId === element.id
      ? subzoneInteractionIndicators.subzones : [];
    const profile = conditionalProfileIndicators?.spaceId === element.id
      ? conditionalProfileIndicators : null;
    if (!showGlobal && !subzones.length && !profile) return null;
    const metricLabels = [...metricLabelPlacements.values()].map((label) => ({
      left: label.x,
      top: label.y,
      right: label.x + label.width,
      bottom: label.y + label.height,
    }));
    const obstacles = [
      ...elements.filter((other) => other.id !== element.id),
      ...metricLabels,
    ];
    const globalPlacement = showGlobal
      ? getTrainingTaskExternalBoxPlacement(element, bounds, { width: 30, height: 9.8 }, obstacles)
      : null;
    const profileLayout = profile
      ? getConditionalProfilePanelLayout(profile, bounds, metricLocale)
      : null;
    const profilePlacement = profileLayout
      ? getTrainingTaskExternalBoxPlacement(element, bounds, profileLayout, [
        ...obstacles,
        ...(globalPlacement ? [{
          left: globalPlacement.x,
          top: globalPlacement.y,
          right: globalPlacement.x + globalPlacement.width,
          bottom: globalPlacement.y + globalPlacement.height,
        }] : []),
      ])
      : null;
    const panelObstacles = [
      ...obstacles,
      ...(globalPlacement ? [{
        left: globalPlacement.x,
        top: globalPlacement.y,
        right: globalPlacement.x + globalPlacement.width,
        bottom: globalPlacement.y + globalPlacement.height,
      }] : []),
      ...(profilePlacement ? [{
        left: profilePlacement.x,
        top: profilePlacement.y,
        right: profilePlacement.x + profilePlacement.width,
        bottom: profilePlacement.y + profilePlacement.height,
      }] : []),
    ];
    const subzoneLayout = subzones.length
      ? getTrainingTaskInteractionSubzoneLabelPlacements(element, subzones, bounds, panelObstacles, globalPlacement, metricLocale)
      : null;
    const formatEii = (value) => value === null
      ? '—' : `${formatTrainingTaskInteractionValue(value, metricLocale)} m²/jug.`;
    return <>
      {globalPlacement ? <g key={`interaction-${element.id}`} pointerEvents="none"
        aria-label={`Espacio de interacción. EIT: ${formatTrainingTaskInteractionValue(interactionIndicators.eit, metricLocale)} metros cuadrados. EII: ${formatEii(interactionIndicators.eii)}. ${participantCountLabel(interactionIndicators.playerCount)}`}>
        <rect x={globalPlacement.x} y={globalPlacement.y} width={globalPlacement.width} height={globalPlacement.height}
          rx=".8" fill="#071526" fillOpacity=".97" stroke="#38bdf8" strokeWidth=".28" />
        <text x={globalPlacement.x + 1} y={globalPlacement.y + 2.15} fontSize="1.35"
          fontWeight="900" letterSpacing=".12" fill="#7dd3fc">ESPACIO DE INTERACCIÓN</text>
        <text x={globalPlacement.x + 1} y={globalPlacement.y + 4.1} fontSize="1.48" fontWeight="800" fill="#fff">
          {`EIT: ${formatTrainingTaskInteractionValue(interactionIndicators.eit, metricLocale)} m²`}
        </text>
        <text x={globalPlacement.x + 1} y={globalPlacement.y + 6.05} fontSize="1.48" fontWeight="800" fill="#fff">
          {`EII: ${formatEii(interactionIndicators.eii)}`}
        </text>
        <text x={globalPlacement.x + 1} y={globalPlacement.y + 8} fontSize="1.42" fontWeight="700" fill="#cbd5e1">
          {participantCountLabel(interactionIndicators.playerCount)}
        </text>
      </g> : null}
      {profilePlacement && profileLayout ? <g key={`conditional-profile-${element.id}`}
        pointerEvents="none" aria-label={profileLayout.title}>
        <rect x={profilePlacement.x} y={profilePlacement.y}
          width={profilePlacement.width} height={profilePlacement.height}
          rx=".9" fill="#071526" fillOpacity=".98" stroke="#f59e0b" strokeWidth=".32" />
        <text x={profilePlacement.x + 1.1} y={profilePlacement.y + 1.9}
          fontSize="1.32" fontWeight="900" letterSpacing=".1" fill="#fde68a">
          PERFIL CONDICIONAL
        </text>
        <text x={profilePlacement.x + 1.1} y={profilePlacement.y + 3.65}
          fontSize="1.05" fontWeight="800" fill="#fbbf24">
          Orientativo · No medido por GPS
        </text>
        {profileLayout.fixedRows.map((line, index) => <text key={`profile-summary-${index}`}
          x={profilePlacement.x + 1.1}
          y={profilePlacement.y + 5.85 + (index + 1) * 1.85}
          fontSize="1.08" fontWeight={index === 0 ? '800' : '650'} fill="#f8fafc">
          {line}
        </text>)}
        {profileLayout.comparisons.map((comparison, index) => {
          const rowTop = profilePlacement.y + 5.85 +
            profileLayout.fixedRows.length * 1.85 + index * 3.4;
          const trackWidth = Math.max(1, profilePlacement.width - 2.2);
          return <g key={`profile-reference-${comparison.key}`}>
            <text x={profilePlacement.x + 1.1} y={rowTop + 1.1}
              fontSize="1.04" fontWeight="750" fill="#d1fae5">
              {comparison.label}
            </text>
            <rect x={profilePlacement.x + 1.1} y={rowTop + 1.55}
              width={trackWidth} height=".55" rx=".28" fill="#334155" />
            <rect x={profilePlacement.x + 1.1} y={rowTop + 1.55}
              width={Math.max(.25, trackWidth * comparison.progress)} height=".55"
              rx=".28" fill="#34d399" />
          </g>;
        })}
        {profileLayout.comparisons.length ? <text x={profilePlacement.x + 1.1}
          y={profilePlacement.y + 5.85 + profileLayout.fixedRows.length * 1.85 +
            profileLayout.comparisons.length * 3.4 + .25}
          fontSize=".92" fontWeight="650" fill="#94a3b8">
          Barra: comparación de superficie, no porcentaje de carga
        </text> : null}
        {profileLayout.limitationRows.map((line, index) => <text key={`profile-limitation-${index}`}
          x={profilePlacement.x + 1.1}
          y={profilePlacement.y + 5.85 + profileLayout.fixedRows.length * 1.85 +
            profileLayout.comparisons.length * 3.4 + index * 1.8}
          fontSize="1.02" fontWeight="650" fill="#fcd34d">
          {line}
        </text>)}
        {profileLayout.guidanceRows.map((line, index) => <text key={`profile-guidance-${index}`}
          x={profilePlacement.x + 1.1}
          y={profilePlacement.y + 5.85 + profileLayout.fixedRows.length * 1.85 +
            profileLayout.comparisons.length * 3.4 +
            profileLayout.limitationRows.length * 1.8 +
            (profileLayout.comparisons.length ? 1.7 : 0) +
            (index + 1) * 1.8}
          fontSize="1.02" fontWeight={index === 0 ? '700' : '600'}
          fill={index === 0 ? '#e2e8f0' : '#cbd5e1'}>
          {line}
        </text>)}
      </g> : null}
      {subzoneLayout?.mode === 'individual' ? subzoneLayout.placements.map(({ zoneId, placement, lines }) => {
        const zone = subzones.find((entry) => entry.id === zoneId);
        if (!zone) return null;
        const eiiText = formatEii(zone.eii);
        return <g key={`subzone-${zoneId}`} pointerEvents="none"
          aria-label={`Z${zone.index}. ${participantCountLabel(zone.playerCount)}. EIT: ${formatTrainingTaskInteractionValue(zone.eit, metricLocale)} metros cuadrados. EII: ${eiiText}`}>
          <rect x={placement.x} y={placement.y} width={placement.width} height={placement.height}
            rx=".8" fill="#071526" fillOpacity=".97" stroke="#a78bfa" strokeWidth=".28" />
          {lines.map((line, index) => <text key={line} x={placement.x + 1}
            y={placement.y + 2.25 + index * 2.2}
            fontSize={index === 0 ? '1.38' : '1.34'}
            fontWeight={index === 0 ? '900' : '750'}
            fill={index === 0 ? '#c4b5fd' : '#fff'}>
            {line}
          </text>)}
        </g>;
      }) : null}
      {subzoneLayout?.mode === 'panel' && subzoneLayout.panelPlacement ? <g key={`subzones-panel-${element.id}`} pointerEvents="none"
        aria-label={`Indicadores de interacción por zonas: ${subzones.length} subzonas`}>
        <rect x={subzoneLayout.panelPlacement.x} y={subzoneLayout.panelPlacement.y}
          width={subzoneLayout.panelPlacement.width} height={subzoneLayout.panelPlacement.height}
          rx=".8" fill="#071526" fillOpacity=".97" stroke="#a78bfa" strokeWidth=".28" />
        <text x={subzoneLayout.panelPlacement.x + 1} y={subzoneLayout.panelPlacement.y + 2.1}
          fontSize="1.38" fontWeight="900" letterSpacing=".1" fill="#c4b5fd">EII POR ZONAS</text>
        {subzoneLayout.rows.map((row, index) => <text key={subzones[index]?.id || index}
          x={subzoneLayout.panelPlacement.x + 1}
          y={subzoneLayout.panelPlacement.y + 4 + index * 2.35}
          fontSize="1.32" fontWeight="700" fill="#f8fafc">
          {row}
        </text>)}
      </g> : null}
    </>;
  };
  const clamp = (value, axis) => {
    const numeric = Number(value);
    return Number.isFinite(numeric)
      ? Math.max(0, Math.min(axis === 'y' ? bounds.height : bounds.width, numeric)) : 0;
  };

  const pointFromEvent = (event) => {
    const transform = svgRef.current?.getScreenCTM();
    if (transform) {
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse());
      return {
        x: clamp(point.x * displayToMetricX, 'x'),
        y: clamp(point.y * displayToMetricY, 'y'),
      };
    }
    const rect = svgRef.current.getBoundingClientRect();
    return {
      x: clamp(((event.clientX - rect.left) / rect.width) * displayBounds.width * displayToMetricX, 'x'),
      y: clamp(((event.clientY - rect.top) / rect.height) * displayBounds.height * displayToMetricY, 'y'),
    };
  };
  const pointForInteraction = (event) => {
    const point = pointFromEvent(event);
    return snap ? {
      x: clamp(snapValue(point.x, true, calibration), 'x'),
      y: clamp(snapValue(point.y, true, calibration), 'y'),
    } : point;
  };
  const updateElement = (id, fields) => {
    const nextElements = elements.map((element) => element.id === id ? { ...element, ...fields } : element);
    if (dragRef.current) {
      dragRef.current.moved = true;
      dragRef.current.latestElements = nextElements;
    }
    onChange(nextElements, { recordHistory: false });
  };
  const startDrag = (event, element, mode = 'move') => {
    if (readOnly || activeTool !== 'select') return;
    event.stopPropagation(); event.preventDefault(); onSelect(element.id);
    svgRef.current?.setPointerCapture?.(event.pointerId);
    const control = element.type === 'curved_arrow' ? getSetPieceCurveControlPoint(element) : null;
    dragRef.current = { element, mode, pointerId: event.pointerId, start: pointFromEvent(event), origin: control ? { ...element, controlX: control.x, controlY: control.y } : { ...element }, moved: false, latestElements: elements };
  };
  const move = (event) => {
    if (insertionRef.current) {
      const end = pointForInteraction(event);
      insertionRef.current = { ...insertionRef.current, end };
      setInsertionDraft(insertionRef.current);
      return;
    }
    const drag = dragRef.current;
    if (!drag || readOnly) return;
    const point = pointFromEvent(event);
    const dx = point.x - drag.start.x; const dy = point.y - drag.start.y;
    const x = (value) => snapValue(clamp(Number(value) + dx, 'x'), snap, calibration);
    const y = (value) => snapValue(clamp(Number(value) + dy, 'y'), snap, calibration);
    if (drag.mode === 'start') return updateElement(drag.element.id, { x1: x(drag.origin.x1), y1: y(drag.origin.y1) });
    if (drag.mode === 'end') return updateElement(drag.element.id, { x2: x(drag.origin.x2), y2: y(drag.origin.y2) });
    if (drag.mode === 'control') return updateElement(drag.element.id, { controlX: x(drag.origin.controlX), controlY: y(drag.origin.controlY) });
    if (drag.mode === 'resize') return updateElement(drag.element.id, resizeTrainingBoardZone(drag.origin, dx, dy, bounds));
    if (drag.mode === 'resizeSpace') {
      const local = getTrainingTaskPresetSpaceLocalPoint(drag.origin, point);
      return updateElement(drag.element.id, resizeTrainingTaskPresetSpace(drag.origin, {
        width: local.x - Number(drag.origin.x),
        height: local.y - Number(drag.origin.y),
      }, bounds));
    }
    if (drag.mode.startsWith('spaceDivisionX:') || drag.mode.startsWith('spaceDivisionY:')) {
      const local = getTrainingTaskPresetSpaceLocalPoint(drag.origin, point);
      const axis = drag.mode.startsWith('spaceDivisionX:') ? 'x' : 'y';
      const index = Number(drag.mode.split(':')[1]);
      const dimension = axis === 'x' ? Number(drag.origin.width) : Number(drag.origin.height);
      const origin = axis === 'x' ? Number(drag.origin.x) : Number(drag.origin.y);
      return updateElement(drag.element.id, setTrainingTaskPresetSpaceDivision(
        drag.origin, axis, index, ((axis === 'x' ? local.x : local.y) - origin) / dimension,
      ));
    }
    const anchorX = TRACE_TYPES.has(drag.element.type) ? drag.origin.x1 : drag.origin.x;
    const anchorY = TRACE_TYPES.has(drag.element.type) ? drag.origin.y1 : drag.origin.y;
    const movementDx = snap ? snapValue(Number(anchorX) + dx, true, calibration) - Number(anchorX) : dx;
    const movementDy = snap ? snapValue(Number(anchorY) + dy, true, calibration) - Number(anchorY) : dy;
    return updateElement(drag.element.id, moveTrainingBoardElement(drag.origin, movementDx, movementDy, bounds));
  };
  const stop = (event) => {
    if (insertionRef.current) {
      const insertion = insertionRef.current;
      const end = pointForInteraction(event);
      insertionRef.current = null;
      setInsertionDraft(null);
      if (insertion.pointerId != null && svgRef.current?.hasPointerCapture?.(insertion.pointerId)) svgRef.current.releasePointerCapture(insertion.pointerId);
      onInsert?.(insertion.tool, { start: insertion.start, end });
      return;
    }
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag?.pointerId != null && svgRef.current?.hasPointerCapture?.(drag.pointerId)) svgRef.current.releasePointerCapture(drag.pointerId);
    if (drag?.moved) onChange(drag.latestElements, { recordHistory: true });
  };

  const onBoardPointerDown = (event) => {
    if (readOnly) return;
    if (activeTool === 'select') {
      onSelect('');
      return;
    }
    event.preventDefault();
    const point = pointForInteraction(event);
    if (activeTool === 'measure') {
      onMeasurePoint?.({ kind: 'point', x: point.x, y: point.y });
      return;
    }
    if (!DRAW_TOOLS.has(activeTool)) {
      onInsert?.(activeTool, { point });
      return;
    }
    event.currentTarget.setPointerCapture?.(event.pointerId);
    insertionRef.current = { tool: activeTool, pointerId: event.pointerId, start: point, end: point };
    setInsertionDraft(insertionRef.current);
  };

  const renderElement = (raw) => {
    const element = adaptLegacyTrainingBoardElement(raw);
    const palette = getTrainingBoardColor(element, element.type === 'text' ? 'white' : 'blue');
    // White equipment/traces need contrast on paper; participant colours stay intact.
    const color = monochrome && element.type !== 'participant' && palette.key === 'white'
      ? '#374151' : palette.value;
    const elementPointerDown = preview ? undefined : (event) => {
      if (activeTool === 'measure' && onMeasurePoint && MEASURABLE_ELEMENT_TYPES.has(element.type)) {
        event.stopPropagation(); event.preventDefault();
        onMeasurePoint({ kind: 'element', elementId: raw.id });
      } else startDrag(event, raw);
    };
    if (TRACE_TYPES.has(element.type)) {
      const curved = element.type === 'curved_arrow';
      const control = getSetPieceCurveControlPoint(element);
      const path = curved ? `M${element.x1} ${element.y1} Q${control.x} ${control.y} ${element.x2} ${element.y2}` : `M${element.x1} ${element.y1} L${element.x2} ${element.y2}`;
      const arrow = !['line', 'dashed_line'].includes(element.type);
      const dashed = ['dashed_arrow', 'dashed_line'].includes(element.type) || element.dashed;
      return <g key={element.id} className={readOnly ? '' : 'diagram-draggable'} onPointerDown={elementPointerDown}>{preview ? null : <path d={path} fill="none" stroke="transparent" strokeWidth="3.5" />}<path d={path} fill="none" stroke={color} strokeWidth={preview ? '.72' : '.55'} strokeDasharray={dashed ? '2 1.6' : undefined} markerEnd={arrow ? `url(#${markerId})` : undefined} pointerEvents="none" /></g>;
    }
    if (element.type === 'preset_space') {
      const { vertical, horizontal } = getTrainingTaskSpacePresetLines(element);
      const width = Number(element.width);
      const height = Number(element.height);
      const centerX = Number(element.x) + width / 2;
      const centerY = Number(element.y) + height / 2;
      const metricLabel = metricLabelPlacements.get(element.id);
      return <g key={element.id}>
        <g transform={`rotate(${Number(element.rotation) || 0} ${centerX} ${centerY})`}
          onPointerDown={elementPointerDown} className={readOnly ? '' : 'diagram-draggable'}>
          <rect x={element.x} y={element.y} width={width} height={height} fill="transparent"
            stroke={color} strokeWidth=".42" strokeDasharray={element.borderStyle === 'dashed' ? '2 1.5' : undefined} />
          {vertical.map((segment, index) => <line key={`x-${index}`} x1={Number(element.x) + width * segment.position}
            y1={Number(element.y) + height * segment.start} x2={Number(element.x) + width * segment.position} y2={Number(element.y) + height * segment.end}
            stroke={color} strokeWidth=".36" strokeDasharray={element.borderStyle === 'dashed' ? '2 1.5' : undefined} pointerEvents="none" />)}
          {horizontal.map((segment, index) => <line key={`y-${index}`} x1={Number(element.x) + width * segment.start}
            y1={Number(element.y) + height * segment.position} x2={Number(element.x) + width * segment.end}
            y2={Number(element.y) + height * segment.position} stroke={color} strokeWidth=".36"
            strokeDasharray={element.borderStyle === 'dashed' ? '2 1.5' : undefined} pointerEvents="none" />)}
        </g>
        {metricLabel ? <g pointerEvents="none" aria-label={`Dimensiones del espacio: ${metricLabel.text}`}>
          <rect x={metricLabel.x} y={metricLabel.y} width={metricLabel.width} height={metricLabel.height}
            rx=".65" fill={monochrome ? '#ffffff' : '#071526'} fillOpacity=".94"
            stroke={monochrome ? '#374151' : '#ffffff'} strokeOpacity=".7" strokeWidth=".22" />
          <text x={metricLabel.x + metricLabel.width / 2} y={metricLabel.y + 2.15}
            textAnchor="middle" fontSize="1.65" fontWeight="800"
            fill={monochrome ? '#111827' : '#ffffff'}>{metricLabel.text}</text>
        </g> : null}
        {renderInteractionPanels(element)}
      </g>;
    }
    if (element.type === 'zone') {
      const metricLabel = metricLabelPlacements.get(element.id);
      return <g key={element.id}>
        <g onPointerDown={elementPointerDown} className={readOnly ? '' : 'diagram-draggable'}>
          <rect x={element.x} y={element.y} width={element.width || 22} height={element.height || 12} rx=".8"
            fill={color} fillOpacity={Number(element.opacity) || .18} stroke={color} strokeWidth=".38"
            strokeDasharray={element.borderStyle === 'dashed' ? '2 1.5' : undefined} />
          {element.label ? <text x={Number(element.x) + 1.4} y={Number(element.y) + 3} fontSize="1.8"
            fontWeight="700" fill="#fff" paintOrder="stroke" stroke="#123522" strokeWidth=".35">{element.label}</text> : null}
        </g>
        {metricLabel ? <g pointerEvents="none" aria-label={`Dimensiones de la zona: ${metricLabel.text}`}>
          <rect x={metricLabel.x} y={metricLabel.y} width={metricLabel.width} height={metricLabel.height}
            rx=".65" fill={monochrome ? '#ffffff' : '#071526'} fillOpacity=".94"
            stroke={monochrome ? '#374151' : '#ffffff'} strokeOpacity=".7" strokeWidth=".22" />
          <text x={metricLabel.x + metricLabel.width / 2} y={metricLabel.y + 2.15}
            textAnchor="middle" fontSize="1.65" fontWeight="800"
            fill={monochrome ? '#111827' : '#ffffff'}>{metricLabel.text}</text>
        </g> : null}
        {renderInteractionPanels(element)}
      </g>;
    }
    if (element.type === 'participant') {
      const role = element.role || 'player';
      const resolvedPlayer = element.playerRef ? resolveTrainingTaskPlayerRef(element.playerRef, players) : null;
      const participantLabel = resolvedPlayer?.display.number || element.label || (role === 'goalkeeper' ? 'P' : role === 'neutral' ? 'C' : '');
      const participantTitle = resolvedPlayer ? `${resolvedPlayer.display.name}${resolvedPlayer.unavailable ? ' · no disponible' : ''}` : '';
      if (role === 'coach') return <g key={element.id} onPointerDown={elementPointerDown} className={readOnly ? '' : 'diagram-draggable'}><circle cx={element.x} cy={element.y} r="3.4" fill="transparent" /><rect x={element.x - 2.1} y={element.y - 1.7} width="4.2" height="3.4" rx=".7" fill={color} stroke={monochrome ? '#374151' : 'rgba(255,255,255,.85)'} strokeWidth=".35" pointerEvents="none" /><text x={element.x} y={element.y + .55} textAnchor="middle" fontSize="1.55" fontWeight="900" fill={palette.contrast} pointerEvents="none">{element.label || 'E'}</text></g>;
      const goalkeeper = role === 'goalkeeper';
      return <g key={element.id} onPointerDown={elementPointerDown} className={readOnly ? '' : 'diagram-draggable'}>{participantTitle ? <title>{participantTitle}</title> : null}<circle cx={element.x} cy={element.y} r="3.2" fill="transparent" /><circle cx={element.x} cy={element.y} r="1.52" fill={color} stroke={monochrome ? '#374151' : 'rgba(255,255,255,.9)'} strokeWidth=".34" pointerEvents="none" /><circle cx={element.x} cy={element.y} r="1.9" fill="none" stroke={goalkeeper ? '#fef08a' : 'transparent'} strokeWidth=".32" pointerEvents="none" /><text x={element.x} y={element.y + .43} textAnchor="middle" fontSize="1.32" fontWeight="900" fill={palette.contrast} pointerEvents="none">{participantLabel}</text></g>;
    }
    if (element.type === 'conditional_material') {
      const material = getTrainingConditionalMaterial(element.materialKey);
      const width = Number(element.width) || material?.geometry.width || 10;
      const height = Number(element.height) || material?.geometry.height || 8;
      return <g key={element.id} transform={`rotate(${Number(element.rotation) || 0} ${element.x} ${element.y})`}
        onPointerDown={elementPointerDown} className={readOnly ? '' : 'diagram-draggable'}>
        <rect x={element.x - width / 2} y={element.y - height / 2} width={width} height={height}
          fill="transparent" />
        <TrainingTaskConditionalMaterialGraphic materialKey={element.materialKey} color={color} monochrome={monochrome}
          x={element.x} y={element.y} width={width} height={height} />
      </g>;
    }
    if (['ball', 'cone', 'pole', 'mannequin', 'hoop', 'goal', 'mini_goal', 'block'].includes(element.type)) {
      const goal = ['goal', 'mini_goal'].includes(element.type);
      const hitRadius = element.type === 'pole' ? 3.5 : element.type === 'mannequin' ? 3.2 : 2.8;
      const width = Number(element.width) || (element.type === 'goal' ? 10 : 6);
      const height = Number(element.height) || (element.type === 'goal' ? 4.5 : 3);
      return <g key={element.id} onPointerDown={elementPointerDown} className={readOnly ? '' : 'diagram-draggable'}>{goal ? <rect x={element.x - width / 2 - 1} y={element.y - height / 2 - 1} width={width + 2} height={height + 2} transform={`rotate(${Number(element.rotation) || 0} ${element.x} ${element.y})`} fill="transparent" /> : <circle cx={element.x} cy={element.y} r={hitRadius} fill="transparent" />}<g pointerEvents="none"><Material element={element} color={color} /></g></g>;
    }
    if (element.type === 'text' || element.type === 'text_box') {
      const label = element.label || 'Texto'; const hitWidth = Math.max(6, label.length * 1.7);
      return <g key={element.id} onPointerDown={elementPointerDown} className={readOnly ? '' : 'diagram-draggable'}><rect x={element.x - hitWidth / 2} y={element.y - 3.2} width={hitWidth} height="4.5" fill="transparent" /><text x={element.x} y={element.y} textAnchor="middle" fontSize="3" fontWeight="900" fill={color} paintOrder="stroke" stroke={monochrome ? '#fff' : '#123522'} strokeWidth=".7" pointerEvents="none">{label}</text></g>;
    }
    return null;
  };

  const adaptedSelected = selected ? adaptLegacyTrainingBoardElement(selected) : null;
  const draftPath = insertionDraft && TRACE_TYPES.has(insertionDraft.tool)
    ? `M${insertionDraft.start.x} ${insertionDraft.start.y} L${insertionDraft.end.x} ${insertionDraft.end.y}`
    : '';
  const draftZone = insertionDraft?.tool === 'zone' ? {
    x: Math.min(insertionDraft.start.x, insertionDraft.end.x),
    y: Math.min(insertionDraft.start.y, insertionDraft.end.y),
    width: Math.abs(insertionDraft.end.x - insertionDraft.start.x),
    height: Math.abs(insertionDraft.end.y - insertionDraft.start.y),
  } : null;
  const interactionProps = preview ? {} : { onPointerMove: move, onPointerUp: stop, onPointerCancel: stop, onPointerDown: onBoardPointerDown };
  const visibleMeasurements = [
    ...(calibration?.showMeasurements ? measurements.filter((entry) => entry.visible !== false) : []),
    ...(calibration && temporaryMeasurement ? [temporaryMeasurement] : []),
  ];
  return <svg ref={preview ? null : svgRef} viewBox={`0 0 ${displayBounds.width} ${displayBounds.height}`} preserveAspectRatio={fitViewport ? 'xMidYMid meet' : undefined} role={preview ? undefined : 'img'} aria-label={preview ? undefined : readOnly ? 'Pizarra de entrenamiento' : 'Editor de pizarra de entrenamiento'} aria-hidden={preview ? true : undefined} data-interaction-mode={preview ? 'preview' : readOnly ? 'readonly' : activeTool === 'select' ? 'select' : 'insert'} className={`training-task-diagram-canvas block select-none ${fitViewport === 'all' ? 'h-full max-h-full w-full max-w-full' : fitViewport === 'desktop' ? 'h-auto w-full lg:h-full lg:max-h-full lg:max-w-full' : 'h-auto w-full'} ${preview ? 'pointer-events-none' : activeTool !== 'select' ? 'cursor-crosshair' : ''}`} {...interactionProps}>
    <defs><marker id={markerId} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="2.7" markerHeight="2.7" orient="auto"><path d="M0 0L10 5L0 10Z" fill="context-stroke" /></marker></defs>
    <TrainingPitch pitchType={pitchType} monochrome={monochrome} width={displayBounds.width} height={displayBounds.height} metric={bounds.metric && !legacyHalfDisplay} />
    <g transform={legacyHalfDisplay ? `scale(${displayBounds.width / bounds.width} ${displayBounds.height / bounds.height})` : undefined}>
    {calibration?.showGrid ? <g opacity=".28" pointerEvents="none">
      {Array.from({ length: Math.floor(bounds.width / calibration.gridStepM) + 1 }, (_, index) => index * calibration.gridStepM).map((x) => <line key={`grid-x-${x}`} x1={x} y1="0" x2={x} y2={bounds.height} stroke="#e2e8f0" strokeWidth=".16" />)}
      {Array.from({ length: Math.floor(bounds.height / calibration.gridStepM) + 1 }, (_, index) => index * calibration.gridStepM).map((y) => <line key={`grid-y-${y}`} x1="0" y1={y} x2={bounds.width} y2={y} stroke="#e2e8f0" strokeWidth=".16" />)}
    </g> : null}
    {rendered.map(renderElement)}
    {visibleMeasurements.map((measurement) => { const from = resolveTrainingTaskMeasurementPoint(measurement.from, elements); const to = resolveTrainingTaskMeasurementPoint(measurement.to, elements); const distance = getTrainingTaskMeasurementDistance(measurement, elements); return from && to && distance != null ? <g key={measurement.id} pointerEvents="none"><line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke="#facc15" strokeWidth=".55" strokeDasharray="1.5 1" /><circle cx={from.x} cy={from.y} r=".75" fill="#facc15" /><circle cx={to.x} cy={to.y} r=".75" fill="#facc15" /><text x={(from.x + to.x) / 2} y={(from.y + to.y) / 2 - 1} textAnchor="middle" fontSize="1.9" fontWeight="900" fill="#fff" paintOrder="stroke" stroke="#172033" strokeWidth=".55">{measurement.label || `${distance.toFixed(1)} m`}</text></g> : null; })}
    {draftPath ? <path d={draftPath} fill="none" stroke="#38bdf8" strokeWidth=".8" strokeDasharray="2 1.5" pointerEvents="none" /> : null}
    {draftZone ? <rect {...draftZone} fill="#38bdf8" fillOpacity=".14" stroke="#38bdf8" strokeWidth=".45" strokeDasharray="2 1.5" pointerEvents="none" /> : null}
    {adaptedSelected && !readOnly ? <g className="training-board-selection">
      {TRACE_TYPES.has(adaptedSelected.type) ? <>{(() => { const control = getSetPieceCurveControlPoint(adaptedSelected); return <><TraceHandle x={adaptedSelected.x1} y={adaptedSelected.y1} onPointerDown={(event) => startDrag(event, selected, 'start')} /><TraceHandle x={adaptedSelected.x2} y={adaptedSelected.y2} onPointerDown={(event) => startDrag(event, selected, 'end')} />{adaptedSelected.type === 'curved_arrow' ? <TraceHandle x={control.x} y={control.y} filled onPointerDown={(event) => startDrag(event, selected, 'control')} /> : null}</>; })()}</> : adaptedSelected.type === 'preset_space' ? <g transform={`rotate(${Number(adaptedSelected.rotation) || 0} ${Number(adaptedSelected.x) + Number(adaptedSelected.width) / 2} ${Number(adaptedSelected.y) + Number(adaptedSelected.height) / 2})`}>
        <rect x={adaptedSelected.x - .5} y={adaptedSelected.y - .5} width={Number(adaptedSelected.width) + 1} height={Number(adaptedSelected.height) + 1} fill="none" stroke="#38bdf8" strokeWidth=".45" pointerEvents="none" />
        {getTrainingTaskSpacePresetLines(adaptedSelected).vertical.map((segment, index) => {
          const divisionIndex = getTrainingTaskPresetSpaceDivisions(adaptedSelected).divisionsX.indexOf(segment.position);
          return <circle key={`x-${index}`} cx={Number(adaptedSelected.x) + Number(adaptedSelected.width) * segment.position}
            cy={Number(adaptedSelected.y) + Number(adaptedSelected.height) * (segment.start + segment.end) / 2}
            r="1.1" fill="#fff" stroke="#38bdf8" strokeWidth=".35"
            onPointerDown={(event) => startDrag(event, selected, `spaceDivisionX:${divisionIndex}`)} />;
        })}
        {getTrainingTaskSpacePresetLines(adaptedSelected).horizontal.map((segment, index) => {
          const divisionIndex = getTrainingTaskPresetSpaceDivisions(adaptedSelected).divisionsY.indexOf(segment.position);
          return <circle key={`y-${index}`} cx={Number(adaptedSelected.x) + Number(adaptedSelected.width) * (segment.start + segment.end) / 2}
            cy={Number(adaptedSelected.y) + Number(adaptedSelected.height) * segment.position}
            r="1.1" fill="#fff" stroke="#38bdf8" strokeWidth=".35"
            onPointerDown={(event) => startDrag(event, selected, `spaceDivisionY:${divisionIndex}`)} />;
        })}
        <rect x={Number(adaptedSelected.x) + Number(adaptedSelected.width) - 1.2} y={Number(adaptedSelected.y) + Number(adaptedSelected.height) - 1.2} width="2.4" height="2.4" rx=".4" fill="#fff" stroke="#38bdf8" strokeWidth=".35" onPointerDown={(event) => startDrag(event, selected, 'resizeSpace')} />
      </g> : adaptedSelected.type === 'zone' ? <><rect x={adaptedSelected.x - .45} y={adaptedSelected.y - .45} width={(adaptedSelected.width || 22) + .9} height={(adaptedSelected.height || 12) + .9} rx="1" fill="none" stroke="#38bdf8" strokeWidth=".45" pointerEvents="none" />{[[adaptedSelected.x, adaptedSelected.y], [Number(adaptedSelected.x) + Number(adaptedSelected.width || 22), adaptedSelected.y], [adaptedSelected.x, Number(adaptedSelected.y) + Number(adaptedSelected.height || 12)]].map(([x, y], index) => <rect key={index} x={Number(x) - .8} y={Number(y) - .8} width="1.6" height="1.6" rx=".3" fill="#fff" stroke="#38bdf8" strokeWidth=".3" pointerEvents="none" />)}<rect x={Number(adaptedSelected.x) + Number(adaptedSelected.width || 22) - 1.2} y={Number(adaptedSelected.y) + Number(adaptedSelected.height || 12) - 1.2} width="2.4" height="2.4" rx=".4" fill="#fff" stroke="#38bdf8" strokeWidth=".35" onPointerDown={(event) => startDrag(event, selected, 'resize')} /></> : adaptedSelected.type === 'conditional_material' ? <rect
        x={adaptedSelected.x - (Number(adaptedSelected.width) || 10) / 2 - .45}
        y={adaptedSelected.y - (Number(adaptedSelected.height) || 8) / 2 - .45}
        width={(Number(adaptedSelected.width) || 10) + .9}
        height={(Number(adaptedSelected.height) || 8) + .9}
        transform={`rotate(${Number(adaptedSelected.rotation) || 0} ${adaptedSelected.x} ${adaptedSelected.y})`}
        fill="none" stroke="#38bdf8" strokeWidth=".45" pointerEvents="none" /> : <circle cx={adaptedSelected.x} cy={adaptedSelected.y} r={adaptedSelected.type === 'participant' ? '2.65' : '3.2'} fill="none" stroke="#38bdf8" strokeWidth=".45" pointerEvents="none" />}
    </g> : null}
    </g>
  </svg>;
}
