import assert from 'node:assert/strict';
import test from 'node:test';
import JSZip from 'jszip';
import {
  createTrainingTaskPowerPoint,
  inspectTrainingTaskPowerPointLayout,
  trainingTaskPowerPointFileName,
} from './trainingTaskPowerPoint.js';
import {
  createTrainingTaskBoardElement,
  TRAINING_CONDITIONAL_MATERIALS,
  TRAINING_TASK_SPACE_PRESETS,
} from './trainingTaskBoardElements.js';
import { createTrainingTaskEditorSceneV1 } from './trainingTaskEditorPayload.js';
import { createTrainingTaskMetricCalibration } from './trainingTaskSpatial.js';

const task = {
  id: 'task-123',
  taskCode: 'NEXO-15',
  name: 'Conservación y cambio de orientación',
  objective: 'Mejorar la conservación bajo presión.',
  description: '1. Mantener apoyos cercanos.\n2. Cambiar el juego al espacio libre.',
  taskType: 'positional_games',
  stageKeys: [],
  durationMinutes: 18,
  playersMin: 8,
  playersMax: 10,
  playerDistribution: { version: 1, teams: [4, 4], jokers: 1, goalkeepers: 2 },
  spaceWidthM: 30,
  spaceLengthM: 24,
  exerciseRules: 'Máximo dos toques.',
  technicalContent: 'Control y pase.',
  material: 'Petos y balones.',
  editorPayload: {
    schemaVersion: 1,
    board: {
      pitchType: 'half',
      elements: [
        { id: 'player-1', type: 'participant', x: 18, y: 30, role: 'player', colorKey: 'blue', label: '10' },
        { id: 'player-2', type: 'participant', x: 76, y: 42, role: 'goalkeeper', colorKey: 'orange', label: 'P' },
        { id: 'arrow-1', type: 'arrow', x1: 20, y1: 30, x2: 54, y2: 25, colorKey: 'blue' },
        { id: 'curve-1', type: 'curved_arrow', x1: 25, y1: 48, x2: 70, y2: 38, controlX: 45, controlY: 20, colorKey: 'red' },
        { id: 'curve-dashed-1', type: 'curved_arrow', dashed: true, x1: 25, y1: 38, x2: 70, y2: 28, controlX: 45, controlY: 10, colorKey: 'green' },
        { id: 'line-1', type: 'dashed_line', x1: 12, y1: 12, x2: 80, y2: 12, colorKey: 'yellow' },
        { id: 'zone-1', type: 'zone', x: 32, y: 22, width: 18, height: 14, colorKey: 'green', label: 'Zona de presión' },
        { id: 'text-1', type: 'text', x: 50, y: 58, label: 'Salida', colorKey: 'white' },
      ],
    },
  },
};

test('exports a synthetic "Zona neutral a la espalda" task on one editable A4 landscape slide', async () => {
  const sampleTask = {
    ...task,
    name: 'Zona neutral a la espalda',
    objective: 'Mejorar la búsqueda de espacios a la espalda de la línea rival.',
    description: '1. Mantener la posesión y atraer al rival.\n2. Encontrar al compañero en zona neutral.\n3. Atacar el espacio a la espalda.',
    exerciseRules: 'Máximo dos toques antes de progresar.\nEl equipo defensor recupera y contraataca.',
    observations: 'Orientar el cuerpo antes de recibir.',
    tacticalContent: 'Fijar a la última línea y temporizar el desmarque.',
    tacticalOffensiveContent: 'Atraer, fijar y acelerar tras el pase.',
    variants: 'Añadir un comodín interior si baja la continuidad.',
    attachmentName: 'Ficha de apoyo',
    media: [{
      title: 'Vídeo',
      kind: 'video',
      caption: 'Ejemplo.',
    }],
    feedback: [{ usedOn: '2025-03-10', rating: 4, post: 'Buen ritmo.' }],
    gamePhase: 'offensive',
    gameMoment: 'creation',
  };
  const presentation = createTrainingTaskPowerPoint(sampleTask);
  assert.equal(presentation.layout, 'NEXO_A4_LANDSCAPE');

  const buffer = await presentation.write({ outputType: 'nodebuffer' });
  const archive = await JSZip.loadAsync(buffer);
  const slideXml = await archive.file('ppt/slides/slide1.xml').async('string');
  const presentationXml = await archive.file('ppt/presentation.xml').async('string');
  const slideFiles = Object.keys(archive.files).filter((path) => /^ppt\/slides\/slide\d+\.xml$/.test(path));
  const shapeCount = (slideXml.match(/<p:sp>/g) || []).length;

  assert.equal(slideFiles.length, 1);
  assert.match(presentationXml, /cx="10692000" cy="7560000"/);
  assert.match(slideXml, /Zona neutral a la espalda/);
  assert.match(slideXml, /4vs4 \+1C \+2P · 11 participantes/);
  assert.match(slideXml, /Mejorar la búsqueda de espacios/);
  assert.match(slideXml, /Mantener la posesión y atraer al rival/);
  assert.match(slideXml, /Máximo dos toques/);
  assert.match(slideXml, /Fijar a la última línea/);
  assert.match(slideXml, /Variantes y progresiones/);
  assert.match(slideXml, /Material/);
  assert.match(slideXml, /Vídeo/);
  assert.match(slideXml, /Ejemplo/);
  assert.match(slideXml, /Evaluación POST 1/);
  assert.match(slideXml, /Buen ritmo/);
  assert.match(slideXml, /Zona de presión/);
  const firstCurveSegments = [...slideXml.matchAll(/<p:sp>([\s\S]*?)<\/p:sp>/g)]
    .map(([, shape]) => shape)
    .filter((shape) => shape.includes('Pizarra - curva 1/12'));
  assert.equal(firstCurveSegments.length, 2, 'se exportan ambas curvas como trazados editables');
  assert.ok(firstCurveSegments.some((shape) => /<a:prstDash val="sysDash"\/>/.test(shape)), 'la exportación PowerPoint conserva el estilo discontinuo de la curva');
  assert.ok(firstCurveSegments.some((shape) => !/val="sysDash"/.test(shape)), 'la curva continua conserva su trazo sólido');
  assert.ok(shapeCount > 40, `expected editable slide shapes, got ${shapeCount}`);
  assert.doesNotMatch(slideXml, /<p:pic>/);
  const transforms = [...slideXml.matchAll(/<a:xfrm(?:\s[^>]*)?>([\s\S]*?)<\/a:xfrm>/g)];
  assert.ok(transforms.length > 40, 'expected geometry metadata for editable shapes');
  transforms.forEach(([, transform]) => {
    const offset = transform.match(/<a:off x="(\d+)" y="(\d+)"\/>/);
    const extent = transform.match(/<a:ext cx="(\d+)" cy="(\d+)"\/>/);
    if (!offset || !extent) return;
    const x = Number(offset[1]);
    const y = Number(offset[2]);
    const width = Number(extent[1]);
    const height = Number(extent[2]);
    assert.ok(x >= 0 && y >= 0, 'shape starts inside the slide');
    assert.ok(x + width <= 10692000 && y + height <= 7560000, 'shape fits inside the A4 slide');
  });

  const geometry = inspectTrainingTaskPowerPointLayout(sampleTask);
  assert.ok(geometry.board.x >= 0 && geometry.board.x + geometry.board.w <= geometry.page.width);
  assert.ok(geometry.board.y + geometry.board.h <= geometry.pageBottom);
  geometry.leftSections.forEach((section) => assert.ok(section.bottom <= geometry.pageBottom));
  geometry.rightFields.forEach((field) => assert.ok(field.bottom <= geometry.pageBottom));
});

test('keeps task text exportable when the board schema is unsupported', async () => {
  const presentation = createTrainingTaskPowerPoint({
    name: 'Tarea sin pizarra compatible',
    objective: 'Objetivo editable',
    editorPayload: { schemaVersion: 2 },
  });
  const archive = await JSZip.loadAsync(await presentation.write({ outputType: 'nodebuffer' }));
  const slideXml = await archive.file('ppt/slides/slide1.xml').async('string');
  const slideFiles = Object.keys(archive.files).filter((path) => /^ppt\/slides\/slide\d+\.xml$/.test(path));

  assert.equal(slideFiles.length, 1);
  assert.match(slideXml, /Tarea sin pizarra compatible/);
  assert.match(slideXml, /formato no es compatible/);
});

test('exports calibrated field geometry and distance labels as editable shapes', async () => {
  const editorPayload = createTrainingTaskEditorSceneV1({
    pitchType: 'full',
    metricCalibration: createTrainingTaskMetricCalibration('full'),
    elements: [
      { id: 'cone-metric-1', type: 'cone', x: 15, y: 20, colorKey: 'yellow' },
      { id: 'cone-metric-2', type: 'cone', x: 25, y: 20, colorKey: 'yellow' },
      { id: 'zone-metric', type: 'zone', x: 30, y: 15, width: 25, height: 20, colorKey: 'blue' },
    ],
    measurements: [{
      id: 'metric-distance',
      from: { kind: 'element', elementId: 'cone-metric-1' },
      to: { kind: 'element', elementId: 'cone-metric-2' },
      visible: true,
    }],
  });
  const presentation = createTrainingTaskPowerPoint({ name: 'Campo métrico', editorPayload });
  const archive = await JSZip.loadAsync(await presentation.write({ outputType: 'nodebuffer' }));
  const slideXml = await archive.file('ppt/slides/slide1.xml').async('string');

  assert.match(slideXml, /Pizarra - límites métricos 105 × 60 m/);
  assert.match(slideXml, /Pizarra - medición 1/);
  assert.match(slideXml, /10.0 m/);
  assert.match(slideXml, /25,0 × 20,0 m/);
  assert.match(slideXml, /25,0 × 20,0 m · 500,0 m²/);
  assert.match(slideXml, /Pizarra - etiqueta de dimensiones zone-metric/);
  assert.doesNotMatch(slideXml, /<p:pic>/, 'campo, zonas y mediciones siguen siendo formas editables');
  const geometry = inspectTrainingTaskPowerPointLayout({ editorPayload });
  assert.ok(Math.abs(geometry.board.w / geometry.board.h - 105 / 60) < 0.001, 'PowerPoint conserva la proporción 105:60');
  const halfPayload = createTrainingTaskEditorSceneV1({
    pitchType: 'half',
    metricCalibration: createTrainingTaskMetricCalibration('half'),
  });
  const halfGeometry = inspectTrainingTaskPowerPointLayout({ editorPayload: halfPayload });
  assert.ok(Math.abs(halfGeometry.board.w / halfGeometry.board.h - 52.5 / 60) < 0.001, 'PowerPoint conserva la proporción real del medio campo');
});

test('exports every conditional catalog material as native editable PowerPoint shapes', async () => {
  const elements = TRAINING_CONDITIONAL_MATERIALS.map((material, index) => ({
    ...createTrainingTaskBoardElement(`conditional:${material.id}`, () => `conditional-${index}`),
    x: 10 + (index % 8) * 11,
    y: 12 + Math.floor(index / 8) * 20,
  }));
  const editorPayload = createTrainingTaskEditorSceneV1({ pitchType: 'full', elements });
  const presentation = createTrainingTaskPowerPoint({ name: 'Catálogo condicional', editorPayload });
  const archive = await JSZip.loadAsync(await presentation.write({ outputType: 'nodebuffer' }));
  const slideFiles = Object.keys(archive.files).filter((path) => /^ppt\/slides\/slide\d+\.xml$/.test(path));
  const slideXml = await archive.file('ppt/slides/slide1.xml').async('string');
  const presentationXml = await archive.file('ppt/presentation.xml').async('string');
  const shapeCount = (slideXml.match(/<p:sp>/g) || []).length;

  assert.equal(slideFiles.length, 1);
  assert.match(presentationXml, /cx="10692000" cy="7560000"/);
  assert.ok(shapeCount > TRAINING_CONDITIONAL_MATERIALS.length * 2);
  assert.doesNotMatch(slideXml, /<p:pic>/);
  TRAINING_CONDITIONAL_MATERIALS.forEach((material) => assert.ok(
    slideXml.includes(`Pizarra - ${material.name}`),
    `expected editable shapes for ${material.name}`,
  ));
  [...slideXml.matchAll(/<a:xfrm(?:\s[^>]*)?>([\s\S]*?)<\/a:xfrm>/g)].forEach(([, transform]) => {
    const offset = transform.match(/<a:off x="(\d+)" y="(\d+)"\/>/);
    const extent = transform.match(/<a:ext cx="(\d+)" cy="(\d+)"\/>/);
    if (!offset || !extent) return;
    assert.ok(Number(offset[1]) + Number(extent[1]) <= 10692000);
    assert.ok(Number(offset[2]) + Number(extent[2]) <= 7560000);
  });
});

test('exports all 12 preset spaces as native editable PowerPoint shapes', async () => {
  const elements = TRAINING_TASK_SPACE_PRESETS.map((preset, index) => ({
    ...createTrainingTaskBoardElement(`preset-space:${preset.key}`, () => `space-${index}`),
    x: 4 + (index % 4) * 23,
    y: 5 + Math.floor(index / 4) * 21,
    width: 18,
    height: 14,
    rotation: index % 2 ? 90 : 0,
    colorKey: 'purple',
    borderStyle: index % 2 ? 'dashed' : 'solid',
  }));
  const editorPayload = createTrainingTaskEditorSceneV1({ pitchType: 'full', elements });
  const presentation = createTrainingTaskPowerPoint({ name: 'Espacios prediseñados', editorPayload });
  const archive = await JSZip.loadAsync(await presentation.write({ outputType: 'nodebuffer' }));
  const slideXml = await archive.file('ppt/slides/slide1.xml').async('string');

  TRAINING_TASK_SPACE_PRESETS.forEach((preset) => assert.ok(
    slideXml.includes(`Pizarra - espacio prediseñado ${preset.label}`),
    `expected an editable outer shape for ${preset.label}`,
  ));
  assert.ok((slideXml.match(/división (?:vertical|horizontal)/g) || []).length > 20);
  assert.doesNotMatch(slideXml, /<p:pic>/, 'los espacios no se rasterizan');

  const halfSpace = {
    ...createTrainingTaskBoardElement('preset-space:rectangle', () => 'space-half'),
    x: 10,
    y: 20,
    width: 20,
    height: 15,
    rotation: 90,
  };
  const halfPayload = createTrainingTaskEditorSceneV1({
    pitchType: 'half',
    metricCalibration: createTrainingTaskMetricCalibration('half'),
    elements: [halfSpace],
  });
  const halfPresentation = createTrainingTaskPowerPoint({ name: 'Espacio en medio campo', editorPayload: halfPayload });
  const halfArchive = await JSZip.loadAsync(await halfPresentation.write({ outputType: 'nodebuffer' }));
  const halfSlideXml = await halfArchive.file('ppt/slides/slide1.xml').async('string');
  assert.match(halfSlideXml, /Pizarra - espacio prediseñado Rectángulo simple/);
  assert.match(halfSlideXml, /20,0 × 15,0 m · 300,0 m²/);
  assert.match(halfSlideXml, /Pizarra - dimensiones space-half · below/);
  assert.doesNotMatch(halfSlideXml, /<p:pic>/);
});

test('rejects content that cannot fit legibly instead of creating continuation slides', () => {
  const description = Array.from({ length: 180 }, (_, index) => `Instrucción ${index + 1} del ejercicio.`).join('\n');
  assert.throws(
    () => createTrainingTaskPowerPoint({ name: 'Tarea extensa', description }),
    /no cabe completa y legiblemente en una diapositiva A4 horizontal/,
  );
});

test('creates a safe PowerPoint filename', () => {
  assert.equal(trainingTaskPowerPointFileName({ name: 'Tarea: 3 vs. 2 / transición' }), 'Tarea_Tarea-_3_vs._2_-_transición.pptx');
});
