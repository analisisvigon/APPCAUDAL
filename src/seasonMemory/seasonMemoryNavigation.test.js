import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const source = readFileSync(new URL('./SeasonMemoryPanel.jsx', import.meta.url), 'utf8');
const handler = source.slice(source.indexOf('async function exportCustomPdf'), source.indexOf('if (!allowed || !sessionUserId)'));
const state = [];
let reads = 0;
const context = { id: 'cts', clubId: 'club', displayName: 'Equipo', seasonLabel: '2026/2027' };
const exportRunRef = { current: null };
const noop = () => {};
const env = {
  canRetryExport: true, exportRunRef, context, sessionUserId: 'owner',
  beginExport: () => (exportRunRef.current = { controller: new AbortController() }),
  setState: (value) => state.push(value), setError: noop, reportExportProgress: noop,
  client: { rpc: async () => ({ data: [{ user_id: 'owner', club_id: 'club', role: 'owner', is_active: true }] }) },
  loadRealSeasonMemoryContexts: async () => [context], loadCrest: noop,
  loadRealSeasonMemorySnapshot: async () => { if (++reads === 1) throw new Error('red'); return {}; },
  buildRealSeasonMemory: () => ({}),
  composeSeasonMemoryPdfSelected: () => ({ output: () => new ArrayBuffer(0) }),
  addSeasonMemoryPageNumbers: noop, revalidateExport: noop, Blob,
  URL: { createObjectURL: () => 'blob:test', revokeObjectURL: noop },
  document: { createElement: () => ({ click: () => state.push('download'), remove: noop }), body: { appendChild: noop } },
  window: { setTimeout: noop },
};
const run = runInNewContext(`${handler}\nexportCustomPdf`, env);
const options = { selectedChapters: ['competitions'], includeCover: false };
await Promise.all([run(options), run(options)]);
assert.deepEqual(state, ['generating', 'generationError']);
assert.equal(exportRunRef.current, null);
await run(options);
assert.deepEqual(state, ['generating', 'generationError', 'generating', 'download', 'ready']);
assert.match(source, /canRetryExport = open.*state === 'generationError'/);
assert.match(source, /mountedRef\.current = true;\s*return \(\) =>/);
assert.doesNotMatch(handler, /setSnapshot\(/, 'una exportación parcial no sustituye el modelo completo de la interfaz');

const vite = await createServer({ configFile: false, esbuild: { jsx: 'automatic' }, server: { middlewareMode: true }, appType: 'custom' });
try {
  const { SeasonMemoryHeader } = await vite.ssrLoadModule('/src/seasonMemory/SeasonMemoryNavigation.jsx');
  for (const disabled of [true, false]) {
    const html = renderToStaticMarkup(React.createElement(SeasonMemoryHeader, {
      context, fullExportDisabled: disabled, customExportDisabled: disabled, onExportCustom: noop,
    }));
    const buttons = [...html.matchAll(/<button([^>]*)>Exportación personalizada<\/button>/g)];
    assert.equal(buttons.length, 1, 'el encabezado presenta una única acción de exportación selectiva');
    assert.equal(buttons[0][1].includes('disabled=""'), disabled);
  }
} finally {
  await vite.close();
}
console.log('seasonMemoryNavigation: retry, duplicate submission, partial export and header render passed');
