import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildCompletedStatsMinutesUpdates,
  getStatsMatchDurationMinutes,
  isStatsMatchCompleted,
  resolveCompletedStatsMinutes,
  resolveStatsWorkingMinutes,
} from './statsWorkingMinutes.js';

const starterWithoutMinutes = resolveStatsWorkingMinutes({ role: 'Titular', minutes: '' });
assert.deepEqual(
  starterWithoutMinutes,
  { value: 90, isUnconfirmedStarterValue: true },
  'A: STAFF propone 90 para un titular sin minutos registrados',
);

assert.equal(getStatsMatchDurationMinutes({}), 90, 'la duración canónica de un partido normal es 90');
assert.equal(getStatsMatchDurationMinutes({ officialDuration: 45 }), 45, 'una duración persistida inferior a 90 no se sustituye por un partido imaginario de 90');
assert.equal(getStatsMatchDurationMinutes({ officialDuration: 120 }), 120, 'una duración oficial explícita prevalece');
assert.equal(getStatsMatchDurationMinutes({ incidentProjectionDuration: 120, statsPlayerData: { A: { minutes: '65' } } }), 120, 'la duración acreditada de incidencias sobrevive a una reducción de minutos por expulsión');
assert.equal(getStatsMatchDurationMinutes({ incidentProjectionDuration: 90, statsPlayerData: { A: { minutes: '120' } } }), 90, 'los minutos individuales no cambian la duración bloqueada');
assert.equal(getStatsMatchDurationMinutes({ statsPlayerData: { A: { minutes: '105' } } }), 105, 'la evidencia real superior amplía la duración');

const matchDayNoon = new Date(2026, 8, 9, 12, 0, 0);
assert.equal(isStatsMatchCompleted({ date: '2026-09-09', statsGoalEvents: [{ type: 'Gol a favor' }] }, matchDayNoon), false, 'un gol en directo no cierra el partido el mismo día');
assert.equal(isStatsMatchCompleted({ date: '2026-09-09', status: 'Finalizado' }, matchDayNoon), true, 'un estado final explícito sí confirma el cierre');
assert.equal(isStatsMatchCompleted({ date: '2026-09-08', homeScore: 1, awayScore: 0 }, matchDayNoon), true, 'un partido histórico con marcador consta como completado');
assert.equal(isStatsMatchCompleted({ date: '2026-09-10', status: 'Finalizado' }, matchDayNoon), false, 'una fecha futura nunca confirma minutos reales');

const completedUpdates = (lineup, statsPlayerData, matchCompleted = true, match = {}) => (
  buildCompletedStatsMinutesUpdates({ lineup, statsPlayerData, matchCompleted, match })
);

const resolvedHistoryMinutes = ({
  playerName,
  minutes,
  lineup,
  statsPlayerData,
  matchCompleted = true,
  match = {},
}) => resolveCompletedStatsMinutes({
  playerName,
  minutes,
  lineup,
  statsPlayerData,
  matchCompleted,
  match,
});

assert.equal(
  resolvedHistoryMinutes({
    playerName: 'Titular completo',
    minutes: null,
    lineup: ['Titular completo'],
    statsPlayerData: { 'Titular completo': { role: 'Titular', minutes: null, replacementName: '' } },
  }),
  90,
  'A: a starter who completes the match is shown as 90 minutes, not 0',
);
assert.equal(
  resolvedHistoryMinutes({
    playerName: 'Titular 82',
    minutes: '82',
    lineup: ['Titular 82'],
    statsPlayerData: { 'Titular 82': { role: 'Titular', minutes: '82', replacementName: 'Suplente 8' } },
  }),
  82,
  'B: un titular sustituido conserva sus 82 minutos explícitos',
);
assert.equal(
  resolvedHistoryMinutes({
    playerName: 'Suplente 20',
    minutes: '20',
    lineup: ['Titular 70'],
    statsPlayerData: {
      'Titular 70': { role: 'Titular', minutes: '70', replacementName: 'Suplente 20' },
      'Suplente 20': { role: 'Suplente', minutes: '20' },
    },
  }),
  20,
  'C: un suplente conserva los 20 minutos registrados',
);
assert.equal(
  resolvedHistoryMinutes({
    playerName: 'Titular cero',
    minutes: '0',
    lineup: ['Titular cero'],
    statsPlayerData: { 'Titular cero': { role: 'Titular', minutes: '0', replacementName: '' } },
  }),
  0,
  'D: un cero explícito se conserva y no se reinterpreta como 90',
);
assert.equal(
  resolvedHistoryMinutes({
    playerName: 'Sin evidencia',
    minutes: null,
    lineup: [],
    statsPlayerData: { 'Sin evidencia': { role: 'Suplente', minutes: null } },
  }),
  null,
  'E: NULL sin evidencia suficiente permanece desconocido y no se convierte silenciosamente en 0',
);

assert.deepEqual(
  completedUpdates(['Titular completo'], { 'Titular completo': { role: 'Titular', minutes: null, replacementName: '' } }),
  [{ playerName: 'Titular completo', minutes: 90, reason: 'starter_completed_match' }],
  'A: titular sin cambio y con partido terminado recibe la duración completa',
);
assert.deepEqual(
  completedUpdates(['Titular 77'], { 'Titular 77': { role: 'Titular', minutes: '77', replacementName: 'Suplente 77' }, 'Suplente 77': { role: 'Suplente', minutes: '13' } }),
  [],
  'B: titular que sale en 77 y su sustituto conservan 77/13',
);
assert.deepEqual(
  completedUpdates(['Titular 45'], { 'Titular 45': { role: 'Titular', minutes: '45', replacementName: 'Suplente 45' }, 'Suplente 45': { role: 'Suplente', minutes: '45' } }),
  [],
  'C/E: el cambio al descanso conserva 45 minutos para ambos',
);
assert.deepEqual(
  completedUpdates(['Titular 70'], { 'Titular 70': { role: 'Titular', minutes: '70', replacementName: 'Suplente 70' }, 'Suplente 70': { role: 'Suplente', minutes: null } }),
  [{ playerName: 'Suplente 70', minutes: 20, reason: 'substitute_completed_match' }],
  'D: suplente que entra en 70 y termina recibe 20 si faltaba su persistencia',
);
assert.deepEqual(
  completedUpdates(['Titular'], { Titular: { role: 'Titular', minutes: '90' }, 'No entra': { role: 'Suplente', minutes: null } }),
  [],
  'F: suplente que no entra no recibe 90',
);
assert.deepEqual(
  completedUpdates(['Titular'], { Titular: { role: 'Titular', minutes: '90' }, Fuera: { role: 'Fuera', minutes: null } }),
  [],
  'G: jugador fuera no recibe minutos',
);
assert.deepEqual(
  completedUpdates(['Titular planificado'], { 'Titular planificado': { role: 'Titular', minutes: null } }, false),
  [],
  'H: un XI planificado antes de terminar el partido no confirma participación',
);
assert.deepEqual(
  completedUpdates(['Titular confirmado'], { 'Titular confirmado': { role: 'Titular', minutes: '90' } }),
  [],
  'I: un full-match que ya tiene 90 permanece intacto',
);
assert.deepEqual(
  completedUpdates(['Borja Rodríguez'], { 'Borja Rodríguez': { role: 'Titular', minutes: null, replacement_name: null } }, true, { opponent: 'Salamanca CF UDS', date: '2026-09-09' }),
  [{ playerName: 'Borja Rodríguez', minutes: 90, reason: 'starter_completed_match' }],
  'J: Borja-Salamanca terminado se reconstruye como titular de 90 minutos',
);

assert.deepEqual(
  completedUpdates(['Titular ambiguo'], { 'Titular ambiguo': { role: 'Titular', minutes: null, replacementName: 'Entrante' } }),
  [],
  'fail-closed: una salida con minuto ausente no se inventa como full-match',
);

assert.deepEqual(
  completedUpdates(
    ['Titular completo A', 'Titular completo B', 'Titular completo C'],
    {
      'Titular completo A': { role: 'Titular', minutes: null, replacementName: '' },
      'Titular completo B': { role: 'Titular', minutes: '', replacementName: '' },
      'Titular completo C': { role: 'Titular', minutes: '   ', replacementName: '' },
    },
  ),
  [
    { playerName: 'Titular completo A', minutes: 90, reason: 'starter_completed_match' },
    { playerName: 'Titular completo B', minutes: 90, reason: 'starter_completed_match' },
    { playerName: 'Titular completo C', minutes: 90, reason: 'starter_completed_match' },
  ],
  'regresión histórica: varios titulares completos aceptan NULL, vacío y espacios en el mismo partido',
);

assert.deepEqual(
  completedUpdates(
    ['Completo', 'Sale 45', 'Sale 70'],
    {
      Completo: { role: 'Titular', minutes: '', replacementName: '' },
      'Sale 45': { role: 'Titular', minutes: '45', replacementName: 'Entra 45' },
      'Entra 45': { role: 'Suplente', minutes: '45', replacementName: '' },
      'Sale 70': { role: 'Titular', minutes: '70', replacementName: 'Entra 70' },
      'Entra 70': { role: 'Suplente', minutes: '20', replacementName: '' },
      'No entra': { role: 'Suplente', minutes: '', replacementName: '' },
      Fuera: { role: 'Fuera', minutes: '', replacementName: '' },
    },
  ),
  [{ playerName: 'Completo', minutes: 90, reason: 'starter_completed_match' }],
  'regresión histórica: la mezcla conserva cambios 45/70 y solo completa al titular sin salida',
);

const historicalMatchOne = completedUpdates(
  ['Histórico uno'],
  { 'Histórico uno': { role: 'Titular', minutes: '', replacementName: '' } },
  true,
  { date: '2026-08-01' },
);
const historicalMatchTwo = completedUpdates(
  ['Histórico dos'],
  { 'Histórico dos': { role: 'Titular', minutes: '90', replacementName: '' } },
  true,
  { date: '2026-08-08' },
);
assert.equal(historicalMatchOne.length, 1, 'varios partidos: el histórico pendiente genera su actualización');
assert.equal(historicalMatchTwo.length, 0, 'varios partidos: un 90 ya persistido permanece idempotente');
assert.equal(
  isStatsMatchCompleted({ date: '2026-09-12', homeScore: 3, awayScore: 2 }, new Date(2026, 8, 11, 12)),
  false,
  'un marcador cargado en un partido futuro no cierra minutos',
);

assert.deepEqual(
  resolveStatsWorkingMinutes({ role: 'Titular', minutes: '', matchDuration: 120 }),
  { value: 120, isUnconfirmedStarterValue: true },
  'la propuesta visual reutiliza la duración canónica recibida',
);

[null, undefined, '   '].forEach((minutes) => {
  assert.deepEqual(
    resolveStatsWorkingMinutes({ role: 'Titular', minutes }),
    { value: 90, isUnconfirmedStarterValue: true },
    'A: null, undefined y texto vacio reciben la misma propuesta',
  );
});

assert.deepEqual(
  resolveStatsWorkingMinutes({ role: 'Titular', minutes: '73' }),
  { value: '73', isUnconfirmedStarterValue: false },
  'B: un titular conserva sus minutos reales',
);
assert.deepEqual(
  resolveStatsWorkingMinutes({ role: 'Titular', minutes: '90' }),
  { value: '90', isUnconfirmedStarterValue: false },
  'B: un 90 ya confirmado se distingue del 90 de trabajo',
);

assert.deepEqual(
  resolveStatsWorkingMinutes({ role: 'Suplente', minutes: '' }),
  { value: '', isUnconfirmedStarterValue: false },
  'C: un suplente sin minutos no recibe 90',
);

assert.deepEqual(
  resolveStatsWorkingMinutes({ role: 'Suplente', minutes: '', substituteMinutes: 20 }),
  { value: 20, isUnconfirmedStarterValue: false },
  'los minutos calculados de una sustitucion siguen prevaleciendo',
);

assert.deepEqual(
  resolveStatsWorkingMinutes({ role: 'Suplente', minutes: '90' }),
  { value: '90', isUnconfirmedStarterValue: false },
  'G: Todos suplentes conserva un 90 real ya registrado',
);
assert.deepEqual(
  resolveStatsWorkingMinutes({ role: 'Suplente', minutes: starterWithoutMinutes.isUnconfirmedStarterValue ? '' : starterWithoutMinutes.value }),
  { value: '', isUnconfirmedStarterValue: false },
  'G: Todos suplentes elimina la propuesta no confirmada al dejar de ser titular',
);

const app = fs.readFileSync(new URL('../App.jsx', import.meta.url), 'utf8');
assert.match(app, /const persistCompletedMatchMinutes = async/);
assert.match(app, /matchCompleted:\s*forceCompleted,/);
assert.match(app, /\.update\(\{ minutes: String\(update\.minutes\) \}\)/);
assert.match(app, /await persistCompletedMatchMinutes\(completedMatch, \{/);
assert.match(app, /await persistCompletedMatchMinutes\(selectedMatch, \{ forceCompleted: true \}\)/);
const closePostSource = app.slice(app.indexOf('const closePostAnalysis = async'), app.indexOf('const addEventType = async'));
assert.match(closePostSource, /completedMatch = await loadMatchStatsData\(selectedMatch\.id\)/);
assert.match(closePostSource, /await persistCompletedMatchMinutes\(completedMatch, \{ forceCompleted: true \}\)/);
assert.ok(
  closePostSource.indexOf('await persistCompletedMatchMinutes') < closePostSource.indexOf("status: 'Revisado'"),
  'POST persiste los minutos completos antes de marcar el partido como revisado',
);
assert.match(app, /onFocus=\{\(\) => isStatsMatchCompleted\(selectedMatch\) && minutesInput\.isUnconfirmedStarterValue/);

const borjaBackfill = fs.readFileSync(
  new URL('../../supabase_backfill_borja_salamanca_full_match_minutes.sql', import.meta.url),
  'utf8',
);
const normalizedBorjaBackfill = borjaBackfill.replace(/\s+/g, ' ').trim();
const isUnrecordedMinutes = (value) => value == null || String(value).trim() === '';

assert.equal(isUnrecordedMinutes(null), true, 'backfill A: NULL es minutos no registrados');
assert.equal(isUnrecordedMinutes(''), true, 'backfill B: cadena vacía es minutos no registrados');
assert.equal(isUnrecordedMinutes('   '), true, 'backfill C: solo espacios son minutos no registrados');
assert.equal(isUnrecordedMinutes('0'), false, 'backfill D: 0 es un valor registrado');
assert.equal(isUnrecordedMinutes('90'), false, 'backfill E: 90 es un valor registrado');

assert.equal(
  normalizedBorjaBackfill.match(/nullif\(pg_catalog\.btrim\(stats\.minutes::text\), ''\) is null/g)?.length,
  2,
  'el guard compatible se aplica tanto al conteo como al UPDATE',
);
assert.doesNotMatch(normalizedBorjaBackfill, /stats\.minutes is null/i, 'no queda el guard estricto incompatible con producción');
assert.match(normalizedBorjaBackfill, /\(pg_catalog\.count\(\*\) filter \( where nullif\(pg_catalog\.btrim\(stats\.minutes::text\), ''\) is null \)\)::integer/i);
assert.match(normalizedBorjaBackfill, /\(pg_catalog\.count\(\*\) filter \( where pg_catalog\.btrim\(stats\.minutes::text\) = '90' \)\)::integer/i);

const classifyBackfillRun = (minutesRows) => {
  const candidateCount = minutesRows.filter(isUnrecordedMinutes).length;
  const alreadyCorrectedCount = minutesRows.filter((value) => String(value ?? '').trim() === '90').length;
  const action = candidateCount === 0 && alreadyCorrectedCount === 1
    ? 'already_corrected'
    : candidateCount === 1 && alreadyCorrectedCount === 0
      ? 'update'
      : 'abort';
  return { candidateCount, alreadyCorrectedCount, action };
};

assert.deepEqual(
  classifyBackfillRun(['']),
  { candidateCount: 1, alreadyCorrectedCount: 0, action: 'update' },
  'backfill F: Borja real con cadena vacía produce exactamente un candidato',
);
assert.deepEqual(
  classifyBackfillRun(['90']),
  { candidateCount: 0, alreadyCorrectedCount: 1, action: 'already_corrected' },
  'backfill G: tras persistir 90 la segunda ejecución es segura e idempotente',
);
assert.match(normalizedBorjaBackfill, /if candidate_count = 0 and already_corrected_count = 1 then raise notice .* return; end if;/i);
assert.match(normalizedBorjaBackfill, /if candidate_count <> 1 or already_corrected_count <> 0 then raise exception/i);

assert.match(normalizedBorjaBackfill, /player\.id = '2e0146e9-e9fc-45ad-b055-edc138a85f7e'::uuid/i);
assert.match(normalizedBorjaBackfill, /match_row\.date = date '2026-09-09'/i);
assert.match(normalizedBorjaBackfill, /lower\(pg_catalog\.btrim\(match_row\.opponent\)\) = pg_catalog\.lower\('Salamanca CF UDS'\)/i);
assert.match(normalizedBorjaBackfill, /lower\(pg_catalog\.btrim\(coalesce\(stats\.role, ''\)\)\) = 'titular'/i);
assert.match(normalizedBorjaBackfill, /nullif\(pg_catalog\.btrim\(coalesce\(stats\.replacement_name, ''\)\), ''\) is null/i);
assert.match(normalizedBorjaBackfill, /lineup\.scope = 'stats'/i);
assert.equal(normalizedBorjaBackfill.match(/update public\.partido_estadisticas_jugador stats/g)?.length, 1);
assert.match(normalizedBorjaBackfill, /update public\.partido_estadisticas_jugador stats set minutes = '90' from/i);

const globalDiagnosticSql = fs.readFileSync(
  new URL('../../supabase_diagnose_full_match_minutes_candidates.sql', import.meta.url),
  'utf8',
);
const globalBackfillSql = fs.readFileSync(
  new URL('../../supabase_backfill_safe_full_match_minutes.sql', import.meta.url),
  'utf8',
);
const normalizedGlobalDiagnostic = globalDiagnosticSql.replace(/\s+/g, ' ').trim();
const normalizedGlobalBackfill = globalBackfillSql.replace(/\s+/g, ' ').trim();

[globalDiagnosticSql, globalBackfillSql].forEach((sql) => {
  assert.doesNotMatch(
    sql,
    /pg_catalog\.(?:greatest|least)\s*\(/i,
    'GREATEST y LEAST no deben tratarse como funciones calificadas de pg_catalog',
  );
});
assert.equal(
  normalizedGlobalDiagnostic.match(/\bgreatest\s*\(/gi)?.length,
  5,
  'el diagnÃ³stico conserva sus cinco cÃ¡lculos GREATEST',
);
assert.equal(
  normalizedGlobalBackfill.match(/\bgreatest\s*\(/gi)?.length,
  2,
  'el backfill conserva sus dos cÃ¡lculos GREATEST',
);
assert.match(
  normalizedGlobalDiagnostic,
  /greatest\( 90, coalesce\(stats_metric\.max_recorded_minutes, 0\), coalesce\(snapshot_metric\.max_snapshot_minute, 0\), coalesce\(system_metric\.max_system_event_minute, 0\) \)/i,
  'los operandos de minutos del diagnÃ³stico permanecen enteros',
);
const diagnosticSqlStructure = globalDiagnosticSql
  .replace(/--[^\r\n]*/g, '')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/'(?:''|[^'])*'/g, "''")
  .trim();
let diagnosticParenthesisDepth = 0;
for (const character of diagnosticSqlStructure) {
  if (character === '(') diagnosticParenthesisDepth += 1;
  if (character === ')') diagnosticParenthesisDepth -= 1;
  assert.ok(diagnosticParenthesisDepth >= 0, 'el diagnÃ³stico no cierra parÃ©ntesis sin abrir');
}
assert.equal(diagnosticParenthesisDepth, 0, 'el diagnÃ³stico cierra todos sus parÃ©ntesis');
assert.match(diagnosticSqlStructure, /^with\b/i, 'el diagnÃ³stico completo comienza con un CTE');
assert.match(diagnosticSqlStructure, /\bselect\b[\s\S]*;$/i, 'el diagnÃ³stico completo termina en SELECT');
assert.equal(
  diagnosticSqlStructure.match(/;/g)?.length,
  1,
  'el diagnÃ³stico contiene una Ãºnica sentencia SQL completa',
);

assert.doesNotMatch(
  normalizedGlobalDiagnostic,
  /\b(?:insert|update|delete|merge|truncate|alter|create|drop|grant|revoke)\b/i,
  'el diagnóstico global es estrictamente de solo lectura',
);
[
  'total_candidates', 'safe_candidates', 'ambiguous_candidates', 'rejected_candidates',
  'actual_lineup_scopes', 'has_exit_event', 'has_entry_event', 'last_snapshot_minute',
  'last_quick_event_minute', 'match_score_known', 'duration_computable',
  'candidate_status', 'failed_preconditions', 'proposed_minutes',
].forEach((field) => assert.match(normalizedGlobalDiagnostic, new RegExp(`\\b${field}\\b`, 'i')));
assert.match(normalizedGlobalDiagnostic, /candidate_status = 'SAFE'/i);
assert.match(normalizedGlobalDiagnostic, /then 'AMBIGUOUS'/i);
assert.match(normalizedGlobalDiagnostic, /then 'REJECTED'/i);
assert.match(normalizedGlobalDiagnostic, /nullif\(pg_catalog\.btrim\(stats\.minutes::text\), ''\) is null/i);

assert.match(normalizedGlobalBackfill, /^-- .* begin; do \$backfill\$/i, 'el backfill general es transaccional');
assert.match(normalizedGlobalBackfill, /\$backfill\$; commit;$/i);
assert.equal(normalizedGlobalBackfill.match(/\bupdate public\.partido_estadisticas_jugador stats\b/gi)?.length, 1);
assert.match(normalizedGlobalBackfill, /set minutes = safe_candidate\.computed_duration::text from safe_candidates/i);
assert.doesNotMatch(normalizedGlobalBackfill, /set\s+(?:role|jugador_id|replacement_name|goals?|assists?|yellow|red)\b/i);
assert.match(normalizedGlobalBackfill, /lineup\.scope = 'stats'/i);
assert.match(normalizedGlobalBackfill, /candidate\.match_date < runtime\.madrid_today/i);
assert.match(normalizedGlobalBackfill, /candidate\.home_score::text[\s\S]*candidate\.away_score::text/i);
assert.match(normalizedGlobalBackfill, /duration_metric\.computed_duration is not null/i);
assert.match(normalizedGlobalBackfill, /not exists \( select 1 from public\.partido_estadisticas_jugador outgoing/i);
assert.match(normalizedGlobalBackfill, /not exists \( select 1 from public\.partido_snapshots_tacticos snapshot_row/i);
assert.match(normalizedGlobalBackfill, /where stats\.id = safe_candidate\.stats_row_id[\s\S]*nullif\(pg_catalog\.btrim\(stats\.minutes::text\), ''\) is null/i);
assert.match(normalizedGlobalBackfill, /if updated_count <> safe_count then raise exception/i);

console.log('statsWorkingMinutes tests passed');
