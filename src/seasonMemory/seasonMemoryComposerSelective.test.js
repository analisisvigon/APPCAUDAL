import assert from 'node:assert/strict';
import { composeSeasonMemoryPdf, composeSeasonMemoryPdfSelected } from './seasonMemoryComposer.js';
import { aggregateTrainingObjectives } from '../utils/groupTrainingObjectives.js';

const context = { id: 'cts-selective', displayName: 'Equipo', teamName: 'Equipo', seasonLabel: '2026/2027' };
const model = { totals: { played: 0, wins: 0, draws: 0, losses: 0 }, competitions: [], matches: [] };
const training = { realizedCount: 1, minutes: 40, sessions: [{ id: 'session-1', session_date: '2026-12-01', session_number: 1, minutes: 40, taskCount: 0, mc_number: 1 }] };

const groupPdf = composeSeasonMemoryPdfSelected({ context, rosterData: { active: [], historical: [] }, training, model, selectedChapters: ['group'], includeCover: false, includeIndex: true });
assert.equal(groupPdf.getNumberOfPages(), 3, 'solo se compone el capítulo solicitado y el índice');
groupPdf.setPage(1); assert.equal(Math.round(groupPdf.internal.pageSize.getWidth()), 210);

const sessionsPdf = composeSeasonMemoryPdfSelected({ context, rosterData: { active: [], historical: [] }, training, model, selectedChapters: ['sessions'], trainingCards: [{ id: 'session-1', pageCount: 1 }], includeCover: false, includeIndex: false });
assert.equal(sessionsPdf.seasonMemoryTrainingPageMap.get('session-1'), 3);
sessionsPdf.setPage(3); assert.equal(Math.round(sessionsPdf.internal.pageSize.getWidth()), 297);
const activities = [
  { id: 'a', minutes: 20, mc: 1, date: '2026-12-01', sessionId: 'session-1' },
  { id: 'b', minutes: null, mc: 9, date: '2026-12-08', sessionId: 'session-2' },
];
const entries = Array.from({ length: 42 }, (_, index) => ({
  id: String(index), name: `Objetivo único ${index}`, family_id: 'attack', family_name: 'Ataque organizado',
}));
const cycles = Array.from({ length: 9 }, (_, index) => ({
  key: String(index + 1), label: `MC ${index + 1}`, minutes: 40,
  count: index === 1 ? 0 : 1, sessions: 1, from: '2026-12-01', to: '2026-12-01',
}));
const withObjectives = { ...training, analysis: { sessionCount: 1, minutes: 40, activityCount: 2, microcycles: cycles },
  objectives: aggregateTrainingObjectives(activities, new Map([['a', { effective_selection: entries }],
    ['b', { effective_selection: [entries.at(-1)] }]])) };
const input = { context, rosterData: { active: [], historical: [] }, training: withObjectives, model };
const compactTraining = { ...withObjectives, objectives: aggregateTrainingObjectives(activities,
  new Map([['a', { effective_selection: entries.slice(0, 8) }]])) };
const compact = composeSeasonMemoryPdfSelected({ ...input, training: compactTraining,
  selectedChapters: ['group'], includeCover: false });
const ranking = compact.internal.pages.find(page => page?.some(line => line.includes('(Ranking de objetivos)')));
assert.ok(ranking?.some(line => line.includes('(Objetivos de entrenamiento)')));
for (let index = 0; index < 8; index++)
  assert.ok(ranking.some(line => line.includes(`(Objetivo único ${index})`)), 'todo el ranking corto queda en la misma página');
assert.ok(!compact.internal.pages.flat().join('\n').includes('Ranking de objetivos · continuación'));
const selective = composeSeasonMemoryPdfSelected({ ...input, selectedChapters: ['group'], includeCover: false });
const full = composeSeasonMemoryPdf(input);
for (const pdf of [selective, full]) {
  const stream = pdf.internal.pages.flat().join('\n');
  assert.match(stream, /Objetivos de entrenamiento/);
  assert.match(stream, /Ataque organizado/);
  assert.match(stream, /Objetivo único 41/);
  assert.match(stream, /Minutos asociados por microciclo/);
  assert.match(stream, /Intensidad de objetivos por microciclo/);
  assert.match(stream, /Ranking de objetivos/);
  assert.match(stream, /Ranking de objetivos · continuación/);
  assert.match(stream, /Último MC/);
  assert.match(stream, /MC 1/);
  assert.match(stream, /MC 9/);
  assert.match(stream, /Sin datos acreditados/);
}
const rankedIds = selective.internal.pages.filter(page => page?.some(line => line.includes('(Ranking de objetivos')))
  .flatMap(page => [...page.join('\n').split(/\(Familias trabajadas\)|\(Intensidad de objetivos por microciclo\)/)[0]
    .matchAll(/\(Objetivo único (\d+)\)/g)].map(match => Number(match[1])));
assert.deepEqual([...rankedIds].sort((a, b) => a - b), entries.map((_, index) => index));
assert.ok(selective.getNumberOfPages() > groupPdf.getNumberOfPages(), 'las filas de objetivos se paginan');
console.log('seasonMemoryComposerSelective: chapters, optional cover/index and mixed orientation OK');
