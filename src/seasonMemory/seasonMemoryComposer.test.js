import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { composeSeasonMemoryPdf } from './seasonMemoryComposer.js';

const context = { id: 'cts-1', teamId: 'team-1', clubId: 'club-1', seasonId: 'season-1', displayName: 'Al-Madina SC Sub-23', teamName: 'Al-Madina SC Sub-23', seasonLabel: '2026/2027' };
const player = { globalPlayerId: 'p-1', name: 'Jugador Uno', shirtName: 'Uno', number: 3, ageYears: 20, specificPositionLabel: 'Mediocentro', foot: 'Derecho', training: { total: 4, participated: 3, participationPercentage: 75, counts: { adapted: 1, first_team: 0 } }, competition: { played: 1, minutes: { value: 90 }, starts: { value: 1 }, goals: { value: 0 }, assists: { value: 0 } } };
const training = { realizedCount: 1, minutes: 75, sessions: [{ id: 's-1', session_date: '2026-11-30', session_number: 3, minutes: 75, taskCount: 2, mc_number: 1 }] };
const model = { totals: { played: 0, wins: 0, draws: 0, losses: 0 }, competitions: [], matches: [], matchCards: [] };

const analysis = {
  sessionCount: 2, minutes: 95, activityCount: 4, phaseActivityCount: 3, momentActivityCount: 2,
  types: [{ label: 'Posesión', count: 2, color: '#2563eb', minutes: 50 }],
  phases: [{ label: 'Ataque', count: 2, color: '#16a34a', minutes: 45 }],
  moments: [{ label: 'Inicio', count: 1, color: '#f59e0b', minutes: 20 }],
  quality: { missingType: 0, missingPhase: 1, missingMoment: 2, indeterminate: 0 },
  microcycles: [{ key: 'mc:1', label: 'Microciclo 1', from: '2026-11-30', to: '2026-11-30', sessions: 2, count: 4, minutes: 95 }],
  microcycleBreakdown: [{ key: 'mc:1',
    types: [{ label: 'Posesión', count: 2, color: '#2563eb' }], phases: [{ label: 'Ataque', count: 2, color: '#16a34a' }], moments: [{ label: 'Inicio', count: 1, color: '#f59e0b' }] }],
};
const source = readFileSync(new URL('./seasonMemoryComposer.js', import.meta.url), 'utf8');
assert.match(source, /addMicrocycleComparisonCards/, 'la comparativa por microciclo permanece en el compositor');
assert.match(source, /Periodo analizado/, 'el periodo analizado permanece en el capitulo 05');
assert.match(source, /media.*sesion/, 'la duracion media por microciclo permanece en el PDF');
assert.doesNotMatch(source, /undefined sesiones|NaN minutos/, 'el compositor no imprime valores artificiales de microciclos');

const pdf = composeSeasonMemoryPdf({ context, rosterData: { active: [player], historical: [player] }, training, model });
assert.ok(Math.abs(pdf.internal.pageSize.getWidth() - 210) < 0.01);
assert.ok(Math.abs(pdf.internal.pageSize.getHeight() - 297) < 0.01);
assert.ok(pdf.getNumberOfPages() >= 10, 'la memoria incluye portada, índice y capítulos aunque no haya partidos');
pdf.setPage(11);
assert.ok(Math.abs(pdf.internal.pageSize.getWidth() - 297) < 0.01, 'las páginas de sesiones son A4 horizontales');
assert.ok(Math.abs(pdf.internal.pageSize.getHeight() - 210) < 0.01);

const analysisPdf = composeSeasonMemoryPdf({ context, rosterData: { active: [player], historical: [player] }, training: { ...training, analysis, realizedCount: 2, minutes: 95 }, model });
assert.ok(analysisPdf.getNumberOfPages() > pdf.getNumberOfPages(), 'la comparativa detallada genera contenido adicional sin perder datos');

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

const consecutiveRows = Array.from({ length: 6 }, (_, index) => ({
  id: `session-${index + 1}`, session_date: `2026-12-${String(index + 1).padStart(2, '0')}`,
  session_number: index + 1, minutes: 40 + index, taskCount: 1, mc_number: index < 3 ? 1 : 2,
}));
const consecutivePdf = composeSeasonMemoryPdf({
  context,
  rosterData: { active: [player], historical: [player] },
  training: { realizedCount: 6, minutes: 255, sessions: consecutiveRows },
  model,
  trainingCards: consecutiveRows.map((row, index) => ({ id: row.id, pageCount: index % 2 ? 2 : 1 })),
});
const starts = consecutiveRows.map((row) => consecutivePdf.seasonMemoryTrainingPageMap.get(row.id));
assert.deepEqual(starts, [12, 13, 15, 16, 18, 19], 'seis sesiones consecutivas conservan su correspondencia y páginas físicas');
starts.forEach((page) => { consecutivePdf.setPage(page); assert.ok(Math.abs(consecutivePdf.internal.pageSize.getWidth() - 297) < 0.01); });
console.log(`seasonMemoryComposer: ${pdf.getNumberOfPages()} páginas, orientaciones vertical/horizontal OK`);
