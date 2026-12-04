import assert from 'node:assert/strict';
import { composeSeasonMemoryPdf } from './seasonMemoryComposer.js';

const context = { id: 'cts-1', teamId: 'team-1', clubId: 'club-1', seasonId: 'season-1', displayName: 'Al-Madina SC Sub-23', teamName: 'Al-Madina SC Sub-23', seasonLabel: '2026/2027' };
const player = { globalPlayerId: 'p-1', name: 'Jugador Uno', shirtName: 'Uno', number: 3, ageYears: 20, specificPositionLabel: 'Mediocentro', foot: 'Derecho', training: { total: 4, participated: 3, participationPercentage: 75, counts: { adapted: 1, first_team: 0 } }, competition: { played: 1, minutes: { value: 90 }, starts: { value: 1 }, goals: { value: 0 }, assists: { value: 0 } } };
const training = { realizedCount: 1, minutes: 75, sessions: [{ id: 's-1', session_date: '2026-11-30', session_number: 3, minutes: 75, taskCount: 2, mc_number: 1 }] };
const model = { totals: { played: 0, wins: 0, draws: 0, losses: 0 }, competitions: [], matches: [], matchCards: [] };

const pdf = composeSeasonMemoryPdf({ context, rosterData: { active: [player], historical: [player] }, training, model });
assert.ok(Math.abs(pdf.internal.pageSize.getWidth() - 210) < 0.01);
assert.ok(Math.abs(pdf.internal.pageSize.getHeight() - 297) < 0.01);
assert.ok(pdf.getNumberOfPages() >= 10, 'la memoria incluye portada, índice y capítulos aunque no haya partidos');
pdf.setPage(11);
assert.ok(Math.abs(pdf.internal.pageSize.getWidth() - 297) < 0.01, 'las páginas de sesiones son A4 horizontales');
assert.ok(Math.abs(pdf.internal.pageSize.getHeight() - 210) < 0.01);

const cardsPdf = composeSeasonMemoryPdf({
  context,
  rosterData: { active: [player], historical: [player] },
  training,
  model,
  trainingCards: [{ id: 's-1', pageCount: 2 }],
});
assert.equal(cardsPdf.seasonMemoryTrainingPageMap.get('s-1'), 12, 'la ficha comienza después de la portada y el índice reales');
cardsPdf.setPage(12);
assert.ok(Math.abs(cardsPdf.internal.pageSize.getWidth() - 297) < 0.01);
assert.ok(Math.abs(cardsPdf.internal.pageSize.getHeight() - 210) < 0.01);
cardsPdf.setPage(13);
assert.ok(Math.abs(cardsPdf.internal.pageSize.getWidth() - 297) < 0.01, 'las fichas de dos páginas mantienen orientación horizontal');
console.log(`seasonMemoryComposer: ${pdf.getNumberOfPages()} páginas, orientaciones vertical/horizontal OK`);
