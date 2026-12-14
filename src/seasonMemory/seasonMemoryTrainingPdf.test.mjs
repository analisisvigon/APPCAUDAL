import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const vite = await createServer({ configFile: false, esbuild: { jsx: 'automatic' }, server: { middlewareMode: true }, appType: 'custom' });
try {
  const { seasonMemoryTrainingCardPageCount, seasonMemoryTrainingCards, loadMemoryLibraryArtwork } = await vite.ssrLoadModule('/src/seasonMemory/seasonMemoryTrainingPdf.jsx');
  const artwork = { activity: [{ id: 'historical', signedUrl: 'original' }, { id: 'gone', signedUrl: 'unavailable' }] };
  const resolvedArtwork = await loadMemoryLibraryArtwork(artwork, async url => url === 'original');
  assert.deepEqual(resolvedArtwork.activity, [{ id: 'historical', signedUrl: 'original' }, { id: 'gone', signedUrl: '', unavailable: true }]);
  assert.equal(artwork.activity[1].signedUrl, 'unavailable', 'la captura no altera los datos de sesión');
  const short = { id: 'short', editor: { slots: [{ id: 'one', phase: 'activation', items: [{ id: 'item', kind: 'free', description: 'Corto' }] }] } };
  const long = { id: 'long', editor: { slots: [
    { id: 'activation', phase: 'activation', items: [{ id: 'a', kind: 'free', description: 'Activación' }] },
    ...Array.from({ length: 5 }, (_, index) => ({ id: `main-${index}`, phase: 'main', items: [{ id: `m-${index}`, kind: 'free', description: 'Ejercicio' }] })),
  ] } };
  assert.equal(seasonMemoryTrainingCardPageCount(short), 1, 'una ficha breve ocupa una página');
  assert.equal(seasonMemoryTrainingCardPageCount(long), 2, 'una ficha larga mantiene el máximo de dos páginas');
  assert.deepEqual(seasonMemoryTrainingCards([short, long]), [{ id: 'short', pageCount: 1 }, { id: 'long', pageCount: 2 }]);
  const { PlannedSessionPrintPages } = await vite.ssrLoadModule('/src/components/training/PlannedSessionPrint.jsx');
  const spaceZones = [
    { slot_id: 'main-0', x: 8, y: 12, w: 25, h: 20, color: 'blue' },
    { slot_id: 'main-1', x: 44, y: 32, w: 20, h: 28, color: 'red' },
  ];
  const renderSpace = (space_zones) => renderToStaticMarkup(React.createElement(PlannedSessionPrintPages, {
    editor: { ...long.editor, session_date: '2026-12-13', header: {} },
    selected: { team_name: 'Equipo', label: '2026/27' },
    roster: [], availability: {}, positionById: new Map(),
    distribution: { formation_key: null, player_layout: [], space_zones },
    fieldDimensions: { length_m: 105, width_m: 60 },
    exerciseDimensions: { 'main-0': { length_m: 25, width_m: 12 }, 'main-1': { length_m: 21, width_m: 17 } },
  }));
  const withSpace = renderSpace(spaceZones);
  assert.match(withSpace, /planned-distribution-space-summary">2 ejercicios/);
  assert.match(withSpace, /105 × 60 m/);
  assert.match(withSpace, /planned-distribution-zone-blue[^>]*left:8%;top:12%;width:25%;height:20%[^>]*><span>E2<\/span>/);
  assert.match(withSpace, /planned-distribution-zone-red[^>]*left:44%;top:32%;width:20%;height:28%[^>]*><span>E3<\/span>/);
  assert.match(renderSpace([]), /planned-distribution-space-summary">0 ejercicios/);
  const { Activity } = await vite.ssrLoadModule('/src/components/FreeActivityClassificationList.jsx');
  const renderClassification = (kind, canWrite, correctionsSupported) => renderToStaticMarkup(React.createElement(Activity, {
    item: { id: 'one', kind, displayName: 'Actividad realizada', effectiveClassification: { task_type: 'rondos' } },
    canWrite, correctionsSupported,
  }));
  for (const kind of ['free', 'library_task']) {
    assert.match(renderClassification(kind, true, true), /Guardar clasificación/);
    assert.doesNotMatch(renderClassification(kind, false, true), /Guardar clasificación/);
  }
  assert.doesNotMatch(renderClassification('library_task', true, false), /Guardar clasificación/);
  const printCss = readFileSync(new URL('../components/training/plannedSessionPrint.css', import.meta.url), 'utf8');
  const adapterSource = readFileSync(new URL('./seasonMemoryTrainingPdf.jsx', import.meta.url), 'utf8');
  assert.match(adapterSource, /leagueLogoUrl/,
    'la captura reutiliza el escudo superior derecho de la impresión base');
  assert.match(adapterSource, /GLOBAL_FOOTER_MM/,
    'la captura reserva una franja independiente para la numeración global');
  assert.match(printCss, /\.planned-print-task-content[^}]*min-height:\s*0/,
    'el contenido del ejercicio puede encogerse sin invadir el pie');
  assert.match(printCss, /\.planned-print-exercise-foot[^}]*flex:\s*0 0 auto/,
    'el pie del ejercicio conserva su propia caja');
  assert.match(adapterSource, /signal/, 'la captura puede cancelarse durante una exportaciÃ³n');
  assert.match(adapterSource, /beforeDownload/, 'la captura permite revalidar permisos antes de descargar');
  assert.match(adapterSource, /onProgress/, 'la captura informa del progreso de sesiones');
  assert.match(readFileSync(new URL('./SeasonMemoryPanel.jsx', import.meta.url), 'utf8'), /import\.meta\.env\.DEV/, 'la instrumentación queda limitada a desarrollo');
  console.log('seasonMemoryTrainingPdf: page count and original-card adapter OK');
} finally {
  await vite.close();
}
