import assert from 'node:assert/strict';
import { createServer } from 'vite';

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
  console.log('seasonMemoryTrainingPdf: page count and original-card adapter OK');
} finally {
  await vite.close();
}
