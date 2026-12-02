import assert from 'node:assert/strict';
import { createDiagramHistory, duplicateDiagramElement, moveDiagramHistory, pushDiagramHistory } from './diagramEditorState.js';
import { applySetPieceArrowStyle, deleteSetPieceElement, getSetPieceArrowStyle } from './setPieceEditorInteractions.js';
import {
  adaptLegacyTrainingBoardElement,
  createTrainingTaskBoardElement,
  drawTrainingTaskBoardElement,
  getTrainingBoardElementLayer,
  getTrainingConditionalMaterial,
  calculateTrainingTaskInteractionIndicators,
  calculateTrainingTaskSubzoneInteractionIndicators,
  formatTrainingTaskInteractionValue,
  formatTrainingTaskMetricInputValue,
  formatTrainingTaskMetricValue,
  getTrainingTaskExternalBoxPlacement,
  getTrainingTaskInteractionSubzoneLabelPlacements,
  getTrainingTaskMetricLabelPlacements,
  getTrainingTaskPresetSpaceMembership,
  getTrainingTaskPresetSpaceDivisions,
  getTrainingTaskPresetSpaceSubzones,
  getTrainingTaskSpaceMembership,
  getTrainingTaskSpacePresetLines,
  isTrainingTaskPointInPolygon,
  isValidTrainingTaskSpacePresetElement,
  moveTrainingBoardElement,
  resizeTrainingBoardZone,
  resizeTrainingBoardMaterial,
  resizeTrainingTaskPresetSpace,
  placeTrainingTaskBoardElement,
  rotateTrainingBoardElement,
  setTrainingTaskPresetSpaceDivision,
  sortTrainingBoardElements,
  TRAINING_BOARD_PALETTE,
  TRAINING_BOARD_TEAM_OPTIONS,
  TRAINING_CONDITIONAL_MATERIAL_CATEGORIES,
  TRAINING_CONDITIONAL_MATERIALS,
  TRAINING_TASK_SPACE_PRESETS,
} from './trainingTaskBoardElements.js';
import { createTrainingTaskEditorSceneV1, readTrainingTaskEditorPayload, serializeTrainingTaskEditorScene } from './trainingTaskEditorPayload.js';

let sequence = 0;
const id = () => `training-${++sequence}`;
const tools = ['team-1', 'team-2', 'team-3', 'neutral', 'goalkeeper', 'coach', 'ball', 'cone', 'pole', 'mannequin', 'hoop', 'goal', 'mini_goal', 'arrow', 'curved_arrow', 'dashed_arrow', 'line', 'dashed_line', 'zone', 'text', 'curved_dashed_arrow'];
const elements = tools.map((tool) => createTrainingTaskBoardElement(tool, id));
assert.equal(new Set(elements.map((element) => element.id)).size, tools.length, 'cada objeto recibe id estable unico');

assert.equal(TRAINING_CONDITIONAL_MATERIALS.length, 22, 'el catalogo contiene todos los materiales solicitados');
assert.deepEqual(TRAINING_CONDITIONAL_MATERIAL_CATEGORIES, [
  'FUERZA', 'EQUILIBRIO', 'COORDINACIÓN', 'PLIOMETRÍA', 'RESISTENCIA', 'TRABAJO EN SUELO', 'VELOCIDAD',
]);
assert.deepEqual(TRAINING_CONDITIONAL_MATERIALS.map((material) => material.name), [
  'Mancuerna', 'Kettlebell', 'Barra con discos', 'Disco de peso', 'Balón medicinal',
  'BOSU', 'Fitball', 'Plataforma de equilibrio',
  'Escalera de coordinación', 'Aros', 'Valla baja',
  'Cajón pliométrico', 'Step', 'Obstáculo bajo',
  'Banda elástica', 'Goma de resistencia', 'TRX',
  'Esterilla', 'Colchoneta', 'Rueda abdominal',
  'Trineo de arrastre', 'Paracaídas de resistencia',
]);
assert.ok(TRAINING_CONDITIONAL_MATERIALS.every((material) => (
  material.id && material.name && TRAINING_CONDITIONAL_MATERIAL_CATEGORIES.includes(material.category)
  && material.icon.shapes.length > 0 && material.geometry.width > 0 && material.geometry.height > 0
)), 'cada material tiene identidad, categoria, icono vectorial y geometria');
assert.equal(new Set(TRAINING_CONDITIONAL_MATERIALS.map((material) => material.id)).size, 22);
const conditionalElements = TRAINING_CONDITIONAL_MATERIALS.map((material) => (
  createTrainingTaskBoardElement(`conditional:${material.id}`, id)
));
assert.ok(conditionalElements.every((element) => element.type === 'conditional_material'));
assert.ok(conditionalElements.every((element) => getTrainingConditionalMaterial(element.materialKey)));
assert.equal(getTrainingBoardElementLayer(conditionalElements[0]), 3, 'el material se sitúa sobre el campo y bajo los participantes');
const conditionalScene = createTrainingTaskEditorSceneV1({ pitchType: 'full', elements: conditionalElements });
assert.deepEqual(readTrainingTaskEditorPayload(conditionalScene).scene.board.elements, conditionalElements, 'los 22 materiales hacen round-trip en V1');
for (const element of conditionalElements) {
  const placed = placeTrainingTaskBoardElement(`conditional:${element.materialKey}`, { x: 0, y: 0 }, id);
  assert.ok(placed.x >= placed.width / 2 && placed.y >= placed.height / 2, `${element.materialKey} no se recorta al colocarlo en el borde`);
  const moved = moveTrainingBoardElement(element, 3, -2);
  assert.deepEqual({ x: moved.x, y: moved.y }, { x: element.x + 3, y: element.y - 2 });
  const rotated = rotateTrainingBoardElement(element);
  assert.equal(rotated.rotation, 90);
  const resized = resizeTrainingBoardMaterial(element, { width: 100, height: 100 });
  assert.deepEqual({ width: resized.width, height: resized.height }, { width: 28, height: 24 });
  const copy = duplicateDiagramElement(element, id);
  assert.notEqual(copy.id, element.id);
  assert.equal(copy.materialKey, element.materialKey, 'duplicar conserva el material del catalogo');
  assert.equal(copy.x, element.x + 4);
  assert.equal(deleteSetPieceElement([element], element.id).length, 0, 'cualquier material condicional se puede borrar');
}
let conditionalHistory = createDiagramHistory([conditionalElements[0]]);
const movedConditional = moveTrainingBoardElement(conditionalElements[0], 5, 2);
conditionalHistory = pushDiagramHistory(conditionalHistory, [movedConditional]);
assert.deepEqual(moveDiagramHistory(conditionalHistory, 'undo').elements, [conditionalElements[0]], 'undo restaura el material movido');
assert.deepEqual(moveDiagramHistory(moveDiagramHistory(conditionalHistory, 'undo').history, 'redo').elements, [movedConditional], 'redo restaura su nueva posición');

const participants = elements.slice(0, 6);
assert.deepEqual(participants.slice(0, 3).map((entry) => entry.teamKey), ['team-1', 'team-2', 'team-3']);
assert.deepEqual(participants.slice(0, 3).map((entry) => entry.colorKey), ['blue', 'red', 'yellow']);
assert.deepEqual(participants.slice(3).map((entry) => entry.role), ['neutral', 'goalkeeper', 'coach']);
assert.equal(participants[4].teamKey, 'team-1', 'portero combina rol y equipo');
assert.equal(TRAINING_BOARD_TEAM_OPTIONS.length, 3);
assert.deepEqual(Object.keys(TRAINING_BOARD_PALETTE), ['blue', 'red', 'yellow', 'green', 'orange', 'purple', 'white', 'black']);

const materialTypes = elements.slice(6, 13).map((entry) => entry.type);
assert.deepEqual(materialTypes, ['ball', 'cone', 'pole', 'mannequin', 'hoop', 'goal', 'mini_goal']);
for (const material of elements.slice(6, 13)) {
  const copy = duplicateDiagramElement(material, id);
  assert.notEqual(copy.id, material.id);
  assert.equal(copy.x, Math.min(100, material.x + 4));
}

assert.deepEqual(elements.slice(13, 18).map((entry) => entry.type), ['arrow', 'curved_arrow', 'dashed_arrow', 'line', 'dashed_line']);
assert.ok(elements.slice(13, 18).every((entry) => entry.colorKey === 'blue'));
const duplicatedLine = duplicateDiagramElement(elements[16], id);
assert.equal(duplicatedLine.x1, elements[16].x1 + 4);
assert.equal(duplicatedLine.x2, elements[16].x2 + 4);
assert.equal(elements[18].label, '', 'una zona no impone label');
assert.equal(elements[18].opacity, 0.18);
assert.equal(elements[18].borderStyle, 'solid');
assert.ok(Number(elements[18].width) > 0 && Number(elements[18].height) > 0, 'zona preparada para resize');
assert.deepEqual(resizeTrainingBoardZone({ x: 90, y: 65, width: 8, height: 6 }, 20, 20), { width: 10, height: 7 }, 'resize no sale del terreno');
assert.deepEqual(resizeTrainingBoardZone({ x: 20, y: 20, width: 8, height: 6 }, -20, -20), { width: 4, height: 4 }, 'resize conserva un tamano minimo');

const placedPlayers = [
  placeTrainingTaskBoardElement('team-1', { x: 12, y: 18 }, id),
  placeTrainingTaskBoardElement('team-1', { x: 26, y: 31 }, id),
];
assert.deepEqual(placedPlayers.map(({ x, y }) => ({ x, y })), [{ x: 12, y: 18 }, { x: 26, y: 31 }], 'la herramienta activa coloca multiples participantes en cada coordenada pulsada');
assert.notEqual(placedPlayers[0].id, placedPlayers[1].id);
const placedCones = [10, 20, 30].map((x) => placeTrainingTaskBoardElement('cone', { x, y: 50 }, id));
assert.deepEqual(placedCones.map((cone) => cone.x), [10, 20, 30], 'la colocacion multiple funciona tambien para conos');
const drawnZone = drawTrainingTaskBoardElement('zone', { x: 70, y: 50 }, { x: 30, y: 20 }, id);
assert.deepEqual({ x: drawnZone.x, y: drawnZone.y, width: drawnZone.width, height: drawnZone.height }, { x: 30, y: 20, width: 40, height: 30 }, 'la zona se dibuja por arrastre en cualquier direccion');
const drawnArrow = drawTrainingTaskBoardElement('arrow', { x: 9, y: 11 }, { x: 41, y: 35 }, id);
assert.deepEqual({ x1: drawnArrow.x1, y1: drawnArrow.y1, x2: drawnArrow.x2, y2: drawnArrow.y2 }, { x1: 9, y1: 11, x2: 41, y2: 35 });
const drawnDashedCurve = drawTrainingTaskBoardElement('curved_dashed_arrow', { x: 9, y: 11 }, { x: 41, y: 35 }, id);
assert.deepEqual(
  { type: drawnDashedCurve.type, dashed: drawnDashedCurve.dashed, x1: drawnDashedCurve.x1, y1: drawnDashedCurve.y1, x2: drawnDashedCurve.x2, y2: drawnDashedCurve.y2 },
  { type: 'curved_arrow', dashed: true, x1: 9, y1: 11, x2: 41, y2: 35 },
  'la curva discontinua utiliza el tipo compatible con el payload y conserva sus coordenadas',
);
assert.deepEqual({ controlX: drawnDashedCurve.controlX, controlY: drawnDashedCurve.controlY }, { controlX: 25, controlY: 13 }, 'la curva discontinua comparte la geometría de curvatura');
assert.equal(getSetPieceArrowStyle(drawnDashedCurve), 'curved_dashed_arrow', 'la selección reconoce la variante discontinua');
assert.equal(applySetPieceArrowStyle(drawnDashedCurve, 'curved_arrow').dashed, false, 'el inspector permite recuperar el trazo continuo');
assert.equal(applySetPieceArrowStyle(drawnDashedCurve, 'curved_dashed_arrow').dashed, true, 'el inspector conserva el trazo discontinuo');
assert.equal(moveTrainingBoardElement(drawnDashedCurve, 3, 4).dashed, true, 'la edición por movimiento conserva el trazo discontinuo');
const duplicatedDashedCurve = duplicateDiagramElement(drawnDashedCurve, id);
assert.equal(duplicatedDashedCurve.type, 'curved_arrow');
assert.equal(duplicatedDashedCurve.dashed, true, 'duplicar conserva el estilo discontinuo');
let dashedCurveHistory = createDiagramHistory([]);
dashedCurveHistory = pushDiagramHistory(dashedCurveHistory, [drawnDashedCurve]);
assert.equal(moveDiagramHistory(dashedCurveHistory, 'undo').elements.length, 0, 'undo elimina la creación de la curva');
assert.equal(moveDiagramHistory(moveDiagramHistory(dashedCurveHistory, 'undo').history, 'redo').elements[0].dashed, true, 'redo restaura el estilo de la curva');
assert.equal(deleteSetPieceElement([drawnDashedCurve], drawnDashedCurve.id).length, 0, 'la curva discontinua se puede borrar');
const dashedCurvePayload = createTrainingTaskEditorSceneV1({ pitchType: 'full', elements: [drawnDashedCurve] });
assert.deepEqual(
  readTrainingTaskEditorPayload(serializeTrainingTaskEditorScene(dashedCurvePayload)).scene.board.elements[0],
  drawnDashedCurve,
  'el payload V1 guarda y recupera la curva discontinua sin cambiar su tipo',
);

assert.equal(TRAINING_TASK_SPACE_PRESETS.length, 12, 'el catalogo incluye los 12 espacios solicitados');
const presetSpaces = TRAINING_TASK_SPACE_PRESETS.map((preset, index) => {
  const space = createTrainingTaskBoardElement(`preset-space:${preset.key}`, id);
  assert.equal(space.type, 'preset_space');
  assert.equal(space.presetKey, preset.key);
  const positioned = placeTrainingTaskBoardElement(`preset-space:${preset.key}`, {
    x: index % 2 === 0 ? 0 : 52.5,
    y: index % 3 === 0 ? 0 : 60,
  }, id, { width: 52.5, height: 60 });
  assert.ok(isValidTrainingTaskSpacePresetElement(positioned, { width: 52.5, height: 60 }), `${preset.key} se coloca dentro del medio campo`);
  assert.equal(getTrainingTaskPresetSpaceSubzones(positioned).length, Math.max(
    1,
    (preset.divisionsX.length + 1) * (preset.divisionsY.length + 1) - preset.excludedCells.length,
  ), `${preset.key} identifica sus subzonas`);
  const presetIndicators = calculateTrainingTaskInteractionIndicators(positioned, [
    { id: `preset-player-${index}`, type: 'participant', role: 'player', x: positioned.x + positioned.width / 2, y: positioned.y + positioned.height / 2 },
  ]);
  assert.equal(presetIndicators.eit, 540, `${preset.key} calcula el área exterior total sin redondeo`);
  assert.equal(presetIndicators.playerCount, 1, `${preset.key} cuenta el centro geométrico del jugador`);
  const presetSubzoneIndicators = calculateTrainingTaskSubzoneInteractionIndicators(positioned, [
    { id: `preset-player-${index}`, type: 'participant', role: 'player', x: positioned.x + positioned.width / 2, y: positioned.y + positioned.height / 2 },
  ]);
  const presetSubzones = getTrainingTaskPresetSpaceSubzones(positioned);
  if (!preset.divisionsX.length && !preset.divisionsY.length) {
    assert.deepEqual(presetSubzoneIndicators, [], `${preset.key} no presenta indicadores si no tiene divisiones`);
  } else {
    assert.equal(presetSubzoneIndicators.length, presetSubzones.length, `${preset.key} calcula cada subzona existente`);
    assert.ok(presetSubzoneIndicators.every((zone, zoneIndex) => zone.eit === presetSubzones[zoneIndex].area), `${preset.key} conserva el área propia de cada subzona`);
    const excludedArea = preset.excludedCells.reduce((sum, cell) => {
      const [row, column] = cell.split(':').map(Number);
      const divisions = getTrainingTaskPresetSpaceDivisions(positioned);
      const widthBounds = [0, ...divisions.divisionsX, 1];
      const heightBounds = [0, ...divisions.divisionsY, 1];
      return sum + positioned.width * (widthBounds[column + 1] - widthBounds[column])
        * positioned.height * (heightBounds[row + 1] - heightBounds[row]);
    }, 0);
    assert.ok(Math.abs(presetSubzoneIndicators.reduce((sum, zone) => sum + zone.eit, 0) - (540 - excludedArea)) < 1e-8, `${preset.key} no duplica áreas de intersección o celdas excluidas`);
  }
  const resized = resizeTrainingTaskPresetSpace(positioned, { width: 24, height: 16 }, { width: 52.5, height: 60 });
  assert.ok(isValidTrainingTaskSpacePresetElement(resized, { width: 52.5, height: 60 }), `${preset.key} sigue siendo válido al redimensionar`);
  assert.deepEqual(resized.divisionsX, positioned.divisionsX, `${preset.key} conserva divisiones relativas al redimensionar`);
  assert.deepEqual(resized.divisionsY, positioned.divisionsY, `${preset.key} conserva divisiones relativas al redimensionar`);
  const zones = getTrainingTaskPresetSpaceSubzones(resized);
  const xBounds = [0, ...resized.divisionsX, 1];
  const yBounds = [0, ...resized.divisionsY, 1];
  const excludedArea = preset.excludedCells.reduce((sum, cell) => {
    const [row, column] = cell.split(':').map(Number);
    return sum + resized.width * (xBounds[column + 1] - xBounds[column])
      * resized.height * (yBounds[row + 1] - yBounds[row]);
  }, 0);
  assert.ok(Math.abs(zones.reduce((sum, zone) => sum + zone.area, 0) - (resized.width * resized.height - excludedArea)) < 0.001, `${preset.key} reparte exactamente el área de sus subzonas`);
  return positioned;
});
const perimeterSpace = presetSpaces.find((space) => space.presetKey === 'perimeter');
assert.equal(getTrainingTaskSpacePresetLines(perimeterSpace).vertical.length, 4, 'los bordes interiores del centro excluido se interrumpen');
assert.equal(getTrainingTaskSpacePresetLines(perimeterSpace).horizontal.length, 4);
const adjustedPreset = setTrainingTaskPresetSpaceDivision(perimeterSpace, 'x', 0, .35);
assert.equal(adjustedPreset.divisionsX[0], .35, 'las divisiones se pueden ajustar');
assert.ok(isValidTrainingTaskSpacePresetElement(adjustedPreset), 'las divisiones ajustadas mantienen una geometría válida');
const membershipSpace = { ...presetSpaces[0], x: 20, y: 15, width: 20, height: 12, rotation: 90 };
const rotatedPreset = rotateTrainingBoardElement(membershipSpace, 0, { width: 52.5, height: 60 });
assert.ok(isValidTrainingTaskSpacePresetElement(rotatedPreset, { width: 52.5, height: 60 }), 'el giro mantiene el espacio dentro de los límites');
const membership = getTrainingTaskPresetSpaceMembership(rotatedPreset, { x: 30, y: 21 });
assert.equal(membership.inside, true, 'la pertenencia reconoce el centro de un espacio girado');
assert.ok(membership.zoneId, 'la pertenencia identifica una subzona');
assert.equal(getTrainingTaskPresetSpaceMembership(rotatedPreset, { x: 5, y: 5 }).inside, false);
const duplicatePreset = duplicateDiagramElement(rotatedPreset, id, 0);
assert.notEqual(duplicatePreset.id, rotatedPreset.id);
assert.equal(duplicatePreset.presetKey, rotatedPreset.presetKey);
let presetHistory = createDiagramHistory([rotatedPreset]);
presetHistory = pushDiagramHistory(presetHistory, [duplicatePreset]);
assert.deepEqual(moveDiagramHistory(presetHistory, 'undo').elements, [rotatedPreset], 'undo restaura el espacio prediseñado');
assert.deepEqual(moveDiagramHistory(moveDiagramHistory(presetHistory, 'undo').history, 'redo').elements, [duplicatePreset], 'redo restaura su duplicado');
assert.equal(deleteSetPieceElement([rotatedPreset], rotatedPreset.id).length, 0, 'el espacio compuesto se puede eliminar como un objeto');

const metricLabelZone = { id: 'label-zone', type: 'zone', x: 20, y: 20, width: 20.5, height: 10.25 };
const belowLabel = getTrainingTaskMetricLabelPlacements([metricLabelZone], { width: 100, height: 72 }, 'es-ES').get(metricLabelZone.id);
assert.equal(belowLabel.placement, 'below', 'la etiqueta se centra debajo del espacio cuando hay sitio');
assert.equal(belowLabel.text, '20,5 × 10,3 m · 210,1 m²', 'la etiqueta muestra dimensiones, unidad y superficie con formato español');
assert.equal(getTrainingTaskMetricLabelPlacements([metricLabelZone], { width: 100, height: 72 }, 'en-US').get(metricLabelZone.id).text, '20.5 × 10.3 m · 210.1 m²', 'la etiqueta usa el separador del locale activo');
const integerMetricZone = { ...metricLabelZone, width: 25, height: 20 };
assert.equal(
  getTrainingTaskMetricLabelPlacements([integerMetricZone], { width: 100, height: 72 }, 'es-ES').get(integerMetricZone.id).text,
  '25,0 × 20,0 m · 500,0 m²',
  'las etiquetas externas conservan un decimal y lo localizan',
);
assert.equal(
  getTrainingTaskMetricLabelPlacements([integerMetricZone], { width: 100, height: 72 }, 'es-ES', { minimumFractionDigits: 0 }).get(integerMetricZone.id).text,
  '25 × 20 m · 500 m²',
  'la pizarra puede ocultar decimales enteros sin alterar el formato de exportación por defecto',
);
const movedLabelZone = { ...metricLabelZone, x: metricLabelZone.x + 5, y: metricLabelZone.y + 4 };
const movedLabel = getTrainingTaskMetricLabelPlacements([movedLabelZone], { width: 100, height: 72 }).get(movedLabelZone.id);
assert.equal(movedLabel.x, belowLabel.x + 5, 'la etiqueta se mantiene anclada al mover el rectángulo');
assert.equal(movedLabel.y, belowLabel.y + 4);
const topEdgeZone = { ...metricLabelZone, y: 59 };
assert.equal(getTrainingTaskMetricLabelPlacements([topEdgeZone], { width: 100, height: 72 }).get(topEdgeZone.id).placement, 'above', 'la etiqueta se recoloca encima si no cabe debajo');
const crowdedZone = { ...metricLabelZone, x: 35 };
const verticalBlockers = [
  crowdedZone,
  { id: 'below-player', type: 'participant', x: 45, y: 33 },
  { id: 'above-player', type: 'participant', x: 45, y: 17 },
];
assert.equal(getTrainingTaskMetricLabelPlacements(verticalBlockers, { width: 100, height: 72 }).get(crowdedZone.id).placement, 'right', 'se prueba a la derecha tras bloquear debajo y encima');
verticalBlockers.push({ id: 'right-player', type: 'participant', x: 60, y: 25 });
assert.equal(getTrainingTaskMetricLabelPlacements(verticalBlockers, { width: 100, height: 72 }).get(crowdedZone.id).placement, 'left', 'se prueba a la izquierda tras bloquear la derecha');
const rotatedLabelSpace = { ...membershipSpace, x: 70, y: 16, rotation: 90 };
const rotatedLabel = getTrainingTaskMetricLabelPlacements([rotatedLabelSpace], { width: 100, height: 72 }).get(rotatedLabelSpace.id);
assert.equal(rotatedLabel.placement, 'below', 'la etiqueta usa el contorno visible del espacio girado');
assert.ok(rotatedLabel.y > rotatedLabelSpace.y + rotatedLabelSpace.height, 'la etiqueta queda fuera del área girada');
const interactionPanelPlacement = getTrainingTaskExternalBoxPlacement(rotatedLabelSpace, { width: 100, height: 72 }, { width: 30, height: 9.8 }, [{
  left: rotatedLabel.x,
  top: rotatedLabel.y,
  right: rotatedLabel.x + rotatedLabel.width,
  bottom: rotatedLabel.y + rotatedLabel.height,
}]);
assert.ok(interactionPanelPlacement.x >= 0 && interactionPanelPlacement.y >= 0);
assert.ok(interactionPanelPlacement.x + interactionPanelPlacement.width <= 100);
assert.ok(interactionPanelPlacement.y + interactionPanelPlacement.height <= 72);
assert.equal(
  interactionPanelPlacement.x < rotatedLabel.x + rotatedLabel.width &&
  interactionPanelPlacement.x + interactionPanelPlacement.width > rotatedLabel.x &&
  interactionPanelPlacement.y < rotatedLabel.y + rotatedLabel.height &&
  interactionPanelPlacement.y + interactionPanelPlacement.height > rotatedLabel.y,
  false,
  'el panel evita la etiqueta externa de dimensiones cuando existe una ubicación disponible',
);
assert.equal(isTrainingTaskPointInPolygon({ x: 1, y: 1 }, [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 2 }]), true, 'la geometría poligonal incluye los bordes');

const interactionSpace = { id: 'interaction-zone', type: 'zone', x: 10, y: 12, width: 30, height: 18 };
const interactionPlayers = Array.from({ length: 12 }, (_, index) => ({
  id: `interaction-player-${index}`,
  type: 'participant',
  role: ['player', 'neutral', 'goalkeeper'][index % 3],
  teamKey: index % 2 ? 'team-1' : '',
  x: 12 + (index % 4) * 7,
  y: 14 + Math.floor(index / 4) * 4,
}));
const interactionMetrics = calculateTrainingTaskInteractionIndicators(interactionSpace, interactionPlayers);
assert.equal(interactionMetrics.eit, 540, '30 × 18 m produce un EIT de 540 m²');
assert.equal(interactionMetrics.playerCount, 12, 'cuenta jugadores, comodines y porteros');
assert.equal(interactionMetrics.eii, 45, '540 m² entre 12 jugadores produce 45 m² por jugador');
assert.equal(formatTrainingTaskInteractionValue(interactionMetrics.eit), '540');
assert.equal(formatTrainingTaskInteractionValue(45.46), '45,5', 'la presentación tiene como máximo un decimal');
const preciseInspectorWidth = 35.51403972779346;
assert.equal(formatTrainingTaskMetricInputValue(preciseInspectorWidth), '35.51', 'los campos métricos limitan la presentación a dos decimales');
assert.equal(formatTrainingTaskMetricValue(preciseInspectorWidth, 2), '35,51');
assert.equal(formatTrainingTaskMetricValue(16.837, 2), '16,84');
assert.equal(formatTrainingTaskMetricValue(598.249, 1), '598,2', 'las superficies muestran como máximo un decimal');
assert.equal(preciseInspectorWidth, 35.51403972779346, 'formatear la presentación no cambia la precisión interna');
const emptyMetrics = calculateTrainingTaskInteractionIndicators(interactionSpace, []);
assert.equal(emptyMetrics.eit, 540);
assert.equal(emptyMetrics.playerCount, 0);
assert.equal(emptyMetrics.eii, null, 'sin jugadores, el EII queda sin valor numérico');
const tripartiteSpace = {
  ...createTrainingTaskBoardElement('preset-space:vertical_3', () => 'three-zones'),
  id: 'three-zones',
  x: 10, y: 15, width: 30, height: 20,
};
const tripartitePlayers = [
  ...[14, 16].map((x, index) => ({ id: `zone-one-${index}`, type: 'participant', role: 'player', x, y: 20 })),
  ...[21, 23, 25, 27, 28, 29].map((x, index) => ({ id: `zone-two-${index}`, type: 'participant', role: 'player', x, y: 20 })),
  ...[31, 33, 35, 37].map((x, index) => ({ id: `zone-three-${index}`, type: 'participant', role: 'player', x, y: 20 })),
];
const tripartiteGlobal = calculateTrainingTaskInteractionIndicators(tripartiteSpace, tripartitePlayers);
const tripartiteMetrics = calculateTrainingTaskSubzoneInteractionIndicators(tripartiteSpace, tripartitePlayers);
assert.deepEqual(
  { eit: tripartiteGlobal.eit, playerCount: tripartiteGlobal.playerCount, eii: tripartiteGlobal.eii },
  { eit: 600, playerCount: 12, eii: 50 },
  'el espacio de 30 × 20 m calcula el EIT y EII globales solicitados',
);
assert.deepEqual(tripartiteMetrics.map(({ playerCount }) => playerCount), [2, 6, 4]);
assert.ok(tripartiteMetrics.every((zone) => Math.abs(zone.eit - 200) < 1e-8));
assert.ok(tripartiteMetrics.every((zone, index) => Math.abs(zone.eii - [100, 200 / 6, 50][index]) < 1e-8));
assert.ok(Math.abs(tripartiteMetrics.reduce((sum, zone) => sum + zone.eit, 0) - tripartiteGlobal.eit) < 1e-8, 'las áreas de una partición completa suman el área global');
assert.equal(tripartiteMetrics.reduce((sum, zone) => sum + zone.playerCount, 0), tripartiteGlobal.playerCount, 'cada jugador de una partición completa pertenece a una sola subzona');
const transferredPlayers = tripartitePlayers.map((player) => player.id === 'zone-two-0' ? { ...player, x: 17 } : player);
const transferredGlobal = calculateTrainingTaskInteractionIndicators(tripartiteSpace, transferredPlayers);
const transferredZones = calculateTrainingTaskSubzoneInteractionIndicators(tripartiteSpace, transferredPlayers);
assert.equal(transferredGlobal.eii, tripartiteGlobal.eii, 'desplazar un jugador entre zonas no cambia el EII global');
assert.deepEqual(transferredZones.map((zone) => zone.playerCount), [3, 5, 4], 'las zonas de origen y destino se actualizan');
const adjustedTripartite = setTrainingTaskPresetSpaceDivision(tripartiteSpace, 'x', 0, .2);
const differentlySizedTripartite = setTrainingTaskPresetSpaceDivision(adjustedTripartite, 'x', 1, .65);
assert.deepEqual(
  calculateTrainingTaskSubzoneInteractionIndicators(differentlySizedTripartite, tripartitePlayers).map((zone) => zone.eit),
  [120, 270, 210],
  'las áreas usan las posiciones reales de divisiones ajustadas',
);
const emptyTripartiteZones = calculateTrainingTaskSubzoneInteractionIndicators(tripartiteSpace, [
  { id: 'only-zone-one', type: 'participant', role: 'player', x: 15, y: 20 },
]);
assert.deepEqual(emptyTripartiteZones.map((zone) => ({ playerCount: zone.playerCount, eii: zone.eii })), [
  { playerCount: 1, eii: 200 },
  { playerCount: 0, eii: null },
  { playerCount: 0, eii: null },
], 'una subzona vacía conserva cero jugadores y no divide entre cero');
assert.ok(emptyTripartiteZones.every((zone) => Math.abs(zone.eit - 200) < 1e-8), 'las subzonas vacías conservan el área calculada');
const boundaryMetrics = calculateTrainingTaskInteractionIndicators(interactionSpace, [
  { type: 'participant', role: 'player', x: 10, y: 12 },
  { type: 'participant', role: 'goalkeeper', x: 40, y: 12 },
  { type: 'participant', role: 'neutral', x: 10, y: 30 },
  { type: 'participant', role: 'player', x: 40, y: 30 },
  { type: 'participant', role: 'player', x: 9.999, y: 12 },
]);
assert.equal(boundaryMetrics.playerCount, 4, 'los bordes exteriores se incluyen y un punto externo no');
const excludedMetrics = calculateTrainingTaskInteractionIndicators(interactionSpace, [
  ...interactionPlayers,
  { id: 'coach-excluded', type: 'participant', role: 'coach', x: 20, y: 20 },
  ...['ball', 'cone', 'mannequin', 'goal', 'arrow'].map((type, index) => ({ id: `excluded-${type}`, type, x: 20 + index, y: 20 })),
]);
assert.equal(excludedMetrics.playerCount, 12, 'entrenador, material y gráficos no cuentan como jugadores');
const rotatedInteractionSpace = {
  ...createTrainingTaskBoardElement('preset-space:outer_lanes', () => 'rotated-interaction'),
  x: 30, y: 20, width: 30, height: 18, rotation: 45,
};
assert.equal(getTrainingTaskSpaceMembership(rotatedInteractionSpace, { x: 45, y: 29 }).inside, true);
assert.equal(getTrainingTaskSpaceMembership(rotatedInteractionSpace, { x: 60, y: 44 }).inside, false, 'la detección girada no usa su AABB');
const rotatedMetrics = calculateTrainingTaskInteractionIndicators(rotatedInteractionSpace, [
  { id: 'rotated-inside', type: 'participant', role: 'player', x: 45, y: 29 },
  { id: 'rotated-aabb-only', type: 'participant', role: 'player', x: 60, y: 44 },
]);
assert.equal(rotatedMetrics.playerCount, 1);
assert.equal(rotatedMetrics.eit, 540);
const rotatedTripartiteSpace = { ...tripartiteSpace, rotation: 37 };
const rotatedTripartitePlayers = getTrainingTaskPresetSpaceSubzones(rotatedTripartiteSpace).map((zone, index) => ({
  id: `rotated-zone-player-${index}`,
  type: 'participant',
  role: 'player',
  x: zone.polygon.reduce((sum, point) => sum + point.x, 0) / zone.polygon.length,
  y: zone.polygon.reduce((sum, point) => sum + point.y, 0) / zone.polygon.length,
}));
const rotatedTripartiteMetrics = calculateTrainingTaskSubzoneInteractionIndicators(rotatedTripartiteSpace, rotatedTripartitePlayers);
assert.deepEqual(rotatedTripartiteMetrics.map((zone) => zone.playerCount), [1, 1, 1], 'las subzonas giradas contienen los centros de su geometría real');
assert.equal(rotatedTripartiteMetrics.reduce((sum, zone) => sum + zone.eit, 0), 600, 'el giro no altera la superficie de la partición');
const coachedRectangle = { ...interactionSpace, rotation: 90 };
assert.equal(getTrainingTaskSpaceMembership(coachedRectangle, { x: 11, y: 13 }).inside, true, 'el rectángulo mantiene su geometría visible');
const overlappingSpaces = [
  interactionSpace,
  { ...interactionSpace, id: 'overlapping-zone', x: 20, y: 18 },
];
const overlapPlayer = [{ id: 'overlap-player', type: 'participant', role: 'player', x: 25, y: 22 }];
assert.deepEqual(overlappingSpaces.map((entry) => calculateTrainingTaskInteractionIndicators(entry, overlapPlayer).playerCount), [1, 1], 'cada espacio solapado cuenta al jugador independientemente');
const legacyScaledMetrics = calculateTrainingTaskInteractionIndicators(interactionSpace, interactionPlayers, { x: 30 / 100, y: 18 / 72 });
assert.equal(legacyScaledMetrics.eit, 40.5, 'la geometría histórica se convierte a metros con la escala espacial existente');
const divisionPreset = {
  ...createTrainingTaskBoardElement('preset-space:quadrants_4', () => 'division-boundary'),
  id: 'division-boundary',
  x: 20, y: 20, width: 30, height: 18,
};
const divisionMembership = getTrainingTaskPresetSpaceMembership(divisionPreset, { x: 35, y: 29 });
assert.equal(divisionMembership.zoneId, 'division-boundary:zone-1-1', 'un punto en una división pertenece a la primera celda en orden fila-columna');
const quadrants = {
  ...createTrainingTaskBoardElement('preset-space:quadrants_4', () => 'quadrant-boundaries'),
  id: 'quadrant-boundaries',
  x: 10, y: 15, width: 30, height: 20,
};
const quadrantBoundaryPlayers = [
  { id: 'vertical-boundary', type: 'participant', role: 'player', x: 25, y: 20 },
  { id: 'horizontal-boundary', type: 'participant', role: 'player', x: 15, y: 25 },
  { id: 'division-intersection', type: 'participant', role: 'player', x: 25, y: 25 },
  { id: 'outer-top-left', type: 'participant', role: 'player', x: 10, y: 15 },
  { id: 'outer-bottom-right', type: 'participant', role: 'player', x: 40, y: 35 },
  { id: 'outside-edge', type: 'participant', role: 'player', x: 40.00001, y: 35 },
];
const quadrantGlobal = calculateTrainingTaskInteractionIndicators(quadrants, quadrantBoundaryPlayers);
const quadrantZones = calculateTrainingTaskSubzoneInteractionIndicators(quadrants, quadrantBoundaryPlayers);
assert.equal(quadrantGlobal.playerCount, 5, 'se incluyen los límites exteriores y se excluye el exterior');
assert.equal(quadrantZones.reduce((sum, zone) => sum + zone.playerCount, 0), 5, 'los bordes interiores no duplican jugadores');
assert.deepEqual(quadrantZones.map((zone) => zone.playerCount), [4, 0, 0, 1], 'las divisiones e intersecciones usan desempate fila-columna determinista');
const perimeterInteractionSpace = { ...perimeterSpace, x: 10, y: 15, width: 30, height: 20 };
const perimeterIndicators = calculateTrainingTaskSubzoneInteractionIndicators(perimeterInteractionSpace, [
  { id: 'perimeter-center', type: 'participant', role: 'player', x: 25, y: 25 },
]);
assert.equal(perimeterIndicators.length, 8, 'el modelo perimetral conserva ocho zonas no solapadas');
assert.equal(perimeterIndicators.reduce((sum, zone) => sum + zone.eit, 0), 450, 'la superficie perimetral excluye su celda central sin duplicar intersecciones');
assert.equal(perimeterIndicators.reduce((sum, zone) => sum + zone.playerCount, 0), 0, 'un jugador en la zona central excluida no se asigna a una subzona perimetral');
const tripartiteLayoutBounds = { width: 150, height: 100 };
const tripartiteDimensionLabel = getTrainingTaskMetricLabelPlacements([tripartiteSpace], tripartiteLayoutBounds).get(tripartiteSpace.id);
const tripartiteLayout = getTrainingTaskInteractionSubzoneLabelPlacements(
  tripartiteSpace,
  tripartiteMetrics,
  tripartiteLayoutBounds,
);
assert.equal(tripartiteLayout.mode, 'individual', 'las tres zonas usan etiquetas externas individuales si hay espacio');
assert.equal(tripartiteLayout.placements.length, 3);
assert.deepEqual(tripartiteLayout.placements[0].lines, [
  'Z1 · 2 jugadores',
  'EIT: 200 m²',
  'EII: 100 m²/jug.',
], 'cada etiqueta muestra zona, jugadores, EIT y EII sin decimales innecesarios');
const onePlayerSubzoneLayout = getTrainingTaskInteractionSubzoneLabelPlacements(
  tripartiteSpace,
  [{ ...tripartiteMetrics[0], playerCount: 1 }],
  tripartiteLayoutBounds,
);
assert.equal(onePlayerSubzoneLayout.placements[0].lines[0], 'Z1 · 1 jugador', 'la etiqueta individual usa el singular correcto');
assert.ok(tripartiteLayout.placements.every(({ placement }) => placement.clear &&
  placement.x >= 0 && placement.y >= 0 && placement.x + placement.width <= tripartiteLayoutBounds.width && placement.y + placement.height <= tripartiteLayoutBounds.height),
'las etiquetas individuales caben dentro de los límites del lienzo');
assert.equal(tripartiteLayout.placements.some((item, index) => tripartiteLayout.placements.slice(index + 1).some((other) => (
  item.placement.x < other.placement.x + other.placement.width &&
  item.placement.x + item.placement.width > other.placement.x &&
  item.placement.y < other.placement.y + other.placement.height &&
  item.placement.y + item.placement.height > other.placement.y
))), false, 'las etiquetas individuales no se superponen entre sí');
const dimensionBlockedLayout = getTrainingTaskInteractionSubzoneLabelPlacements(
  tripartiteSpace,
  tripartiteMetrics,
  tripartiteLayoutBounds,
  [{ left: tripartiteDimensionLabel.x, top: tripartiteDimensionLabel.y, right: tripartiteDimensionLabel.x + tripartiteDimensionLabel.width, bottom: tripartiteDimensionLabel.y + tripartiteDimensionLabel.height }],
);
assert.equal(dimensionBlockedLayout.mode, 'individual', 'las etiquetas se recolocan individualmente para evitar las dimensiones');
assert.ok(dimensionBlockedLayout.placements.every(({ placement }) => placement.clear));
assert.equal(
  dimensionBlockedLayout.placements.some(({ placement }) => (
    placement.x < tripartiteDimensionLabel.x + tripartiteDimensionLabel.width &&
    placement.x + placement.width > tripartiteDimensionLabel.x &&
    placement.y < tripartiteDimensionLabel.y + tripartiteDimensionLabel.height &&
    placement.y + placement.height > tripartiteDimensionLabel.y
  )),
  false,
  'las etiquetas individuales no se superponen con las dimensiones',
);
const perimeterLayout = getTrainingTaskInteractionSubzoneLabelPlacements(
  perimeterInteractionSpace, perimeterIndicators, { width: 52.5, height: 60 }, [],
);
assert.equal(perimeterLayout.mode, 'panel', 'las plantillas con muchas subdivisiones se agrupan en un panel');
assert.equal(perimeterLayout.panelPlacement.clear, true, 'el panel agrupado queda fuera del espacio cuando existe sitio');
assert.ok(perimeterLayout.panelPlacement.x >= 0 && perimeterLayout.panelPlacement.y >= 0);
assert.ok(perimeterLayout.panelPlacement.x + perimeterLayout.panelPlacement.width <= 52.5);
assert.ok(perimeterLayout.panelPlacement.y + perimeterLayout.panelPlacement.height <= 60);
assert.ok(perimeterLayout.panelPlacement.width < 72, 'la anchura del panel agrupado se ajusta al contenido');
assert.equal(perimeterLayout.rows.length, perimeterIndicators.length, 'el panel compacto muestra una fila por subzona');
const longerPerimeterMetrics = perimeterIndicators.map((zone) => ({
  ...zone, playerCount: 1000, eit: 999999, eii: 1234.5,
}));
const widerPerimeterLayout = getTrainingTaskInteractionSubzoneLabelPlacements(
  perimeterInteractionSpace, longerPerimeterMetrics, { width: 52.5, height: 60 }, [],
);
assert.ok(widerPerimeterLayout.panelPlacement.width > perimeterLayout.panelPlacement.width, 'la anchura del panel responde a los valores mostrados');
assert.equal(getTrainingTaskInteractionSubzoneLabelPlacements(tripartiteSpace, [], { width: 100, height: 72 }).mode, 'none');
const movedInteractionSpace = moveTrainingBoardElement(interactionSpace, 40, 0, { width: 100, height: 72 });
assert.equal(calculateTrainingTaskInteractionIndicators(movedInteractionSpace, interactionPlayers).playerCount, 0, 'mover el espacio recalcula sus miembros');
const resizedInteractionSpace = resizeTrainingBoardZone(interactionSpace, 10, 0, { width: 100, height: 72 });
assert.equal(calculateTrainingTaskInteractionIndicators({ ...interactionSpace, ...resizedInteractionSpace }, interactionPlayers).eit, 720, 'redimensionar el rectángulo recalcula su área');
const duplicateInteractionSpace = duplicateDiagramElement(interactionSpace, id, 0);
assert.equal(calculateTrainingTaskInteractionIndicators(duplicateInteractionSpace, interactionPlayers).playerCount, 12, 'el espacio duplicado calcula sus propios jugadores');
assert.equal(calculateTrainingTaskInteractionIndicators(interactionSpace, interactionPlayers).playerCount, 12);
const duplicateTripartiteSpace = duplicateDiagramElement(tripartiteSpace, id, 0);
assert.deepEqual(
  calculateTrainingTaskSubzoneInteractionIndicators(duplicateTripartiteSpace, tripartitePlayers).map((zone) => zone.playerCount),
  [2, 6, 4],
  'duplicar un espacio conserva indicadores independientes por subzona',
);
assert.equal(Object.hasOwn(interactionSpace, 'eit'), false, 'el cálculo no se almacena como dato redundante');
const interactionScene = createTrainingTaskEditorSceneV1({ pitchType: 'full', elements: [interactionSpace, ...interactionPlayers] });
const recoveredInteractionScene = readTrainingTaskEditorPayload(serializeTrainingTaskEditorScene(interactionScene));
assert.equal(recoveredInteractionScene.kind, 'v1', 'el espacio compatible sigue usando payload V1');
assert.deepEqual(
  calculateTrainingTaskInteractionIndicators(recoveredInteractionScene.scene.board.elements[0], recoveredInteractionScene.scene.board.elements.slice(1)),
  interactionMetrics,
  'los indicadores se derivan de las coordenadas recuperadas al reabrir la tarea',
);
assert.equal(recoveredInteractionScene.scene.board.elements.some((element) => Object.hasOwn(element, 'eit')), false, 'el payload no persiste valores derivados');
const tripartiteScene = createTrainingTaskEditorSceneV1({ pitchType: 'full', elements: [tripartiteSpace, ...tripartitePlayers] });
const recoveredTripartiteScene = readTrainingTaskEditorPayload(serializeTrainingTaskEditorScene(tripartiteScene));
assert.deepEqual(
  calculateTrainingTaskSubzoneInteractionIndicators(
    recoveredTripartiteScene.scene.board.elements[0],
    recoveredTripartiteScene.scene.board.elements.slice(1),
  ).map(({ eit, eii, playerCount }) => ({ eit, eii, playerCount })),
  tripartiteMetrics.map(({ eit, eii, playerCount }) => ({ eit, eii, playerCount })),
  'las métricas por subzona se recuperan como datos derivados al reabrir la tarea',
);
let interactionHistory = createDiagramHistory([interactionSpace, ...interactionPlayers]);
interactionHistory = pushDiagramHistory(interactionHistory, [movedInteractionSpace, ...interactionPlayers]);
const undoneInteraction = moveDiagramHistory(interactionHistory, 'undo');
assert.equal(calculateTrainingTaskInteractionIndicators(undoneInteraction.elements[0], undoneInteraction.elements.slice(1)).playerCount, 12, 'undo restaura el valor calculado del espacio');
const redoneInteraction = moveDiagramHistory(undoneInteraction.history, 'redo');
assert.equal(calculateTrainingTaskInteractionIndicators(redoneInteraction.elements[0], redoneInteraction.elements.slice(1)).playerCount, 0, 'redo recalcula los jugadores del espacio movido');
let tripartiteHistory = createDiagramHistory([tripartiteSpace, ...tripartitePlayers]);
tripartiteHistory = pushDiagramHistory(tripartiteHistory, [tripartiteSpace, ...transferredPlayers]);
const undoneTripartite = moveDiagramHistory(tripartiteHistory, 'undo');
assert.deepEqual(
  calculateTrainingTaskSubzoneInteractionIndicators(undoneTripartite.elements[0], undoneTripartite.elements.slice(1)).map((zone) => zone.playerCount),
  [2, 6, 4],
  'undo recupera los recuentos previos por subzona',
);
const redoneTripartite = moveDiagramHistory(undoneTripartite.history, 'redo');
assert.deepEqual(
  calculateTrainingTaskSubzoneInteractionIndicators(redoneTripartite.elements[0], redoneTripartite.elements.slice(1)).map((zone) => zone.playerCount),
  [3, 5, 4],
  'redo recalcula los recuentos por subzona',
);

const movableTools = ['team-1', 'team-2', 'team-3', 'neutral', 'goalkeeper', 'coach', 'ball', 'cone', 'pole', 'mannequin', 'hoop', 'goal', 'mini_goal', 'text', 'zone'];
for (const tool of movableTools) {
  const original = createTrainingTaskBoardElement(tool, id);
  const moved = moveTrainingBoardElement(original, 7, -3);
  assert.equal(moved.x, original.x + 7, `${tool} se desplaza en x`);
  assert.equal(moved.y, original.y - 3, `${tool} se desplaza en y`);
  assert.equal(moved.rotation, original.rotation, `${tool} conserva rotacion durante drag`);
}
const movedCurve = moveTrainingBoardElement(elements[14], 5, 6);
assert.deepEqual({ x1: movedCurve.x1, y1: movedCurve.y1, controlX: movedCurve.controlX, controlY: movedCurve.controlY }, { x1: elements[14].x1 + 5, y1: elements[14].y1 + 6, controlX: elements[14].controlX + 5, controlY: elements[14].controlY + 6 }, 'mover curva conserva toda su geometria');

const goal = createTrainingTaskBoardElement('goal', id);
const rotations = [goal];
for (let index = 0; index < 4; index += 1) rotations.push(rotateTrainingBoardElement(rotations.at(-1)));
assert.deepEqual(rotations.map((entry) => entry.rotation), [0, 90, 180, 270, 0], 'rotacion rapida recorre las cuatro orientaciones');

let dragHistory = createDiagramHistory([goal]);
const movedGoal = moveTrainingBoardElement(goal, 12, 4);
dragHistory = pushDiagramHistory(dragHistory, [movedGoal]);
assert.equal(dragHistory.entries.length, 2, 'un drag completo crea un unico checkpoint');
const undoneGoal = moveDiagramHistory(dragHistory, 'undo');
assert.deepEqual(undoneGoal.elements[0], goal, 'undo restaura exactamente el origen del drag');
const redoneGoal = moveDiagramHistory(undoneGoal.history, 'redo');
assert.deepEqual(redoneGoal.elements[0], movedGoal, 'redo restaura exactamente el destino del drag');
let rotationHistory = createDiagramHistory([goal]);
rotationHistory = pushDiagramHistory(rotationHistory, [rotateTrainingBoardElement(goal)]);
assert.equal(moveDiagramHistory(rotationHistory, 'undo').elements[0].rotation, 0);
assert.equal(moveDiagramHistory(moveDiagramHistory(rotationHistory, 'undo').history, 'redo').elements[0].rotation, 90);

const ordered = sortTrainingBoardElements([elements[0], elements[6], elements[13], elements[19], elements[18]]);
assert.deepEqual(ordered.map(getTrainingBoardElementLayer), [1, 2, 3, 4, 5], 'z-order: zona, trazado, material, participante, texto');
for (const element of elements) {
  assert.equal(deleteSetPieceElement(elements, element.id).some((entry) => entry.id === element.id), false, `${element.type} se puede borrar`);
}

const legacyPlayer = { id: 'legacy-player', type: 'player', x: 20, y: 30, label: '7' };
const legacyOpponent = { id: 'legacy-opponent', type: 'opponent', x: 60, y: 30, label: '4' };
assert.deepEqual({ ...adaptLegacyTrainingBoardElement(legacyPlayer), id: undefined }, { ...legacyPlayer, id: undefined, type: 'participant', role: 'player', teamKey: 'team-1', colorKey: 'blue' });
assert.equal(adaptLegacyTrainingBoardElement(legacyOpponent).colorKey, 'red');

for (const pitchType of ['full', 'half', 'blank']) {
  const scene = createTrainingTaskEditorSceneV1({ pitchType, elements: [...elements, ...presetSpaces] });
  assert.equal(readTrainingTaskEditorPayload(scene).kind, 'v1', `${pitchType} persiste en V1`);
  assert.deepEqual(readTrainingTaskEditorPayload(scene).scene, scene, `${pitchType} hace round-trip`);
}

console.log('training task board element tests passed');
