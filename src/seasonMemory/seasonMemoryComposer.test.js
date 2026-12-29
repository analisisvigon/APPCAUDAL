import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { composeSeasonMemoryPdf } from './seasonMemoryComposer.js';
import { buildMicrocycleMethodology } from '../utils/microcycleMethodology.js';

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
const methodologyAnalysis = { ...analysis, microcycles: [{ ...analysis.microcycles[0], key: '1' }],
  activities: [{ id: 'activity-1', mc: 1, sessionId: 's-1', minutes: 45, typeKey: 'technical',
    effectiveClassification: { game_phase: 'offensive', game_moment: 'creation' } }],
  types: [{ key: 'technical', label: 'Técnica', count: 1 }],
  phases: [{ key: 'offensive', label: 'Ofensiva', count: 1 }],
  moments: [{ key: 'offensive:creation', label: 'Creación', count: 1 }] };
const methodologyPdf = composeSeasonMemoryPdf({ context, rosterData: { active: [player], historical: [player] },
  training: { ...training, analysis: methodologyAnalysis, methodology: buildMicrocycleMethodology(methodologyAnalysis) }, model });
const comparisonPage = methodologyPdf.internal.pages.findIndex((page) => page?.some((line) => line.includes('Comparativa') && line.includes('Tipolog')));
assert.ok(comparisonPage > 0, 'las tablas comparativas se generan con metodología acreditada');
methodologyPdf.setPage(comparisonPage);
assert.equal(Math.round(methodologyPdf.internal.pageSize.getWidth()), 297, 'las comparativas usan A4 horizontal');
const separatorPage = methodologyPdf.seasonMemoryMicrocyclePageMap.get('mc:1');
const separatorSource = methodologyPdf.internal.pages[separatorPage].join('');
for (const label of ['TIPOLOGÍAS', 'FASES DEL JUEGO', 'MOMENTOS DEL JUEGO', 'Técnica', 'Ofensiva', 'Creación'])
  assert.ok(separatorSource.includes(label), `el separador recupera ${label} del análisis metodológico`);
assert.ok(separatorSource.includes('100 %'), 'el separador conserva el porcentaje del denominador metodológico');
const emptyHistoryBaseline = composeSeasonMemoryPdf({ context, rosterData: { active: [], historical: [] }, training, model });
const longNameRoster = Array.from({ length: 26 }, (_, index) => ({
  globalPlayerId: `long-name-${index}`, name: `Jugador ${index + 1} con apellido largo`,
  shirtName: index === 4 ? 'ALI AL GHARABI' : `Jugador ${index + 1}`,
  number: index + 1, ageYears: 20, specificPositionLabel: 'Mediocentro',
  primaryNaturalPosition: index < 2 ? 'goalkeeper' : index < 10 ? 'defender' : index < 16 ? 'midfielder' : 'forward',
  membershipType: index === 4 ? 'first_team' : index === 12 ? 'academy' : 'regular',
}));
const longNamePdf = composeSeasonMemoryPdf({ context, rosterData: { active: longNameRoster, historical: [] }, training, model });
const longNamePages = longNamePdf.internal.pages.filter((page) => page?.some((line) => line.includes('Plantilla activa')));
assert.equal(longNamePages.length, 1, '26 jugadores con nombres largos y dos refuerzos caben en una página');
assert.ok(longNamePages[0].join('').includes('ALI') && longNamePages[0].join('').includes('GHARABI'),
  'se prioriza el nombre deportivo registrado, incluso al distribuirlo en varias líneas');

const cardsPdf = composeSeasonMemoryPdf({
  context,
  rosterData: { active: [player], historical: [player] },
  training,
  model,
  trainingCards: [{ id: 's-1', pageCount: 2 }],
});
assert.equal(cardsPdf.seasonMemoryTrainingPageMap.get('s-1'), 13, 'la ficha sigue al índice y al separador del microciclo');
cardsPdf.setPage(13);
assert.ok(Math.abs(cardsPdf.internal.pageSize.getWidth() - 297) < 0.01);
assert.ok(Math.abs(cardsPdf.internal.pageSize.getHeight() - 210) < 0.01);
cardsPdf.setPage(14);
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
assert.deepEqual(starts, [13, 14, 16, 18, 20, 21], 'seis sesiones conservan su correspondencia tras los separadores');
starts.forEach((page) => { consecutivePdf.setPage(page); assert.ok(Math.abs(consecutivePdf.internal.pageSize.getWidth() - 297) < 0.01); });
const longSessions = Array.from({ length: 201 }, (_, index) => ({
  id: `long-${index}`, session_date: `2026-09-${String(index % 28 + 1).padStart(2, '0')}`,
  session_number: index + 1, mc_number: index === 200 ? null : Math.floor(index / 4) + 1,
  minutes: 60, taskCount: 2,
}));
const longPdf = composeSeasonMemoryPdf({ context, rosterData: { active: [], historical: [] },
  training: { sessions: longSessions, realizedCount: 201, minutes: 12060 }, model,
  trainingCards: longSessions.map(({ id }) => ({ id, pageCount: 1 })) });
assert.equal(longPdf.seasonMemoryTrainingPageMap.size, 201);
assert.equal(longPdf.seasonMemoryMicrocyclePageMap.size, 51);
assert.equal(new Set([...longPdf.seasonMemoryTrainingPageMap.values()]).size, 201);
const internalTargets = new Set(Array.from({ length: longPdf.getNumberOfPages() }, (_, index) =>
  longPdf.internal.getPageInfo(index + 1).pageContext.annotations || []).flat()
  .filter((annotation) => annotation.type === 'link').map((annotation) => annotation.options?.pageNumber));
for (const page of longPdf.seasonMemoryMicrocyclePageMap.values()) assert.ok(internalTargets.has(page), `microciclo en página ${page} enlazado`);
for (const count of [25, 26, 30, 35, 45]) {
  const active = Array.from({ length: count }, (_, index) => ({
    globalPlayerId: `qa-${count}-${index}`,
    name: `QA_PLAYER_${String(index + 1).padStart(2, '0')}`,
    shirtName: `QA_PLAYER_${String(index + 1).padStart(2, '0')}`,
    number: index + 1,
    ageYears: 18 + index % 8,
    primaryNaturalPosition: count === 25 ? (index < 2 ? 'goalkeeper' : index < 10 ? 'defender' : index < 16 ? 'midfielder' : 'forward') : ['goalkeeper', 'defender', 'midfielder', 'forward'][index % 4],
    specificPositionLabel: 'Posición',
    membershipType: index === 3 ? 'first_team' : index === 7 ? 'academy' : 'regular',
  }));
  const rosterPdf = composeSeasonMemoryPdf({ context, rosterData: { active, historical: [] }, training, model });
  const pageSources = rosterPdf.internal.pages.slice(1).map((page) => Array.isArray(page) ? page.join('') : String(page));
  const pdfSource = pageSources.join('\n');
  assert.ok(pageSources.every((sourceRow) => sourceRow.trim().length > 100), `${count} jugadores: no genera páginas vacías`);
  for (const row of active) assert.equal(pdfSource.split(row.shirtName).length - 1, 1, `${count} jugadores: ${row.shirtName} aparece una vez`);
  assert.match(pdfSource, /Refuerzo.*primer equipo|Refuerzo.*cantera/, `${count} jugadores: identifica refuerzos CTS`);
  assert.ok(rosterPdf.getNumberOfPages() >= emptyHistoryBaseline.getNumberOfPages(), `${count} jugadores: el capítulo se pagina sin abortar`);
  const activeRosterPages = pageSources.filter((sourceRow) => /Plantilla activa/.test(sourceRow));
  assert.ok(activeRosterPages.length >= 1 && activeRosterPages.length <= 3, `${count} jugadores: páginas de plantilla acotadas (${activeRosterPages.length})`);
  if (count === 25) {
    assert.equal(activeRosterPages.length, 1, '2 porteros, 8 defensas, 6 centrocampistas y 9 delanteros en una p?gina');
    assert.equal(pageSources.findIndex((sourceRow) => /Plantilla activa/.test(sourceRow)) + 1, 5);
    assert.match(pageSources[4], /25/);
    assert.match(pageSources[4], /05 \/ /);
    const indexLinks = rosterPdf.internal.getPageInfo(2).pageContext.annotations.filter((annotation) => annotation.type === 'link');
    assert.equal(indexLinks[2].options.pageNumber, 6, 'el ?ndice dirige al cap?tulo Jugadores tras la plantilla de una p?gina');
  }
  if (count === 26) assert.equal(activeRosterPages.length, 1, '26 jugadores caben en una p?gina con cinco columnas y tarjetas compactas');
  const lastRosterPage = pageSources.findLastIndex((sourceRow) => /Plantilla activa/.test(sourceRow));
  const nextChapterPage = pageSources.findIndex((sourceRow) => /JUGADORES/.test(sourceRow));
  assert.ok(nextChapterPage > lastRosterPage, `${count} jugadores: el capítulo siguiente empieza tras la plantilla paginada`);
}
console.log(`seasonMemoryComposer: ${pdf.getNumberOfPages()} páginas, orientaciones vertical/horizontal OK`);
