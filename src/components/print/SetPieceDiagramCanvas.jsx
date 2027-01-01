import { useId, useMemo, useRef, useState } from 'react';
import DiagramCanvasSurface from '../diagram/DiagramCanvasSurface';
import { getPlayerDisplayName } from '../../utils/playerDisplayName';
import { resolveLegacySetPiecePitchType } from '../../utils/diagramScene';
import {
  normalizeSetPieceDimensionValue,
  normalizeSetPieceElementDimensions,
} from '../../utils/setPieceElementDimensions';
import {
  ensureSetPieceCurveGeometry,
  getSetPieceCurveControlPoint,
  getSetPieceElementInteraction,
} from '../../utils/setPieceEditorInteractions';
import {
  getDrawableSetPieceElements,
  getSetPieceRoleAbbreviation,
  isSetPiecePrimaryFinisher,
  optimizeSetPieceElementsForPrint,
} from '../../utils/setPieceProfessional';
import { sortSetPieceElementsForRender } from '../../utils/setPieceRenderLayout';

const clamp = (value, min = 0, max = 100) => Math.max(min, Math.min(max, value));
const snapValue = (value, enabled) => (enabled ? Math.round(value / 4) * 4 : value);
const isArrow = (element) => ['arrow', 'dashed_arrow', 'curved_arrow', 'double_arrow'].includes(element?.type);
const isResizableBox = (element) => ['zone', 'block', 'text_box'].includes(element?.type);

export const SET_PIECE_CANVAS_TOKENS = Object.freeze({
  editor: Object.freeze({
    playerRadius: 2.1,
    selectedPlayerRadius: 2.4,
    responsibilityRadius: 2.85,
    ballRadius: 1.8,
    blockRadius: 1.7,
    arrowWidth: 0.55,
    dorsalSize: 1.9,
    abbreviationSize: 1.55,
    stepRadius: 1.4,
    stepSize: 1.35,
    roleSize: 1.2,
    annotationSize: 2.8,
    zoneSize: 2.35,
  }),
  abp: Object.freeze({
    playerRadius: 1.75,
    selectedPlayerRadius: 2.05,
    responsibilityRadius: 2.4,
    ballRadius: 1.5,
    blockRadius: 1.35,
    arrowWidth: 0.48,
    dorsalSize: 1.6,
    abbreviationSize: 1.35,
    stepRadius: 1.22,
    stepSize: 1.2,
    roleSize: 1.05,
    annotationSize: 2.55,
    zoneSize: 2.1,
  }),
  thumbnail: Object.freeze({
    playerRadius: 1.45,
    selectedPlayerRadius: 1.45,
    responsibilityRadius: 1.9,
    ballRadius: 1.2,
    blockRadius: 1.15,
    arrowWidth: 0.42,
    dorsalSize: 1.35,
    abbreviationSize: 1.2,
    stepRadius: 1,
    stepSize: 1,
    roleSize: 0.95,
    annotationSize: 2.1,
    zoneSize: 1.85,
  }),
  print: Object.freeze({
    playerRadius: 1.65,
    selectedPlayerRadius: 1.65,
    responsibilityRadius: 2.2,
    ballRadius: 1.35,
    blockRadius: 1.25,
    arrowWidth: 0.46,
    dorsalSize: 1.65,
    abbreviationSize: 1.85,
    stepRadius: 1.2,
    stepSize: 1.25,
    roleSize: 1.05,
    annotationSize: 2.3,
    zoneSize: 2,
  }),
});

const getPoint = (event, svg) => {
  const matrix = svg?.getScreenCTM?.();
  if (svg?.createSVGPoint && matrix) {
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const local = point.matrixTransform(matrix.inverse());
    return { x: clamp(local.x), y: clamp(local.y, 0, 72) };
  }
  const rect = svg.getBoundingClientRect();
  return {
    x: clamp(((event.clientX - rect.left) / rect.width) * 100),
    y: clamp(((event.clientY - rect.top) / rect.height) * 72, 0, 72),
  };
};

const getPlayerName = (element, playersById) => {
  const player = playersById.get(element.player_id);
  return player ? getPlayerDisplayName(player) : element.name || '';
};

const splitLines = (value) => String(value || '').split('\n').slice(0, 12);
const fitTextLines = (value, width, fontSize) => String(value || '').split('\n').flatMap((raw) => {
  const words = raw.split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const maxChars = Math.max(8, Math.floor(Number(width || 30) / Math.max(0.8, Number(fontSize || 2.8) * 0.58)));
  const lines = [];
  let current = '';
  words.forEach((word) => {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length > maxChars && current) { lines.push(current); current = word; } else current = candidate;
  });
  if (current) lines.push(current);
  return lines.slice(0, 12);
});
const compactDiagramLabel = (value, max = 14) => {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  const parts = text.split(' ').filter(Boolean);
  const compact = parts.length > 1 ? `${parts[0][0]}. ${parts.slice(-1)[0]}` : text;
  return compact.length <= max ? compact : `${compact.slice(0, Math.max(3, max - 1))}.`;
};

const BallIcon = ({ x, y, selected, radius }) => (
  <g>
    {selected ? <circle cx={x} cy={y} r={radius + 1.05} fill="none" stroke="#3DD9FF" strokeWidth="0.75" opacity="0.8" /> : null}
    <circle cx={x} cy={y} r={selected ? radius + 0.35 : radius} fill="white" stroke="currentColor" strokeWidth="0.65" />
    <path d={`M${x} ${y - radius * 0.45}l${radius * 0.45} ${radius * 0.32}-.17 ${radius * 0.52}h-${radius * 0.56}l-.17-${radius * 0.52}Z`} fill="currentColor" />
    {[270, 342, 54, 126, 198].map((angle) => {
      const radians = (angle * Math.PI) / 180;
      const x2 = x + Math.cos(radians) * radius * 0.86;
      const y2 = y + Math.sin(radians) * radius * 0.86;
      return <line key={angle} x1={x} y1={y} x2={x2} y2={y2} stroke="currentColor" strokeWidth="0.28" />;
    })}
  </g>
);

export default function SetPieceDiagramCanvas({ elements = [], selectedId, onSelect, onChange, onDoubleClickElement, readOnly = false, players = [], snap = false, fullField = false, printOptimized = false, optimizeLabels = false, preparedForPrint = false, visibleLayers = {}, identityConvention = 'default', renderMode = 'default', ariaLabel = '', manualOwnDorsals = false, manualNameMode = false }) {
  const markerScope = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const arrowMarkerId = `diagram-arrow-${markerScope}`;
  const arrowStartMarkerId = `diagram-arrow-start-${markerScope}`;
  const svgRef = useRef(null);
  const [drag, setDrag] = useState(null);
  const playersById = useMemo(() => new Map(players.map((player) => [player.id, player])), [players]);
  const normalizedVisibleLayers = useMemo(() => ({
    dorsals: visibleLayers?.dorsals ?? visibleLayers?.numbers ?? true,
    abbreviations: visibleLayers?.abbreviations ?? true,
    roles: visibleLayers?.roles ?? true,
    chronology: visibleLayers?.chronology ?? true,
    zones: visibleLayers?.zones ?? true,
    texts: visibleLayers?.texts ?? true,
  }), [visibleLayers]);
  const renderedElements = useMemo(() => {
    const baseElements = (printOptimized || optimizeLabels) && !preparedForPrint
      ? optimizeSetPieceElementsForPrint(elements, players)
      : getDrawableSetPieceElements(elements);
    const visibleElements = baseElements.filter((element) => {
      if (!normalizedVisibleLayers.zones && element.type === 'zone') return false;
      if (!normalizedVisibleLayers.texts && ['text', 'text_box'].includes(element.type)) return false;
      return true;
    });
    const usesAbpLayerOrder = printOptimized || renderMode === 'abp' || renderMode === 'thumbnail';
    return usesAbpLayerOrder ? sortSetPieceElementsForRender(visibleElements) : visibleElements;
  }, [elements, players, printOptimized, optimizeLabels, preparedForPrint, normalizedVisibleLayers, renderMode]);
  const tokenMode = printOptimized ? 'print' : renderMode === 'abp' || renderMode === 'thumbnail' ? renderMode : 'editor';
  const tokens = SET_PIECE_CANVAS_TOKENS[tokenMode];
  const usesMatchPlanIdentity = identityConvention === 'match-plan';
  const usesOptimizedLabels = printOptimized || optimizeLabels;

  const updateElement = (id, fields) => {
    onChange(elements.map((element) => (element.id === id ? { ...element, ...fields } : element)));
  };

  const handlePointerMove = (event) => {
    if (!drag || readOnly || !svgRef.current) return;
    const point = getPoint(event, svgRef.current);
    const dx = point.x - drag.start.x;
    const dy = point.y - drag.start.y;

    if (drag.mode === 'arrow-start') {
      updateElement(drag.element.id, { x1: snapValue(clamp(drag.origin.x1 + dx), snap), y1: snapValue(clamp(drag.origin.y1 + dy, 0, 72), snap) });
      return;
    }
    if (drag.mode === 'arrow-end') {
      updateElement(drag.element.id, { x2: snapValue(clamp(drag.origin.x2 + dx), snap), y2: snapValue(clamp(drag.origin.y2 + dy, 0, 72), snap) });
      return;
    }
    if (drag.mode === 'curve-control' && drag.element.type === 'curved_arrow') {
      updateElement(drag.element.id, {
        controlX: clamp(drag.origin.controlX + dx, 0, 100),
        controlY: clamp(drag.origin.controlY + dy, 0, 72),
      });
      return;
    }
    if (drag.mode === 'resize' && drag.element.type === 'block') {
      updateElement(drag.element.id, {
        width: normalizeSetPieceDimensionValue(
          drag.origin,
          'width',
          snapValue((drag.origin.width || 8) + dx, snap),
          drag.origin.width
        ),
      });
      return;
    }
    if (drag.mode === 'resize') {
      updateElement(drag.element.id, {
        width: normalizeSetPieceDimensionValue(
          drag.origin,
          'width',
          snapValue((drag.origin.width || 18) + dx, snap),
          drag.origin.width
        ),
        height: normalizeSetPieceDimensionValue(
          drag.origin,
          'height',
          snapValue((drag.origin.height || 10) + dy, snap),
          drag.origin.height
        ),
      });
      return;
    }
    if (isArrow(drag.element)) {
      const fields = {
        x1: snapValue(clamp(drag.origin.x1 + dx), snap),
        y1: snapValue(clamp(drag.origin.y1 + dy, 0, 72), snap),
        x2: snapValue(clamp(drag.origin.x2 + dx), snap),
        y2: snapValue(clamp(drag.origin.y2 + dy, 0, 72), snap),
      };
      if (drag.element.type === 'curved_arrow') {
        fields.controlX = snapValue(clamp(drag.origin.controlX + dx), snap);
        fields.controlY = snapValue(clamp(drag.origin.controlY + dy, 0, 72), snap);
      }
      updateElement(drag.element.id, fields);
      return;
    }
    updateElement(drag.element.id, {
      x: snapValue(clamp(drag.origin.x + dx), snap),
      y: snapValue(clamp(drag.origin.y + dy, 0, 72), snap),
    });
  };

  const startDrag = (event, element, mode = 'move') => {
    const interaction = getSetPieceElementInteraction({ readOnly, locked: element.locked });
    if (!interaction.selectable) return;
    event.stopPropagation();
    onSelect(element.id);
    if (!interaction.draggable) return;
    event.preventDefault();
    const point = getPoint(event, svgRef.current);
    svgRef.current?.focus?.({ preventScroll: true });
    svgRef.current?.setPointerCapture?.(event.pointerId);
    setDrag({
      element,
      mode,
      start: point,
      origin: element.type === 'curved_arrow' ? ensureSetPieceCurveGeometry(element) : { ...element },
    });
  };

  const stopDrag = (event) => {
    if (svgRef.current?.hasPointerCapture?.(event?.pointerId)) {
      svgRef.current.releasePointerCapture?.(event.pointerId);
    }
    setDrag(null);
  };

  const draggableClassName = (element) => (
    !readOnly && !element.locked ? 'diagram-draggable' : ''
  );

  const moveCurveControlWithKeyboard = (event, element) => {
    const offsets = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    if (!offsets[event.key] || readOnly || element.locked) return;
    event.preventDefault();
    event.stopPropagation();
    const step = event.shiftKey ? 4 : 1;
    const controlPoint = getSetPieceCurveControlPoint(element);
    updateElement(element.id, {
      controlX: clamp(controlPoint.x + offsets[event.key][0] * step),
      controlY: clamp(controlPoint.y + offsets[event.key][1] * step, 0, 72),
    });
  };

  const moveElementWithKeyboard = (event) => {
    if (readOnly || !selectedId || event.target !== svgRef.current) return;
    const offsets = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const offset = offsets[event.key];
    if (!offset) return;
    const element = elements.find((item) => item.id === selectedId);
    if (!element || element.locked || element.type === 'tactical_meta') return;
    event.preventDefault();
    event.stopPropagation();
    const step = event.shiftKey ? 4 : 1;
    const moveX = (value) => snapValue(clamp(Number(value || 0) + offset[0] * step), snap);
    const moveY = (value) => snapValue(clamp(Number(value || 0) + offset[1] * step, 0, 72), snap);
    if (isArrow(element)) {
      const fields = { x1: moveX(element.x1), y1: moveY(element.y1), x2: moveX(element.x2), y2: moveY(element.y2) };
      if (element.type === 'curved_arrow') {
        const curve = ensureSetPieceCurveGeometry(element);
        fields.controlX = moveX(curve.controlX);
        fields.controlY = moveY(curve.controlY);
      }
      updateElement(element.id, fields);
      return;
    }
    updateElement(element.id, { x: moveX(element.x), y: moveY(element.y) });
  };

  const elementsForRender = drag
    ? [...renderedElements.filter((element) => element.id !== drag.element.id),
      renderedElements.find((element) => element.id === drag.element.id)].filter(Boolean)
    : renderedElements;

  return (
    <DiagramCanvasSurface
      ref={svgRef}
      className={`set-piece-diagram-canvas ${readOnly ? 'set-piece-diagram-preview-canvas' : 'set-piece-diagram-editor-canvas'}`}
      renderMode={tokenMode}
      pitchType={resolveLegacySetPiecePitchType(fullField)}
      overflow={printOptimized ? 'visible' : undefined}
      aria-label={ariaLabel || (readOnly ? 'Diagrama táctico ABP' : 'Editor táctico ABP')}
      data-interaction-mode={readOnly ? 'readonly' : 'navigate'}
      tabIndex={readOnly ? undefined : 0}
      onKeyDown={moveElementWithKeyboard}
      onPointerMove={handlePointerMove}
      onPointerUp={stopDrag}
      onPointerCancel={stopDrag}
      onLostPointerCapture={stopDrag}
      onPointerDown={() => !readOnly && onSelect('')}
    >
      <defs>
        <marker id={arrowMarkerId} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="3.6" markerHeight="3.6" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
        </marker>
        <marker id={arrowStartMarkerId} viewBox="0 0 10 10" refX="2" refY="5" markerWidth="3.6" markerHeight="3.6" orient="auto-start-reverse">
          <path d="M 10 0 L 0 5 L 10 10 z" fill="currentColor" />
        </marker>
      </defs>
      {elementsForRender.map((element) => {
        const selected = selectedId === element.id;
        const renderedElement = normalizeSetPieceElementDimensions(element);
        if (isArrow(element)) {
          const dashed = element.type === 'dashed_arrow' || element.dashed;
          const curved = element.type === 'curved_arrow';
          const double = element.type === 'double_arrow';
          const controlPoint = getSetPieceCurveControlPoint(element);
          const path = curved ? `M${element.x1} ${element.y1} Q${controlPoint.x} ${controlPoint.y} ${element.x2} ${element.y2}` : `M${element.x1} ${element.y1} L${element.x2} ${element.y2}`;
          return (
            <g key={element.id} onPointerDown={(event) => startDrag(event, element)} onDoubleClick={() => element.type === 'text_box' && onDoubleClickElement?.(element.id)} className={draggableClassName(element)}>
              {selected && !readOnly ? <path d={path} fill="none" stroke="#3DD9FF" strokeWidth={tokens.arrowWidth + 1.25} strokeDasharray={dashed ? '2.2 1.8' : ''} opacity="0.38" /> : null}
              <path d={path} fill="none" stroke="currentColor" strokeWidth={selected ? tokens.arrowWidth + 0.28 : tokens.arrowWidth} strokeDasharray={dashed ? '2.2 1.8' : ''} markerEnd={`url(#${arrowMarkerId})`} markerStart={double ? `url(#${arrowStartMarkerId})` : undefined} />
              {selected && !readOnly ? (
                <>
                  <circle cx={element.x1} cy={element.y1} r="2" fill="white" stroke="currentColor" strokeWidth="0.7" onPointerDown={(event) => startDrag(event, element, 'arrow-start')} />
                  <circle cx={element.x2} cy={element.y2} r="2" fill="white" stroke="currentColor" strokeWidth="0.7" onPointerDown={(event) => startDrag(event, element, 'arrow-end')} />
                  {curved ? (
                    <g
                      tabIndex="0"
                      role="button"
                      aria-label="Mover punto de control de la flecha curva"
                      onKeyDown={(event) => moveCurveControlWithKeyboard(event, element)}
                      onPointerDown={(event) => startDrag(event, element, 'curve-control')}
                      className="set-piece-curve-control"
                    >
                      <circle cx={controlPoint.x} cy={controlPoint.y} r="4.2" fill="transparent" stroke="none" />
                      <circle cx={controlPoint.x} cy={controlPoint.y} r="1.8" fill="#3DD9FF" stroke="white" strokeWidth="0.55" />
                    </g>
                  ) : null}
                </>
              ) : null}
            </g>
          );
        }
        if (element.type === 'block') {
          const radius = tokens.blockRadius;
          return (
            <g key={element.id} onPointerDown={(event) => startDrag(event, element)} onDoubleClick={() => element.type === 'text_box' && onDoubleClickElement?.(element.id)} className={draggableClassName(element)}>
              {selected && !readOnly ? <circle cx={element.x} cy={element.y} r={radius + 1.05} fill="none" stroke="#3DD9FF" strokeWidth="0.75" opacity="0.8" /> : null}
              <circle cx={element.x} cy={element.y} r={radius} fill="white" stroke="currentColor" strokeWidth={selected ? 0.85 : 0.62} />
              <path d={`M${element.x - radius * 0.58} ${element.y - radius * 0.58}L${element.x + radius * 0.58} ${element.y + radius * 0.58}M${element.x + radius * 0.58} ${element.y - radius * 0.58}L${element.x - radius * 0.58} ${element.y + radius * 0.58}`} stroke="currentColor" strokeWidth="0.48" strokeLinecap="round" />
              {selected && !readOnly ? (
                <rect x={element.x + radius - 1.5} y={element.y + radius - 1.5} width="3.5" height="3.5" fill="white" stroke="currentColor" strokeWidth="0.7" onPointerDown={(event) => startDrag(event, element, 'resize')} />
              ) : null}
            </g>
          );
        }
        if (isResizableBox(element)) {
          const width = renderedElement.width || (element.type === 'text_box' ? 30 : 18);
          const height = renderedElement.height || (element.type === 'text_box' ? 18 : 10);
          const labelX = Number(element.x || 0) + 2;
          const labelY = Number(element.y || 0) + 4;
          const lines = fitTextLines(element.label || (element.type === 'block' ? 'BLOQUEO' : ''), width, element.fontSize || tokens.annotationSize)
            .map((line) => (readOnly ? compactDiagramLabel(line, element.type === 'text_box' ? 24 : 18) : line));
          return (
            <g key={element.id} onPointerDown={(event) => startDrag(event, element)} className={draggableClassName(element)}>
              {selected && !readOnly ? <rect x={Number(element.x) - 0.9} y={Number(element.y) - 0.9} width={width + 1.8} height={height + 1.8} rx="1" fill="none" stroke="#3DD9FF" strokeWidth="0.7" opacity="0.82" /> : null}
              <rect x={element.x} y={element.y} width={width} height={height} rx={element.type === 'text_box' ? Number(element.borderRadius || 0) : 0} fill={element.type === 'text_box' && element.background === 'transparent' ? 'transparent' : (element.backgroundColor || 'white')} fillOpacity={element.type === 'text_box' ? Number(element.backgroundOpacity ?? 1) : 1} stroke={element.type === 'text_box' && element.borderStyle === 'none' ? 'none' : (element.type === 'text_box' ? (element.borderColor || 'currentColor') : 'currentColor')} strokeWidth={element.type === 'text_box' ? Number(element.borderWidth ?? (selected ? 1.2 : 0.85)) : (selected ? 1.2 : 0.85)} strokeDasharray={element.type === 'zone' ? '3 2' : ''} />
              {lines.map((line, index) => (
                <text key={`${element.id}-${index}`} x={element.textAlign === 'center' ? element.x + width / 2 : element.textAlign === 'right' ? element.x + width - Number(element.padding ?? 2) : labelX + Number(element.padding ?? 2)} y={element.type === 'text_box' ? element.y + (element.verticalAlign === 'bottom' ? height - Number(element.padding ?? 2) - (lines.length - index - 1) * Number(element.fontSize || tokens.annotationSize) * 1.35 : element.verticalAlign === 'middle' ? height / 2 + (index - (lines.length - 1) / 2) * Number(element.fontSize || tokens.annotationSize) * 1.35 : Number(element.padding ?? 2) + Number(element.fontSize || tokens.annotationSize) + index * Number(element.fontSize || tokens.annotationSize) * 1.35) : labelY + index * 3.3} textAnchor={element.textAlign === 'center' ? 'middle' : element.textAlign === 'right' ? 'end' : 'start'} direction={element.direction || 'ltr'} unicodeBidi="plaintext" fontSize={element.type === 'text_box' ? Number(element.fontSize || tokens.annotationSize) : tokens.zoneSize} fontWeight={element.type === 'text_box' && element.bold === false ? '400' : index === 0 ? '900' : '700'} fill={element.type === 'text_box' ? (element.color || 'currentColor') : 'currentColor'} paintOrder="stroke" stroke={element.type === 'text_box' && element.background === 'transparent' ? 'none' : 'white'} strokeWidth="0">
                  {line}
                </text>
              ))}
              {selected && !readOnly ? (
                <rect x={(element.x || 0) + width - 2} y={(element.y || 0) + height - 2} width="4" height="4" fill="white" stroke="currentColor" strokeWidth="0.7" onPointerDown={(event) => startDrag(event, element, 'resize')} />
              ) : null}
            </g>
          );
        }
        if (element.type === 'ball') {
          return (
            <g key={element.id} onPointerDown={(event) => startDrag(event, element)} className={draggableClassName(element)}>
              <BallIcon x={element.x} y={element.y} selected={selected} radius={tokens.ballRadius} />
            </g>
          );
        }
        if (element.type === 'text') {
          const labelX = Number(element.x || 0);
          const labelY = Number(element.y || 0);
          const fontSize = Number(element.fontSize) > 0 ? Number(element.fontSize) : tokens.annotationSize;
          const textAnchor = element.textAlign === 'left' ? 'start' : element.textAlign === 'right' ? 'end' : 'middle';
          const initialLines = splitLines(element.label || 'Texto');
          const lineWidth = Math.max(...initialLines.map((line) => String(line).length), 1) * fontSize * 0.58;
          const boxWidth = Number(renderedElement.width) > 0 ? Number(renderedElement.width) : lineWidth + 3;
          const boxHeight = Number(renderedElement.height) > 0 ? Number(renderedElement.height) : lines.length * fontSize * 1.35 + 2.5;
          const lines = fitTextLines(element.label || 'Texto', boxWidth - Number(element.padding ?? 2) * 2, fontSize);
          const boxX = textAnchor === 'start' ? labelX - 1 : textAnchor === 'end' ? labelX - boxWidth + 1 : labelX - boxWidth / 2;
          const boxY = labelY - fontSize - 1;
          return (
            <g key={element.id} onPointerDown={(event) => startDrag(event, element)} onDoubleClick={() => onDoubleClickElement?.(element.id)} className={draggableClassName(element)}>
              {selected && !readOnly ? <circle cx={labelX} cy={labelY - 0.9} r="4.4" fill="#3DD9FF" opacity="0.16" stroke="#3DD9FF" strokeWidth="0.55" /> : null}
              {element.background !== 'transparent' || element.borderStyle === 'solid' ? <rect x={boxX} y={boxY} width={boxWidth} height={boxHeight} rx={Number(element.borderRadius || 0)} fill={element.background !== 'transparent' ? (element.backgroundColor || '#ffffff') : 'transparent'} fillOpacity={Number(element.backgroundOpacity ?? 1)} stroke={element.borderStyle === 'solid' ? (element.borderColor || '#111827') : 'none'} strokeWidth={Number(element.borderWidth ?? 0.45)} /> : null}
              {lines.map((line, index) => <text key={`${element.id}-${index}`} x={labelX} y={labelY + index * fontSize * 1.35} textAnchor={textAnchor} direction={element.direction || 'ltr'} unicodeBidi="plaintext" fontSize={selected ? fontSize + 0.35 : fontSize} fontWeight={element.bold === false ? '400' : '900'} fill={element.color || 'currentColor'} paintOrder="stroke" stroke={element.background === 'transparent' ? 'white' : 'none'} strokeWidth={element.background === 'transparent' && printOptimized ? '0.7' : '0.45'}>{line}</text>)}
              {selected && !readOnly ? <rect x={boxX + boxWidth - 2} y={boxY + boxHeight - 2} width="4" height="4" fill="white" stroke="currentColor" strokeWidth="0.7" onPointerDown={(event) => startDrag(event, element, 'resize')} /> : null}
            </g>
          );
        }
        const isOpponent = element.type === 'opponent';
        const manualOwn = manualOwnDorsals && element.type === 'player';
        const manualRival = manualOwnDorsals && isOpponent;
        // Manual mode changes only the paint (white fill + black outline). Keep
        // the exterior diameter identical to the normal token, compensating for
        // the thicker manual outline instead of changing its coordinates.
        const manualRadius = Math.max(0.5, tokens.playerRadius - ((0.85 - 0.55) / 2));
        const sourceName = element.printName || getPlayerName(element, playersById);
        const name = printOptimized ? String(sourceName || '').trim() : compactDiagramLabel(sourceName, 18);
        const labelX = Number.isFinite(Number(element.printLabelX)) ? Number(element.printLabelX) : Number(element.x || 0) + Number(element.printLabelOffsetX || 0);
        const labelY = Number.isFinite(Number(element.printLabelY)) ? Number(element.printLabelY) : Number(element.y || 0) + 5.2 + Number(element.printLabelOffsetY || 0);
        const role = Array.isArray(element.roles) ? element.roles[0] : '';
        const primaryFinisher = isSetPiecePrimaryFinisher(element);
        const roleCode = getSetPieceRoleAbbreviation(role) || String(role || '').split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase();
        const showDorsal = normalizedVisibleLayers.dorsals;
        const showAbbreviation = normalizedVisibleLayers.abbreviations;
        const showRoleCode = !manualOwn && normalizedVisibleLayers.roles && roleCode;
        const showSequenceNumber = normalizedVisibleLayers.chronology && Number(element.sequenceOrder) > 0;
        const matchPlanIdentity = compactDiagramLabel(role || sourceName || element.label, 4).toUpperCase();
        const interiorIdentity = usesMatchPlanIdentity
          ? (showAbbreviation ? matchPlanIdentity : (showDorsal ? String(element.label || '') : ''))
          : (showDorsal ? String(element.label || '') : '');
        const participantFill = usesMatchPlanIdentity ? (isOpponent ? '#111827' : '#ffffff') : (isOpponent ? 'white' : 'currentColor');
        const participantText = usesMatchPlanIdentity ? (isOpponent ? '#ffffff' : '#111827') : (isOpponent ? 'currentColor' : 'white');
        return (
          <g key={element.id} data-participant-side={isOpponent ? 'rival' : 'own'} onPointerDown={(event) => startDrag(event, element)} className={draggableClassName(element)}>
            {!manualOwn && !usesMatchPlanIdentity && usesOptimizedLabels && showAbbreviation && element.printLabelLeader ? (
              <line x1={element.x} y1={element.y} x2={labelX} y2={labelY - 1.2} stroke="currentColor" strokeWidth="0.24" opacity="0.58" />
            ) : null}
            {selected && !readOnly ? (
              <>
                <circle cx={element.x} cy={element.y} r={tokens.selectedPlayerRadius + 0.95} fill="none" stroke="#3DD9FF" strokeWidth="0.9" opacity="0.72" />
                <circle cx={element.x} cy={element.y} r={tokens.selectedPlayerRadius + 1.3} fill="none" stroke="white" strokeWidth="0.26" opacity="0.95" />
              </>
            ) : null}
            <circle className="set-piece-participant-marker" data-manual-dorsal={manualOwn ? 'true' : undefined} cx={element.x} cy={element.y} r={manualOwn ? manualRadius : selected ? tokens.selectedPlayerRadius : tokens.playerRadius} fill={manualOwn ? '#fff' : manualRival ? '#111827' : participantFill} stroke={manualOwn || manualRival ? '#000' : usesMatchPlanIdentity ? '#111827' : 'currentColor'} strokeWidth={manualOwn ? '0.85' : usesMatchPlanIdentity || manualRival ? '0.68' : '0.55'} />
            {manualNameMode && manualOwn ? <line className="set-piece-manual-name-line" x1={Number(element.x) - 3.2} x2={Number(element.x) + 3.2} y1={Number(element.y) + manualRadius + 1.8} y2={Number(element.y) + manualRadius + 1.8} stroke="#000" strokeWidth="0.45" strokeLinecap="round" /> : null}
            {element.primaryResponsibility ? <circle className="set-piece-primary-responsibility-ring" cx={element.x} cy={element.y} r={manualOwn ? manualRadius + 0.65 : tokens.responsibilityRadius} fill="none" stroke="currentColor" strokeWidth="0.48" /> : null}
            {preparedForPrint && primaryFinisher ? <circle className="set-piece-primary-finisher-ring" cx={element.x} cy={element.y} r={manualOwn ? manualRadius + 1.15 : tokens.responsibilityRadius + 0.72} fill="none" stroke="currentColor" strokeWidth="0.32" /> : null}
            {!manualOwn && <text className="set-piece-participant-identity" x={element.x} y={element.y + (usesMatchPlanIdentity ? 0.12 : tokens.dorsalSize * 0.34)} textAnchor="middle" dominantBaseline="middle" fontSize={usesMatchPlanIdentity ? (printOptimized ? 1.55 : 1.45) : tokens.dorsalSize} fontWeight="900" fill={manualRival ? '#fff' : participantText} stroke="none">
              {interiorIdentity}
            </text>}
            {!manualOwn && !usesMatchPlanIdentity && name && showAbbreviation ? (
              <text x={labelX} y={labelY} textAnchor="middle" dominantBaseline="middle" fontSize={tokens.abbreviationSize} fontWeight="900" fill="currentColor" paintOrder="stroke" stroke="white" strokeWidth={printOptimized ? '0.75' : '0.45'}>
                {name.toUpperCase()}
              </text>
            ) : null}
            {showSequenceNumber ? (
              <g>
                <circle cx={Number(element.x) + 4.1} cy={Number(element.y) - 4.1} r={tokens.stepRadius} fill="currentColor" stroke="white" strokeWidth="0.42" />
                <text x={Number(element.x) + 4.1} y={Number(element.y) - 4.1 + tokens.stepSize * 0.34} textAnchor="middle" fontSize={tokens.stepSize} fontWeight="900" fill="white">{Number(element.sequenceOrder)}</text>
              </g>
            ) : null}
            {showRoleCode ? (
              <text x={Number(element.x) - 4.1} y={Number(element.y) - 3.8} textAnchor="middle" fontSize={tokens.roleSize} fontWeight="900" fill="currentColor" paintOrder="stroke" stroke="white" strokeWidth="0.55">{roleCode}</text>
            ) : null}
            {element.locked && !readOnly ? <text x={element.x + 4.2} y={element.y - 3.5} fontSize="2.6" fontWeight="900">L</text> : null}
          </g>
        );
      })}
    </DiagramCanvasSurface>
  );
}
