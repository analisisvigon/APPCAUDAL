import assert from 'node:assert/strict';
import { composeSeasonMemoryPdfSelected } from './seasonMemoryComposer.js';

const context = { id: 'cts-selective', displayName: 'Equipo', teamName: 'Equipo', seasonLabel: '2026/2027' };
const model = { totals: { played: 0, wins: 0, draws: 0, losses: 0 }, competitions: [], matches: [] };
const training = { realizedCount: 1, minutes: 40, sessions: [{ id: 'session-1', session_date: '2026-12-01', session_number: 1, minutes: 40, taskCount: 0, mc_number: 1 }] };

const groupPdf = composeSeasonMemoryPdfSelected({ context, rosterData: { active: [], historical: [] }, training, model, selectedChapters: ['group'], includeCover: false, includeIndex: true });
assert.equal(groupPdf.getNumberOfPages(), 4, 'solo se compone el capítulo solicitado y el índice');
groupPdf.setPage(1); assert.equal(Math.round(groupPdf.internal.pageSize.getWidth()), 210);

const sessionsPdf = composeSeasonMemoryPdfSelected({ context, rosterData: { active: [], historical: [] }, training, model, selectedChapters: ['sessions'], trainingCards: [{ id: 'session-1', pageCount: 1 }], includeCover: false, includeIndex: false });
assert.equal(sessionsPdf.seasonMemoryTrainingPageMap.get('session-1'), 3);
sessionsPdf.setPage(3); assert.equal(Math.round(sessionsPdf.internal.pageSize.getWidth()), 297);
console.log('seasonMemoryComposerSelective: chapters, optional cover/index and mixed orientation OK');
