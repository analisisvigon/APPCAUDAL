import { createDiagramElementId } from './diagramEditorState.js';

export const TRAINING_BOARD_PALETTE = Object.freeze({
  blue: Object.freeze({ key: 'blue', label: 'Azul', value: '#2563eb', contrast: '#ffffff' }),
  red: Object.freeze({ key: 'red', label: 'Rojo', value: '#dc2626', contrast: '#ffffff' }),
  yellow: Object.freeze({ key: 'yellow', label: 'Amarillo', value: '#facc15', contrast: '#172033' }),
  green: Object.freeze({ key: 'green', label: 'Verde', value: '#16a34a', contrast: '#ffffff' }),
  orange: Object.freeze({ key: 'orange', label: 'Naranja', value: '#f97316', contrast: '#172033' }),
  purple: Object.freeze({ key: 'purple', label: 'Morado', value: '#9333ea', contrast: '#ffffff' }),
  white: Object.freeze({ key: 'white', label: 'Blanco', value: '#f8fafc', contrast: '#172033' }),
  black: Object.freeze({ key: 'black', label: 'Negro', value: '#111827', contrast: '#ffffff' }),
});

export const TRAINING_BOARD_TEAM_OPTIONS = Object.freeze([
  { key: 'team-1', label: 'Equipo 1', colorKey: 'blue' },
  { key: 'team-2', label: 'Equipo 2', colorKey: 'red' },
  { key: 'team-3', label: 'Equipo 3', colorKey: 'yellow' },
]);

export const TRAINING_BOARD_TOOL_GROUPS = Object.freeze([
  { key: 'participants', label: 'Participantes', tools: [
    ['team-1', 'Equipo 1'], ['team-2', 'Equipo 2'], ['team-3', 'Equipo 3'],
    ['neutral', 'Comodin'], ['goalkeeper', 'Portero'], ['coach', 'Entrenador'],
  ] },
  { key: 'material', label: 'Material', tools: [
    ['ball', 'Balon'], ['cone', 'Cono'], ['pole', 'Pica'], ['mannequin', 'Maniqui'],
    ['hoop', 'Aro'], ['goal', 'Porteria'], ['mini_goal', 'Miniporteria'],
  ] },
  { key: 'drawing', label: 'Dibujo', tools: [
    ['arrow', 'Flecha'], ['curved_arrow', 'Curva'], ['curved_dashed_arrow', 'Curva discontinua'], ['dashed_arrow', 'Discontinua'],
    ['line', 'Linea'], ['dashed_line', 'Linea discontinua'], ['zone', 'Zona'], ['text', 'Texto'],
  ] },
]);

const spacePreset = (key, label, divisionsX = [], divisionsY = [], excludedCells = []) => Object.freeze({
  key,
  label,
  divisionsX: Object.freeze(divisionsX),
  divisionsY: Object.freeze(divisionsY),
  excludedCells: Object.freeze(excludedCells),
});

export const TRAINING_TASK_SPACE_PRESETS = Object.freeze([
  spacePreset('rectangle', 'Rectángulo simple'),
  spacePreset('vertical_2', 'Dos zonas verticales', [.5]),
  spacePreset('vertical_3', 'Tres zonas verticales', [1 / 3, 2 / 3]),
  spacePreset('vertical_4', 'Cuatro zonas verticales', [.25, .5, .75]),
  spacePreset('horizontal_2', 'Dos zonas horizontales', [], [.5]),
  spacePreset('horizontal_3', 'Tres zonas horizontales', [], [1 / 3, 2 / 3]),
  spacePreset('quadrants_4', 'Cuatro cuadrantes (2 × 2)', [.5], [.5]),
  spacePreset('quadrants_6', 'Seis cuadrantes (3 × 2)', [1 / 3, 2 / 3], [.5]),
  spacePreset('outer_lanes', 'Dos carriles exteriores y zona central', [.3, .7]),
  spacePreset('end_zones', 'Dos zonas de fondo y zona central', [], [.25, .75]),
  spacePreset('central_narrow', 'Zona central estrecha', [.4, .6]),
  spacePreset('perimeter', 'Zonas perimetrales', [.25, .75], [.25, .75], ['1:1']),
]);

const TRAINING_TASK_SPACE_PRESET_BY_KEY = new Map(
  TRAINING_TASK_SPACE_PRESETS.map((preset) => [preset.key, preset]),
);

export const getTrainingTaskSpacePreset = (key) => TRAINING_TASK_SPACE_PRESET_BY_KEY.get(key) || null;

const validDivisionPositions = (positions, expectedCount) => (
  Array.isArray(positions) && positions.length === expectedCount &&
  positions.every((value, index) => Number.isFinite(value) && value > 0 && value < 1 &&
    (index === 0 || value > positions[index - 1]))
);

export const isValidTrainingTaskSpacePresetElement = (element, bounds = null) => {
  const preset = getTrainingTaskSpacePreset(element?.presetKey);
  const limit = boardBounds(bounds);
  const width = Number(element?.width);
  const height = Number(element?.height);
  const x = Number(element?.x);
  const y = Number(element?.y);
  const radians = (Number(element?.rotation) || 0) * Math.PI / 180;
  const rotatedWidth = Math.abs(Math.cos(radians)) * width + Math.abs(Math.sin(radians)) * height;
  const rotatedHeight = Math.abs(Math.sin(radians)) * width + Math.abs(Math.cos(radians)) * height;
  const centerX = x + width / 2;
  const centerY = y + height / 2;
  return element?.type === 'preset_space' && preset &&
    Number.isFinite(width) && width >= 4 && width <= limit.width &&
    Number.isFinite(height) && height >= 4 && height <= limit.height &&
    Number.isFinite(x) && centerX - rotatedWidth / 2 >= 0 && centerX + rotatedWidth / 2 <= limit.width &&
    Number.isFinite(y) && centerY - rotatedHeight / 2 >= 0 && centerY + rotatedHeight / 2 <= limit.height &&
    validDivisionPositions(element.divisionsX, preset.divisionsX.length) &&
    validDivisionPositions(element.divisionsY, preset.divisionsY.length);
};

export const getTrainingTaskPresetSpaceDivisions = (element) => {
  const preset = getTrainingTaskSpacePreset(element?.presetKey);
  if (!preset) return { divisionsX: [], divisionsY: [], excludedCells: [] };
  return {
    divisionsX: validDivisionPositions(element.divisionsX, preset.divisionsX.length)
      ? element.divisionsX : [...preset.divisionsX],
    divisionsY: validDivisionPositions(element.divisionsY, preset.divisionsY.length)
      ? element.divisionsY : [...preset.divisionsY],
    excludedCells: [...preset.excludedCells],
  };
};

export const getTrainingTaskSpacePresetLines = (presetOrElement) => {
  const preset = getTrainingTaskSpacePreset(presetOrElement?.presetKey || presetOrElement?.key);
  const divisions = presetOrElement?.presetKey
    ? getTrainingTaskPresetSpaceDivisions(presetOrElement)
    : preset ? {
      divisionsX: [...preset.divisionsX],
      divisionsY: [...preset.divisionsY],
      excludedCells: [...preset.excludedCells],
    } : { divisionsX: [], divisionsY: [], excludedCells: [] };
  const xBounds = [0, ...divisions.divisionsX, 1];
  const yBounds = [0, ...divisions.divisionsY, 1];
  const subtract = (segments, start, end) => segments.flatMap((segment) => {
    if (end <= segment.start || start >= segment.end) return [segment];
    return [
      ...(start > segment.start ? [{ start: segment.start, end: start }] : []),
      ...(end < segment.end ? [{ start: end, end: segment.end }] : []),
    ];
  });
  return {
    vertical: divisions.divisionsX.flatMap((position, index) => {
      const boundary = index + 1;
      const segments = divisions.excludedCells.reduce((current, cell) => {
        const [row, column] = cell.split(':').map(Number);
        return boundary === column || boundary === column + 1
          ? subtract(current, yBounds[row], yBounds[row + 1]) : current;
      }, [{ start: 0, end: 1 }]);
      return segments.map((segment) => ({ position, ...segment }));
    }),
    horizontal: divisions.divisionsY.flatMap((position, index) => {
      const boundary = index + 1;
      const segments = divisions.excludedCells.reduce((current, cell) => {
        const [row, column] = cell.split(':').map(Number);
        return boundary === row || boundary === row + 1
          ? subtract(current, xBounds[column], xBounds[column + 1]) : current;
      }, [{ start: 0, end: 1 }]);
      return segments.map((segment) => ({ position, ...segment }));
    }),
  };
};

const rotateTrainingSpacePoint = (point, centerX, centerY, degrees) => {
  const radians = degrees * Math.PI / 180;
  const x = point.x - centerX;
  const y = point.y - centerY;
  return {
    x: centerX + x * Math.cos(radians) - y * Math.sin(radians),
    y: centerY + x * Math.sin(radians) + y * Math.cos(radians),
  };
};

export const getTrainingTaskPresetSpaceLocalPoint = (element, point) => rotateTrainingSpacePoint(
  point,
  Number(element.x) + Number(element.width) / 2,
  Number(element.y) + Number(element.height) / 2,
  -(Number(element.rotation) || 0),
);

export const setTrainingTaskPresetSpaceDivision = (element, axis, index, value) => {
  const preset = getTrainingTaskSpacePreset(element?.presetKey);
  if (!preset || !['x', 'y'].includes(axis)) return element;
  const key = axis === 'x' ? 'divisionsX' : 'divisionsY';
  const defaults = axis === 'x' ? preset.divisionsX : preset.divisionsY;
  const positions = validDivisionPositions(element[key], defaults.length)
    ? [...element[key]] : [...defaults];
  if (!Number.isInteger(index) || index < 0 || index >= positions.length) return element;
  const minimum = index === 0 ? .05 : positions[index - 1] + .05;
  const maximum = index === positions.length - 1 ? .95 : positions[index + 1] - .05;
  positions[index] = Math.max(minimum, Math.min(maximum, Number(value)));
  return { ...element, [key]: positions };
};

export const getTrainingTaskPresetSpaceSubzones = (element) => {
  const { divisionsX, divisionsY, excludedCells } = getTrainingTaskPresetSpaceDivisions(element);
  if (element?.type !== 'preset_space') return [];
  const xBounds = [0, ...divisionsX, 1];
  const yBounds = [0, ...divisionsY, 1];
  const x = Number(element.x);
  const y = Number(element.y);
  const width = Number(element.width);
  const height = Number(element.height);
  const centerX = x + width / 2;
  const centerY = y + height / 2;
  const rotation = Number(element.rotation) || 0;
  const zones = [];
  for (let row = 0; row < yBounds.length - 1; row += 1) {
    for (let column = 0; column < xBounds.length - 1; column += 1) {
      if (excludedCells.includes(`${row}:${column}`)) continue;
      const zoneX = x + width * xBounds[column];
      const zoneY = y + height * yBounds[row];
      const zoneWidth = width * (xBounds[column + 1] - xBounds[column]);
      const zoneHeight = height * (yBounds[row + 1] - yBounds[row]);
      const polygon = [
        { x: zoneX, y: zoneY },
        { x: zoneX + zoneWidth, y: zoneY },
        { x: zoneX + zoneWidth, y: zoneY + zoneHeight },
        { x: zoneX, y: zoneY + zoneHeight },
      ].map((point) => rotateTrainingSpacePoint(point, centerX, centerY, rotation));
      zones.push({
        id: `${element.id}:zone-${row + 1}-${column + 1}`,
        row,
        column,
        x: zoneX,
        y: zoneY,
        width: zoneWidth,
        height: zoneHeight,
        area: zoneWidth * zoneHeight,
        polygon,
      });
    }
  }
  return zones;
};

export const getTrainingTaskPresetSpaceMembership = (element, point) => {
  if (element?.type !== 'preset_space' || !point) return { inside: false, zoneId: null };
  const local = getTrainingTaskPresetSpaceLocalPoint(element, point);
  const x = Number(element.x);
  const y = Number(element.y);
  const width = Number(element.width);
  const height = Number(element.height);
  const epsilon = 1e-8;
  if (local.x < x - epsilon || local.x > x + width + epsilon ||
      local.y < y - epsilon || local.y > y + height + epsilon) {
    return { inside: false, zoneId: null };
  }
  // Subzones are row-major; inclusive shared edges belong to the first matching cell.
  const zone = getTrainingTaskPresetSpaceSubzones(element).find((entry) => (
    local.x >= entry.x - epsilon && local.x <= entry.x + entry.width + epsilon &&
    local.y >= entry.y - epsilon && local.y <= entry.y + entry.height + epsilon
  ));
  return { inside: true, zoneId: zone?.id || null };
};

const isPointOnSegment = (point, start, end) => {
  const cross = (point.y - start.y) * (end.x - start.x) -
    (point.x - start.x) * (end.y - start.y);
  if (Math.abs(cross) > 1e-9) return false;
  const dot = (point.x - start.x) * (end.x - start.x) +
    (point.y - start.y) * (end.y - start.y);
  const lengthSquared = (end.x - start.x) ** 2 + (end.y - start.y) ** 2;
  return dot >= -1e-9 && dot <= lengthSquared + 1e-9;
};

export const isTrainingTaskPointInPolygon = (point, polygon = []) => {
  if (!point || polygon.length < 3) return false;
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const start = polygon[previous];
    const end = polygon[index];
    if (isPointOnSegment(point, start, end)) return true;
    const crosses = (start.y > point.y) !== (end.y > point.y) &&
      point.x < ((end.x - start.x) * (point.y - start.y)) / (end.y - start.y) + start.x;
    if (crosses) inside = !inside;
  }
  return inside;
};

export const getTrainingTaskSpaceMembership = (space, point) => {
  if (!space || !point) return { inside: false, zoneId: null };
  if (Array.isArray(space.polygon)) {
    return { inside: isTrainingTaskPointInPolygon(point, space.polygon), zoneId: space.id || null };
  }
  if (space.type === 'preset_space') return getTrainingTaskPresetSpaceMembership(space, point);
  if (space.type !== 'zone') return { inside: false, zoneId: null };
  const x = Number(space.x);
  const y = Number(space.y);
  const width = Number(space.width);
  const height = Number(space.height);
  const inside = point.x >= x && point.x <= x + width && point.y >= y && point.y <= y + height;
  return { inside, zoneId: inside ? space.id || null : null };
};

export const getTrainingTaskInteractionPlayers = (elements = []) => elements.filter((element) => (
  element.type === 'participant' && element.role !== 'coach' ||
  ['player', 'opponent'].includes(element.type)
));

const getTrainingTaskMetricScale = (metricScale = {}) => {
  const scaleX = metricScale.x === undefined ? 1 : Number(metricScale.x);
  const scaleY = metricScale.y === undefined ? 1 : Number(metricScale.y);
  return Number.isFinite(scaleX) && scaleX > 0 && Number.isFinite(scaleY) && scaleY > 0
    ? { x: scaleX, y: scaleY } : null;
};

export const calculateTrainingTaskInteractionSummary = (space, elements = [], metricScale = {}) => {
  if (!space || (!['zone', 'preset_space'].includes(space.type) && !Array.isArray(space.polygon))) return null;
  const scale = getTrainingTaskMetricScale(metricScale);
  if (!scale) return null;
  const area = Array.isArray(space.polygon) ? Number(space.area) : Number(space.width) * Number(space.height);
  if (!Number.isFinite(area) || area <= 0) return null;
  const eit = area * scale.x * scale.y;
  const presetDivisions = space.type === 'preset_space'
    ? getTrainingTaskPresetSpaceDivisions(space) : null;
  const subzones = presetDivisions && (presetDivisions.divisionsX.length || presetDivisions.divisionsY.length)
    ? getTrainingTaskPresetSpaceSubzones(space) : [];
  const subzoneCounts = new Map(subzones.map((zone) => [zone.id, 0]));
  const players = getTrainingTaskInteractionPlayers(elements);
  let playerCount = 0;
  players.forEach((player) => {
    const membership = getTrainingTaskSpaceMembership(space, {
      x: Number(player.x),
      y: Number(player.y),
    });
    if (membership.inside) playerCount += 1;
    if (membership.zoneId && subzoneCounts.has(membership.zoneId)) {
      subzoneCounts.set(membership.zoneId, subzoneCounts.get(membership.zoneId) + 1);
    }
  });
  return {
    global: { eit, eii: playerCount ? eit / playerCount : null, playerCount },
    subzones: subzones.map((zone, index) => {
      const zoneEit = zone.area * scale.x * scale.y;
      const zonePlayerCount = subzoneCounts.get(zone.id) || 0;
      return {
        ...zone,
        index: index + 1,
        eit: zoneEit,
        eii: zonePlayerCount ? zoneEit / zonePlayerCount : null,
        playerCount: zonePlayerCount,
      };
    }),
  };
};

export const calculateTrainingTaskInteractionIndicators = (space, elements = [], metricScale = {}) => (
  calculateTrainingTaskInteractionSummary(space, elements, metricScale)?.global || null
);

export const calculateTrainingTaskSubzoneInteractionIndicators = (space, elements = [], metricScale = {}) => (
  space?.type === 'preset_space'
    ? calculateTrainingTaskInteractionSummary(space, elements, metricScale)?.subzones ?? null
    : null
);

export const getTrainingTaskMetricLocale = () => (
  typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'es-ES'
);

export const formatTrainingTaskMetricValue = (
  value,
  maximumFractionDigits = 1,
  locale = 'es-ES',
  minimumFractionDigits = 0,
) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return '—';
  return new Intl.NumberFormat(locale, { maximumFractionDigits, minimumFractionDigits }).format(numeric);
};

export const formatTrainingTaskMetricInputValue = (value, maximumFractionDigits = 2) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return '';
  const digits = Math.max(0, Math.min(20, Math.trunc(Number(maximumFractionDigits) || 0)));
  return String(Number(numeric.toFixed(digits)));
};

export const formatTrainingTaskInteractionValue = (value, locale = 'es-ES') => (
  formatTrainingTaskMetricValue(value, 1, locale)
);

const materialLine = (x1, y1, x2, y2, stroke = 'primary', strokeWidth = 1.6) => ({
  type: 'line', x1, y1, x2, y2, stroke, strokeWidth,
});
const materialPolyline = (points, stroke = 'primary', strokeWidth = 1.6) => ({
  type: 'polyline', points, stroke, strokeWidth,
});
const materialRect = (x, y, width, height, {
  stroke = 'primary', fill = 'none', strokeWidth = 1.5, radius = 0,
} = {}) => ({ type: 'rect', x, y, width, height, stroke, fill, strokeWidth, radius });
const materialEllipse = (cx, cy, rx, ry, {
  stroke = 'primary', fill = 'none', strokeWidth = 1.5,
} = {}) => ({ type: 'ellipse', cx, cy, rx, ry, stroke, fill, strokeWidth });
const conditionalMaterial = (id, name, category, width, height, shapes) => Object.freeze({
  id,
  name,
  category,
  icon: Object.freeze({ viewBox: '0 0 24 24', shapes: Object.freeze(shapes.map((shape) => Object.freeze(shape))) }),
  geometry: Object.freeze({ width, height }),
});

export const TRAINING_CONDITIONAL_MATERIAL_CATEGORIES = Object.freeze([
  'FUERZA',
  'EQUILIBRIO',
  'COORDINACIÓN',
  'PLIOMETRÍA',
  'RESISTENCIA',
  'TRABAJO EN SUELO',
  'VELOCIDAD',
]);

export const TRAINING_CONDITIONAL_MATERIALS = Object.freeze([
  conditionalMaterial('dumbbell', 'Mancuerna', 'FUERZA', 10, 7, [
    materialLine(4, 12, 20, 12, 'primary', 2),
    materialRect(3, 8, 2.5, 8, { fill: 'paper', strokeWidth: 1.6, radius: 0.6 }),
    materialRect(6, 9, 2, 6, { fill: 'accent', strokeWidth: 1.4, radius: 0.5 }),
    materialRect(16, 9, 2, 6, { fill: 'accent', strokeWidth: 1.4, radius: 0.5 }),
    materialRect(18.5, 8, 2.5, 8, { fill: 'paper', strokeWidth: 1.6, radius: 0.6 }),
  ]),
  conditionalMaterial('kettlebell', 'Kettlebell', 'FUERZA', 9, 9, [
    materialEllipse(12, 8.5, 3.8, 3.7, { strokeWidth: 1.8 }),
    materialEllipse(12, 15, 6.4, 5.2, { stroke: 'ink', fill: 'accent', strokeWidth: 1.5 }),
    materialLine(8, 15, 16, 15, 'primary', 1.2),
  ]),
  conditionalMaterial('barbell', 'Barra con discos', 'FUERZA', 12, 7, [
    materialLine(3, 12, 21, 12, 'paper', 1.8),
    materialLine(3, 12, 21, 12, 'ink', 0.5),
    materialRect(3.2, 7, 2, 10, { fill: 'accent', strokeWidth: 1.2, radius: 0.4 }),
    materialRect(6, 8, 1.7, 8, { fill: 'paper', strokeWidth: 1.2, radius: 0.4 }),
    materialRect(16.3, 8, 1.7, 8, { fill: 'paper', strokeWidth: 1.2, radius: 0.4 }),
    materialRect(18.8, 7, 2, 10, { fill: 'accent', strokeWidth: 1.2, radius: 0.4 }),
  ]),
  conditionalMaterial('weight_plate', 'Disco de peso', 'FUERZA', 8, 8, [
    materialEllipse(12, 12, 8, 8, { stroke: 'ink', fill: 'accent', strokeWidth: 1.6 }),
    materialEllipse(12, 12, 4.1, 4.1, { strokeWidth: 1.5, fill: 'turf' }),
    materialEllipse(12, 12, 1.3, 1.3, { strokeWidth: 1.1 }),
  ]),
  conditionalMaterial('medicine_ball', 'Balón medicinal', 'FUERZA', 8, 8, [
    materialEllipse(12, 12, 8, 8, { stroke: 'ink', fill: 'accent', strokeWidth: 1.5 }),
    materialPolyline([[7, 6], [9, 9], [10, 12], [9, 15], [7, 18]], 'primary', 1.1),
    materialPolyline([[17, 6], [15, 9], [14, 12], [15, 15], [17, 18]], 'primary', 1.1),
    materialLine(5, 12, 19, 12, 'ink', 0.8),
  ]),
  conditionalMaterial('bosu', 'BOSU', 'EQUILIBRIO', 10, 8, [
    materialPolyline([[4, 16], [5, 12], [7, 9], [9, 7], [12, 6], [15, 7], [17, 9], [19, 12], [20, 16]], 'paper', 2),
    materialLine(4, 16, 20, 16, 'primary', 2),
    materialRect(6, 17, 12, 2, { fill: 'accent', strokeWidth: 1, radius: 0.6 }),
  ]),
  conditionalMaterial('fitball', 'Fitball', 'EQUILIBRIO', 9, 9, [
    materialEllipse(12, 12, 8.5, 8.5, { stroke: 'ink', fill: 'paper', strokeWidth: 1.5 }),
    materialEllipse(12, 12, 4, 8, { strokeWidth: 1.1 }),
    materialEllipse(12, 12, 8, 3.5, { strokeWidth: 1.1 }),
  ]),
  conditionalMaterial('balance_platform', 'Plataforma de equilibrio', 'EQUILIBRIO', 11, 8, [
    materialRect(3, 6, 18, 4, { fill: 'paper', strokeWidth: 1.5, radius: 1 }),
    materialPolyline([[6, 11], [9, 17], [15, 17], [18, 11]], 'accent', 2),
    materialLine(8, 19, 16, 19, 'primary', 1.5),
  ]),
  conditionalMaterial('coordination_ladder', 'Escalera de coordinación', 'COORDINACIÓN', 13, 8, [
    materialLine(4, 4, 4, 20, 'accent', 2),
    materialLine(20, 4, 20, 20, 'accent', 2),
    materialLine(4, 6, 20, 6, 'paper', 1.4),
    materialLine(4, 9, 20, 9, 'paper', 1.4),
    materialLine(4, 12, 20, 12, 'paper', 1.4),
    materialLine(4, 15, 20, 15, 'paper', 1.4),
    materialLine(4, 18, 20, 18, 'paper', 1.4),
  ]),
  conditionalMaterial('hoops', 'Aros', 'COORDINACIÓN', 12, 7, [
    materialEllipse(6, 12, 3.6, 5.2, { stroke: 'accent', strokeWidth: 1.8 }),
    materialEllipse(12, 12, 3.6, 5.2, { stroke: 'paper', strokeWidth: 1.8 }),
    materialEllipse(18, 12, 3.6, 5.2, { stroke: 'primary', strokeWidth: 1.8 }),
  ]),
  conditionalMaterial('low_hurdle', 'Valla baja', 'COORDINACIÓN', 11, 8, [
    materialLine(4, 7, 20, 7, 'accent', 2),
    materialLine(6, 7, 6, 18, 'paper', 1.7),
    materialLine(18, 7, 18, 18, 'paper', 1.7),
    materialLine(3, 19, 9, 19, 'primary', 1.6),
    materialLine(15, 19, 21, 19, 'primary', 1.6),
  ]),
  conditionalMaterial('plyometric_box', 'Cajón pliométrico', 'PLIOMETRÍA', 10, 9, [
    materialRect(5, 9, 12, 10, { fill: 'accent', stroke: 'ink', strokeWidth: 1.3, radius: 0.5 }),
    materialPolyline([[5, 9], [9, 5], [21, 5], [17, 9]], 'paper', 1.5),
    materialPolyline([[17, 9], [21, 5], [21, 15], [17, 19]], 'primary', 1.4),
    materialLine(7, 12, 15, 12, 'primary', 0.9),
  ]),
  conditionalMaterial('step', 'Step', 'PLIOMETRÍA', 11, 7, [
    materialRect(3, 9, 18, 6, { fill: 'accent', stroke: 'ink', strokeWidth: 1.4, radius: 1 }),
    materialLine(6, 16, 6, 19, 'paper', 1.8),
    materialLine(18, 16, 18, 19, 'paper', 1.8),
    materialLine(4, 20, 8, 20, 'primary', 1.4),
    materialLine(16, 20, 20, 20, 'primary', 1.4),
  ]),
  conditionalMaterial('low_obstacle', 'Obstáculo bajo', 'PLIOMETRÍA', 10, 8, [
    materialLine(5, 9, 19, 9, 'accent', 2.1),
    materialLine(7, 9, 7, 18, 'paper', 1.7),
    materialLine(17, 9, 17, 18, 'paper', 1.7),
    materialLine(4, 19, 10, 19, 'primary', 1.5),
    materialLine(14, 19, 20, 19, 'primary', 1.5),
  ]),
  conditionalMaterial('resistance_band', 'Banda elástica', 'RESISTENCIA', 10, 8, [
    materialRect(5, 5, 14, 14, { stroke: 'accent', strokeWidth: 2.2, radius: 5 }),
    materialLine(5, 12, 8, 12, 'paper', 1.5),
    materialLine(16, 12, 19, 12, 'paper', 1.5),
  ]),
  conditionalMaterial('resistance_tube', 'Goma de resistencia', 'RESISTENCIA', 12, 7, [
    materialLine(3, 7, 3, 17, 'paper', 1.8),
    materialLine(21, 7, 21, 17, 'paper', 1.8),
    materialPolyline([[3, 12], [6, 8], [9, 16], [12, 8], [15, 16], [18, 8], [21, 12]], 'accent', 1.8),
    materialLine(2, 7, 4, 7, 'primary', 1.4),
    materialLine(20, 17, 22, 17, 'primary', 1.4),
  ]),
  conditionalMaterial('trx', 'TRX', 'RESISTENCIA', 9, 10, [
    materialEllipse(12, 4, 2.5, 2, { stroke: 'accent', strokeWidth: 1.8 }),
    materialLine(10, 6, 7, 17, 'paper', 1.8),
    materialLine(14, 6, 17, 17, 'paper', 1.8),
    materialRect(5, 16, 4, 3, { fill: 'accent', stroke: 'ink', strokeWidth: 1, radius: 0.8 }),
    materialRect(15, 16, 4, 3, { fill: 'accent', stroke: 'ink', strokeWidth: 1, radius: 0.8 }),
    materialLine(7, 19, 7, 21, 'primary', 1.5),
    materialLine(17, 19, 17, 21, 'primary', 1.5),
  ]),
  conditionalMaterial('exercise_mat', 'Esterilla', 'TRABAJO EN SUELO', 12, 7, [
    materialRect(4, 7, 16, 10, { fill: 'paper', stroke: 'ink', strokeWidth: 1.2, radius: 1.2 }),
    materialEllipse(5, 12, 2, 5, { stroke: 'accent', strokeWidth: 1.8 }),
    materialLine(8, 9, 18, 9, 'primary', 0.8),
    materialLine(8, 15, 18, 15, 'primary', 0.8),
  ]),
  conditionalMaterial('gym_mat', 'Colchoneta', 'TRABAJO EN SUELO', 12, 8, [
    materialRect(4, 5, 15, 10, { fill: 'accent', stroke: 'ink', strokeWidth: 1.2, radius: 1 }),
    materialRect(6, 9, 15, 10, { fill: 'paper', stroke: 'primary', strokeWidth: 1.2, radius: 1 }),
    materialLine(8, 16, 19, 16, 'accent', 0.8),
  ]),
  conditionalMaterial('ab_wheel', 'Rueda abdominal', 'TRABAJO EN SUELO', 10, 8, [
    materialEllipse(12, 12, 5.2, 7.3, { stroke: 'ink', fill: 'accent', strokeWidth: 1.5 }),
    materialEllipse(12, 12, 2.2, 3.3, { stroke: 'primary', fill: 'turf', strokeWidth: 1.2 }),
    materialLine(3, 12, 21, 12, 'paper', 1.8),
    materialRect(2, 10.5, 3, 3, { fill: 'paper', stroke: 'ink', strokeWidth: 1, radius: 0.8 }),
    materialRect(19, 10.5, 3, 3, { fill: 'paper', stroke: 'ink', strokeWidth: 1, radius: 0.8 }),
  ]),
  conditionalMaterial('drag_sled', 'Trineo de arrastre', 'VELOCIDAD', 12, 9, [
    materialLine(3, 19, 21, 19, 'paper', 2),
    materialPolyline([[5, 17], [7, 9], [17, 9], [19, 17]], 'accent', 1.8),
    materialRect(8, 6, 8, 5, { fill: 'accent', stroke: 'ink', strokeWidth: 1.2, radius: 0.6 }),
    materialLine(12, 6, 12, 2, 'paper', 1.5),
    materialLine(12, 2, 20, 2, 'primary', 1.4),
  ]),
  conditionalMaterial('resistance_parachute', 'Paracaídas de resistencia', 'VELOCIDAD', 12, 10, [
    materialRect(2, 10, 3, 4, { fill: 'accent', stroke: 'ink', strokeWidth: 1, radius: 0.8 }),
    materialLine(5, 12, 10, 5, 'paper', 1.1),
    materialLine(5, 12, 12, 3, 'paper', 1.1),
    materialLine(5, 12, 14, 3, 'paper', 1.1),
    materialLine(5, 12, 16, 5, 'paper', 1.1),
    materialPolyline([[10, 5], [11, 3], [13, 2], [15, 3], [16, 5], [14, 6], [12, 6], [10, 5]], 'accent', 1.8),
    materialLine(12, 3, 12, 6, 'primary', 0.8),
    materialLine(15, 3, 14, 6, 'primary', 0.8),
  ]),
]);

const TRAINING_CONDITIONAL_MATERIAL_BY_ID = new Map(
  TRAINING_CONDITIONAL_MATERIALS.map((material) => [material.id, material]),
);

export const getTrainingConditionalMaterial = (id) => TRAINING_CONDITIONAL_MATERIAL_BY_ID.get(id) || null;

export const PARTICIPANT_ROLES = Object.freeze([
  { key: 'player', label: 'Jugador' },
  { key: 'neutral', label: 'Comodin' },
  { key: 'goalkeeper', label: 'Portero' },
  { key: 'coach', label: 'Entrenador' },
]);

const participant = (id, fields) => ({
  id,
  type: 'participant',
  x: 50,
  y: 35,
  teamKey: 'team-1',
  role: 'player',
  colorKey: 'blue',
  label: '',
  ...fields,
});

export const createTrainingTaskBoardElement = (tool, createId = createDiagramElementId) => {
  const id = createId();
  if (typeof tool === 'string' && tool.startsWith('preset-space:')) {
    const preset = getTrainingTaskSpacePreset(tool.slice('preset-space:'.length));
    if (!preset) throw new RangeError(`Espacio prediseñado desconocido: ${tool}`);
    return {
      id,
      type: 'preset_space',
      presetKey: preset.key,
      x: 35,
      y: 27,
      width: 30,
      height: 18,
      divisionsX: [...preset.divisionsX],
      divisionsY: [...preset.divisionsY],
      rotation: 0,
      colorKey: 'blue',
      borderStyle: 'solid',
    };
  }
  if (typeof tool === 'string' && tool.startsWith('conditional:')) {
    const materialKey = tool.slice('conditional:'.length);
    const material = getTrainingConditionalMaterial(materialKey);
    return {
      id,
      type: 'conditional_material',
      materialKey,
      x: 50,
      y: 36,
      width: material?.geometry.width || 10,
      height: material?.geometry.height || 8,
      rotation: 0,
      colorKey: 'yellow',
    };
  }
  const team = TRAINING_BOARD_TEAM_OPTIONS.find((entry) => entry.key === tool);
  if (team) return participant(id, { teamKey: team.key, colorKey: team.colorKey });
  if (tool === 'neutral') return participant(id, { teamKey: '', role: 'neutral', colorKey: 'green', label: 'C' });
  if (tool === 'goalkeeper') return participant(id, { role: 'goalkeeper', colorKey: 'orange', label: 'P' });
  if (tool === 'coach') return participant(id, { teamKey: '', role: 'coach', colorKey: 'black', label: 'E' });
  if (tool === 'ball') return { id, type: 'ball', x: 50, y: 36 };
  if (tool === 'cone') return { id, type: 'cone', x: 50, y: 36, colorKey: 'orange' };
  if (tool === 'pole') return { id, type: 'pole', x: 50, y: 36, colorKey: 'yellow', rotation: 0 };
  if (tool === 'mannequin') return { id, type: 'mannequin', x: 50, y: 36, colorKey: 'yellow', rotation: 0 };
  if (tool === 'hoop') return { id, type: 'hoop', x: 50, y: 36, colorKey: 'red' };
  if (tool === 'goal') return { id, type: 'goal', x: 50, y: 36, colorKey: 'white', rotation: 0, width: 10, height: 4.5 };
  if (tool === 'mini_goal') return { id, type: 'mini_goal', x: 50, y: 36, colorKey: 'white', rotation: 0, width: 6, height: 3 };
  if (['arrow', 'curved_arrow', 'curved_dashed_arrow', 'dashed_arrow', 'line', 'dashed_line'].includes(tool)) {
    const type = tool === 'curved_dashed_arrow' ? 'curved_arrow' : tool;
    const base = { id, type, x1: 34, y1: 44, x2: 62, y2: 25, colorKey: 'blue' };
    if (tool === 'curved_dashed_arrow') return { ...base, controlX: 43, controlY: 22, dashed: true };
    return tool === 'curved_arrow' ? { ...base, controlX: 43, controlY: 22 } : base;
  }
  if (tool === 'zone') return { id, type: 'zone', x: 34, y: 22, width: 26, height: 18, colorKey: 'blue', opacity: 0.18, borderStyle: 'solid', label: '' };
  return { id, type: 'text', x: 50, y: 36, colorKey: 'white', label: 'Texto' };
};

const boardBounds = (bounds) => ({
  width: Number.isFinite(Number(bounds?.width)) ? Number(bounds.width) : 100,
  height: Number.isFinite(Number(bounds?.height)) ? Number(bounds.height) : 72,
});

const metricLabelForElement = (element, locale, minimumFractionDigits = 1) => {
  if (!['zone', 'preset_space'].includes(element?.type)) return null;
  const width = Number(element.width) || (element.type === 'zone' ? 22 : 30);
  const height = Number(element.height) || (element.type === 'zone' ? 12 : 18);
  return `${formatTrainingTaskMetricValue(width, 1, locale, minimumFractionDigits)} × ${formatTrainingTaskMetricValue(height, 1, locale, minimumFractionDigits)} m · ${formatTrainingTaskMetricValue(width * height, 1, locale, minimumFractionDigits)} m²`;
};

const getTrainingBoardElementAabb = (element) => {
  const x = Number(element?.x);
  const y = Number(element?.y);
  if (['arrow', 'curved_arrow', 'dashed_arrow', 'double_arrow', 'line', 'dashed_line'].includes(element?.type)) {
    const points = [
      [element.x1, element.y1], [element.x2, element.y2],
      ...(element.type === 'curved_arrow' ? [[element.controlX, element.controlY]] : []),
    ];
    const xs = points.map(([value]) => Number(value)).filter(Number.isFinite);
    const ys = points.map(([, value]) => Number(value)).filter(Number.isFinite);
    if (!xs.length || !ys.length) return null;
    return { left: Math.min(...xs) - .5, top: Math.min(...ys) - .5, right: Math.max(...xs) + .5, bottom: Math.max(...ys) + .5 };
  }
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (element.type === 'zone') {
    return { left: x, top: y, right: x + (Number(element.width) || 22), bottom: y + (Number(element.height) || 12) };
  }
  const centered = ['preset_space', 'goal', 'mini_goal', 'conditional_material'].includes(element.type);
  if (centered) {
    const width = Number(element.width) || (element.type === 'goal' ? 10 : element.type === 'mini_goal' ? 6 : element.type === 'conditional_material' ? 10 : 30);
    const height = Number(element.height) || (element.type === 'goal' ? 4.5 : element.type === 'mini_goal' ? 3 : element.type === 'conditional_material' ? 8 : 18);
    const radians = (Number(element.rotation) || 0) * Math.PI / 180;
    const rotatedWidth = Math.abs(Math.cos(radians)) * width + Math.abs(Math.sin(radians)) * height;
    const rotatedHeight = Math.abs(Math.sin(radians)) * width + Math.abs(Math.cos(radians)) * height;
    const centerX = element.type === 'preset_space' ? x + width / 2 : x;
    const centerY = element.type === 'preset_space' ? y + height / 2 : y;
    return {
      left: centerX - rotatedWidth / 2 - .5,
      top: centerY - rotatedHeight / 2 - .5,
      right: centerX + rotatedWidth / 2 + .5,
      bottom: centerY + rotatedHeight / 2 + .5,
    };
  }
  if (element.type === 'text' || element.type === 'text_box') {
    const width = Math.max(6, String(element.label || 'Texto').length * 1.7);
    return { left: x - width / 2, top: y - 3.2, right: x + width / 2, bottom: y + 1.3 };
  }
  const radius = element.type === 'participant' || ['player', 'opponent'].includes(element.type)
    ? 2.2 : element.type === 'pole' ? 3.2 : element.type === 'mannequin' ? 3 : element.type === 'hoop' ? 2.2 : 1.8;
  return { left: x - radius, top: y - radius, right: x + radius, bottom: y + radius };
};

const rectanglesOverlap = (left, right) => (
  left.left < right.right && left.right > right.left &&
  left.top < right.bottom && left.bottom > right.top
);

const overlapArea = (left, right) => (
  Math.max(0, Math.min(left.right, right.right) - Math.max(left.left, right.left)) *
  Math.max(0, Math.min(left.bottom, right.bottom) - Math.max(left.top, right.top))
);

export const getTrainingTaskExternalBoxPlacement = (element, bounds = null, size = {}, obstacles = [], options = {}) => {
  const limit = boardBounds(bounds);
  const width = Math.min(limit.width, Math.max(8, finiteNumber(size.width, 28)));
  const height = Math.min(limit.height, Math.max(3, finiteNumber(size.height, 3.2)));
  const gap = 1.5;
  const objectBox = getTrainingBoardElementAabb(element);
  if (!objectBox) return null;
  const centerX = finiteNumber(options.anchor?.x, (objectBox.left + objectBox.right) / 2);
  const centerY = finiteNumber(options.anchor?.y, (objectBox.top + objectBox.bottom) / 2);
  const baseCandidates = [
    { placement: 'below', x: centerX - width / 2, y: objectBox.bottom + gap, axis: 'x' },
    { placement: 'above', x: centerX - width / 2, y: objectBox.top - gap - height, axis: 'x' },
    { placement: 'right', x: objectBox.right + gap, y: centerY - height / 2, axis: 'y' },
    { placement: 'left', x: objectBox.left - gap - width, y: centerY - height / 2, axis: 'y' },
  ];
  const candidates = baseCandidates.flatMap((candidate) => {
    if (!options.scan) return [candidate];
    const axisLength = candidate.axis === 'x' ? limit.width : limit.height;
    const boxLength = candidate.axis === 'x' ? width : height;
    const step = Math.max(1.5, Math.min(4, boxLength / 4));
    const offsets = [0];
    for (let distance = step; distance <= axisLength; distance += step) {
      offsets.push(-distance, distance);
    }
    return offsets.map((offset) => ({
      ...candidate,
      ...(candidate.axis === 'x' ? { x: candidate.x + offset } : { y: candidate.y + offset }),
    }));
  }).map((candidate) => ({
    ...candidate,
    width,
    height,
    right: candidate.x + width,
    bottom: candidate.y + height,
    left: candidate.x,
    top: candidate.y,
  }));
  const obstacleBoxes = obstacles.map((obstacle) => (
    Number.isFinite(Number(obstacle?.left)) && Number.isFinite(Number(obstacle?.right))
      ? obstacle : getTrainingBoardElementAabb(obstacle)
  )).filter(Boolean).map((box) => ({
    left: box.left - .45,
    top: box.top - .45,
    right: box.right + .45,
    bottom: box.bottom + .45,
  }));
  const fits = (candidate) => candidate.x >= 0 && candidate.y >= 0 &&
    candidate.right <= limit.width && candidate.bottom <= limit.height;
  const clearCandidates = candidates.filter((candidate) => (
    fits(candidate) && !obstacleBoxes.some((obstacle) => rectanglesOverlap(candidate, obstacle))
  ));
  const clear = options.scan
    ? clearCandidates.reduce((best, candidate) => {
      if (!best) return candidate;
      const distanceFromAnchor = (placement) => Math.hypot(
        placement.x + width / 2 - centerX,
        placement.y + height / 2 - centerY,
      );
      return distanceFromAnchor(candidate) < distanceFromAnchor(best) ? candidate : best;
    }, null)
    : clearCandidates[0];
  const inBounds = candidates.filter(fits);
  const chosen = clear || (inBounds.length
    ? inBounds.reduce((best, candidate) => {
      const penalty = obstacleBoxes.reduce((sum, obstacle) => sum + overlapArea(candidate, obstacle), 0);
      const bestPenalty = obstacleBoxes.reduce((sum, obstacle) => sum + overlapArea(best, obstacle), 0);
      return penalty < bestPenalty ? candidate : best;
    })
    : candidates.map((candidate) => {
      const x = Math.max(0, Math.min(Math.max(0, limit.width - width), candidate.x));
      const y = Math.max(0, Math.min(Math.max(0, limit.height - height), candidate.y));
      return { ...candidate, x, y, left: x, top: y, right: x + width, bottom: y + height };
    }).reduce((best, candidate) => {
      const penalty = obstacleBoxes.reduce((sum, obstacle) => sum + overlapArea(candidate, obstacle), 0);
      const bestPenalty = obstacleBoxes.reduce((sum, obstacle) => sum + overlapArea(best, obstacle), 0);
      return penalty < bestPenalty ? candidate : best;
    }));
  return {
    x: chosen.x,
    y: chosen.y,
    width,
    height,
    placement: chosen.placement,
    clear: Boolean(clear),
  };
};

const placementBox = (placement) => ({
  left: placement.x,
  top: placement.y,
  right: placement.x + placement.width,
  bottom: placement.y + placement.height,
});

const getInteractionSubzoneEiiText = (zone, locale) => (
  zone.eii === null ? '—' : `${formatTrainingTaskInteractionValue(zone.eii, locale)} m²/jug.`
);

const getInteractionSubzoneLabelLines = (zone, locale) => [
  `Z${zone.index} · ${zone.playerCount} ${zone.playerCount === 1 ? 'jugador' : 'jugadores'}`,
  `EIT: ${formatTrainingTaskInteractionValue(zone.eit, locale)} m²`,
  `EII: ${getInteractionSubzoneEiiText(zone, locale)}`,
];

const getInteractionSubzonePanelRow = (zone, locale) => (
  `Z${zone.index} · ${zone.playerCount} ${zone.playerCount === 1 ? 'jugador' : 'jugadores'} | EIT: ${formatTrainingTaskInteractionValue(zone.eit, locale)} m² | EII: ${getInteractionSubzoneEiiText(zone, locale)}`
);

const getInteractionLabelWidth = (lines, fontSize) => Math.max(
  16,
  ...lines.map((line) => String(line).length * fontSize * .6 + 2.8),
);

export const getTrainingTaskInteractionSubzoneLabelPlacements = (
  space,
  subzones = [],
  bounds = null,
  obstacles = [],
  globalPanelPlacement = null,
  locale = getTrainingTaskMetricLocale(),
) => {
  if (!space || !subzones.length) return { mode: 'none', placements: [], panelPlacement: null };
  const blockers = [
    space,
    ...obstacles,
    ...(globalPanelPlacement ? [placementBox(globalPanelPlacement)] : []),
  ];
  const placements = [];
  for (const zone of subzones) {
    const anchor = zone.polygon?.length
      ? zone.polygon.reduce((center, point) => ({ x: center.x + point.x / zone.polygon.length, y: center.y + point.y / zone.polygon.length }), { x: 0, y: 0 })
      : { x: zone.x + zone.width / 2, y: zone.y + zone.height / 2 };
    const lines = getInteractionSubzoneLabelLines(zone, locale);
    const placement = getTrainingTaskExternalBoxPlacement(
      space,
      bounds,
      { width: getInteractionLabelWidth(lines, 1.36), height: 8.2 },
      [...blockers, ...placements.map(({ placement: placed }) => placementBox(placed))],
      { anchor, scan: true },
    );
    if (!placement?.clear) {
      const limit = boardBounds(bounds);
      const rows = subzones.map((entry) => getInteractionSubzonePanelRow(entry, locale));
      const panelPlacement = getTrainingTaskExternalBoxPlacement(
        space,
        bounds,
        {
          width: Math.min(limit.width, getInteractionLabelWidth(['EII POR ZONAS', ...rows], 1.32)),
          height: Math.min(limit.height, 4.2 + subzones.length * 2.35),
        },
        blockers,
      );
      return { mode: 'panel', placements: [], panelPlacement, rows };
    }
    placements.push({ zoneId: zone.id, placement, lines });
  }
  return { mode: 'individual', placements, panelPlacement: null };
};

export const getTrainingTaskMetricLabelPlacements = (
  elements = [],
  bounds = null,
  locale = getTrainingTaskMetricLocale(),
  options = {},
) => {
  const labels = elements
    .map((element) => ({
      element,
      text: metricLabelForElement(element, locale, options.minimumFractionDigits ?? 1),
    }))
    .filter(({ text }) => text);
  const occupiedLabels = [];
  const placements = new Map();
  labels.forEach(({ element, text }) => {
    const width = Math.max(8, text.length * 1.05 + 2.4);
    const placement = getTrainingTaskExternalBoxPlacement(element, bounds, { width, height: 3.2 }, [
      ...elements.filter((other) => other.id !== element.id),
      ...occupiedLabels,
    ]);
    if (!placement) return;
    placements.set(element.id, { text, ...placement });
    occupiedLabels.push({
      left: placement.x,
      top: placement.y,
      right: placement.x + placement.width,
      bottom: placement.y + placement.height,
    });
  });
  return placements;
};

export const placeTrainingTaskBoardElement = (tool, point, createId = createDiagramElementId, bounds = null) => {
  const limit = boardBounds(bounds);
  const element = createTrainingTaskBoardElement(tool, createId);
  const placed = {
    ...element,
    x: Math.max(0, Math.min(limit.width, finiteNumber(point?.x, element.x))),
    y: Math.max(0, Math.min(limit.height, finiteNumber(point?.y, element.y))),
  };
  if (placed.type === 'preset_space') {
    return moveTrainingBoardElement({
      ...placed,
      x: finiteNumber(point?.x, element.x) - placed.width / 2,
      y: finiteNumber(point?.y, element.y) - placed.height / 2,
    }, 0, 0, limit);
  }
  return placed.type === 'conditional_material' ? moveTrainingBoardElement(placed, 0, 0, limit) : placed;
};

export const drawTrainingTaskBoardElement = (tool, start, end, createId = createDiagramElementId, bounds = null) => {
  const limit = boardBounds(bounds);
  const element = createTrainingTaskBoardElement(tool, createId);
  const x1 = Math.max(0, Math.min(limit.width, finiteNumber(start?.x, 0)));
  const y1 = Math.max(0, Math.min(limit.height, finiteNumber(start?.y, 0)));
  const x2 = Math.max(0, Math.min(limit.width, finiteNumber(end?.x, x1)));
  const y2 = Math.max(0, Math.min(limit.height, finiteNumber(end?.y, y1)));
  if (tool === 'zone') {
    const x = Math.min(limit.width - 4, Math.min(x1, x2));
    const y = Math.min(limit.height - 4, Math.min(y1, y2));
    return {
      ...element,
      x,
      y,
      width: Math.min(limit.width - x, Math.max(4, Math.abs(x2 - x1))),
      height: Math.min(limit.height - y, Math.max(4, Math.abs(y2 - y1))),
    };
  }
  const trace = { ...element, x1, y1, x2, y2 };
  if (!['curved_arrow', 'curved_dashed_arrow'].includes(tool)) return trace;
  return { ...trace, controlX: (x1 + x2) / 2, controlY: Math.max(0, Math.min(limit.height, (y1 + y2) / 2 - 10)) };
};

export const getTrainingBoardColor = (element, fallback = 'blue') => {
  const colorKey = element?.colorKey || fallback;
  return TRAINING_BOARD_PALETTE[colorKey] || TRAINING_BOARD_PALETTE[fallback];
};

export const getTrainingBoardElementLayer = (element) => {
  if (element?.type === 'zone' || element?.type === 'preset_space') return 1;
  if (['arrow', 'curved_arrow', 'dashed_arrow', 'double_arrow', 'line', 'dashed_line'].includes(element?.type)) return 2;
  if (['ball', 'cone', 'pole', 'mannequin', 'hoop', 'goal', 'mini_goal', 'block', 'conditional_material'].includes(element?.type)) return 3;
  if (['participant', 'player', 'opponent'].includes(element?.type)) return 4;
  return 5;
};

export const sortTrainingBoardElements = (elements = []) => elements
  .map((element, index) => ({ element, index }))
  .sort((left, right) => getTrainingBoardElementLayer(left.element) - getTrainingBoardElementLayer(right.element) || left.index - right.index)
  .map(({ element }) => element);

const finiteNumber = (value, fallback) => (
  Number.isFinite(Number(value)) ? Number(value) : fallback
);

const clampRange = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value));

export const rotateTrainingBoardElement = (element, step = 90, bounds = null) => {
  const rotated = {
    ...element,
    rotation: ((finiteNumber(element?.rotation, 0) + finiteNumber(step, 90)) % 360 + 360) % 360,
  };
  return rotated.type === 'preset_space'
    ? moveTrainingBoardElement(rotated, 0, 0, bounds)
    : rotated;
};

export const moveTrainingBoardElement = (element, deltaX = 0, deltaY = 0, bounds = null) => {
  const limit = boardBounds(bounds);
  const dx = finiteNumber(deltaX, 0);
  const dy = finiteNumber(deltaY, 0);
  if (['arrow', 'curved_arrow', 'dashed_arrow', 'double_arrow', 'line', 'dashed_line'].includes(element?.type)) {
    const xValues = [element.x1, element.x2, ...(element.type === 'curved_arrow' ? [element.controlX] : [])].map((value) => finiteNumber(value, 0));
    const yValues = [element.y1, element.y2, ...(element.type === 'curved_arrow' ? [element.controlY] : [])].map((value) => finiteNumber(value, 0));
    const boundedDx = clampRange(dx, -Math.min(...xValues), limit.width - Math.max(...xValues));
    const boundedDy = clampRange(dy, -Math.min(...yValues), limit.height - Math.max(...yValues));
    const moved = {
      ...element,
      x1: finiteNumber(element.x1, 0) + boundedDx,
      y1: finiteNumber(element.y1, 0) + boundedDy,
      x2: finiteNumber(element.x2, 0) + boundedDx,
      y2: finiteNumber(element.y2, 0) + boundedDy,
    };
    return element.type === 'curved_arrow' ? {
      ...moved,
      controlX: finiteNumber(element.controlX, (finiteNumber(element.x1, 0) + finiteNumber(element.x2, 0)) / 2) + boundedDx,
      controlY: finiteNumber(element.controlY, (finiteNumber(element.y1, 0) + finiteNumber(element.y2, 0)) / 2) + boundedDy,
    } : moved;
  }
  if (element?.type === 'zone') {
    const width = Math.max(4, finiteNumber(element.width, 22));
    const height = Math.max(4, finiteNumber(element.height, 12));
    return { ...element, x: clampRange(finiteNumber(element.x, 0) + dx, 0, limit.width - width), y: clampRange(finiteNumber(element.y, 0) + dy, 0, limit.height - height) };
  }
  if (element?.type === 'preset_space') {
    const width = Math.max(4, finiteNumber(element.width, 30));
    const height = Math.max(4, finiteNumber(element.height, 18));
    const radians = finiteNumber(element.rotation, 0) * Math.PI / 180;
    const rotatedWidth = Math.abs(Math.cos(radians)) * width + Math.abs(Math.sin(radians)) * height;
    const rotatedHeight = Math.abs(Math.sin(radians)) * width + Math.abs(Math.cos(radians)) * height;
    const centerX = clampRange(finiteNumber(element.x, 0) + width / 2 + dx, rotatedWidth / 2, limit.width - rotatedWidth / 2);
    const centerY = clampRange(finiteNumber(element.y, 0) + height / 2 + dy, rotatedHeight / 2, limit.height - rotatedHeight / 2);
    return {
      ...element,
      x: centerX - width / 2,
      y: centerY - height / 2,
    };
  }
  const goal = ['goal', 'mini_goal'].includes(element?.type);
  const conditional = element?.type === 'conditional_material';
  const quarterTurn = Math.abs(finiteNumber(element?.rotation, 0) % 180) === 90;
  const width = finiteNumber(element?.width, conditional ? 10 : 8);
  const height = finiteNumber(element?.height, conditional ? 8 : 3);
  const halfWidth = goal || conditional ? (quarterTurn ? height : width) / 2 : 0;
  const halfHeight = goal || conditional ? (quarterTurn ? width : height) / 2 : 0;
  return {
    ...element,
    x: clampRange(finiteNumber(element?.x, 0) + dx, halfWidth, limit.width - halfWidth),
    y: clampRange(finiteNumber(element?.y, 0) + dy, halfHeight, limit.height - halfHeight),
  };
};

export const resizeTrainingTaskPresetSpace = (element, fields = {}, bounds = null) => {
  if (element?.type !== 'preset_space') return element;
  const limit = boardBounds(bounds);
  const radians = finiteNumber(element.rotation, 0) * Math.PI / 180;
  const cosine = Math.abs(Math.cos(radians));
  const sine = Math.abs(Math.sin(radians));
  const maxWidth = Math.min(
    cosine ? limit.width / cosine : Infinity,
    sine ? limit.height / sine : Infinity,
  );
  const maxHeight = Math.min(
    sine ? limit.width / sine : Infinity,
    cosine ? limit.height / cosine : Infinity,
  );
  const width = clampRange(finiteNumber(fields.width, finiteNumber(element.width, 30)), Math.min(4, maxWidth), maxWidth);
  const height = clampRange(finiteNumber(fields.height, finiteNumber(element.height, 18)), Math.min(4, maxHeight), maxHeight);
  return moveTrainingBoardElement({ ...element, width, height }, 0, 0, limit);
};

export const resizeTrainingBoardMaterial = (element, fields = {}) => {
  const material = getTrainingConditionalMaterial(element?.materialKey);
  const resized = {
    ...element,
    width: clampRange(finiteNumber(fields.width, finiteNumber(element?.width, material?.geometry.width || 10)), 3, 28),
    height: clampRange(finiteNumber(fields.height, finiteNumber(element?.height, material?.geometry.height || 8)), 3, 24),
  };
  const bounded = moveTrainingBoardElement(resized, 0, 0);
  return { width: resized.width, height: resized.height, x: bounded.x, y: bounded.y };
};

export const resizeTrainingBoardZone = (element, deltaX = 0, deltaY = 0, bounds = null) => {
  const limit = boardBounds(bounds);
  const x = Math.max(0, Math.min(limit.width - 4, finiteNumber(element?.x, 0)));
  const y = Math.max(0, Math.min(limit.height - 4, finiteNumber(element?.y, 0)));
  const width = finiteNumber(element?.width, 22) + finiteNumber(deltaX, 0);
  const height = finiteNumber(element?.height, 12) + finiteNumber(deltaY, 0);
  return {
    width: Math.max(4, Math.min(limit.width - x, width)),
    height: Math.max(4, Math.min(limit.height - y, height)),
  };
};

export const adaptLegacyTrainingBoardElement = (element) => {
  if (element?.type === 'player') return { ...element, type: 'participant', role: 'player', teamKey: element.teamKey || 'team-1', colorKey: element.colorKey || 'blue' };
  if (element?.type === 'opponent') return { ...element, type: 'participant', role: 'player', teamKey: element.teamKey || 'team-2', colorKey: element.colorKey || 'red' };
  if (element?.type === 'zone') return { colorKey: 'blue', opacity: 0.18, borderStyle: 'solid', label: '', ...element };
  return element;
};
