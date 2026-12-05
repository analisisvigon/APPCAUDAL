import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { readFileSync } from 'node:fs';

const vite = await createServer({ configFile: false, esbuild: { jsx: 'automatic' }, server: { middlewareMode: true }, appType: 'custom' });
try {
  const { seasonMemoryTrainingCardPageCount, seasonMemoryTrainingCards } = await vite.ssrLoadModule('/src/seasonMemory/seasonMemoryTrainingPdf.jsx');
  const short = { id: 'short', editor: { slots: [{ id: 'one', phase: 'activation', items: [{ id: 'item', kind: 'free', description: 'Corto' }] }] } };
  const long = { id: 'long', editor: { slots: [
    { id: 'activation', phase: 'activation', items: [{ id: 'a', kind: 'free', description: 'Activación' }] },
    ...Array.from({ length: 5 }, (_, index) => ({ id: `main-${index}`, phase: 'main', items: [{ id: `m-${index}`, kind: 'free', description: 'Ejercicio' }] })),
  ] } };
  assert.equal(seasonMemoryTrainingCardPageCount(short), 1, 'una ficha breve ocupa una página');
  assert.equal(seasonMemoryTrainingCardPageCount(long), 2, 'una ficha larga mantiene el máximo de dos páginas');
  assert.deepEqual(seasonMemoryTrainingCards([short, long]), [{ id: 'short', pageCount: 1 }, { id: 'long', pageCount: 2 }]);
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
