import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { jsPDF } from 'jspdf';
import { buildRealSeasonMemory } from './realModel.js';
import { loadRealSeasonMemorySnapshot } from './realData.js';
import { renderRealMatchCards } from './realMatchPdf.js';

const id = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const cts = id(1), club = id(2), team = id(3), season = id(4), friendly = id(5), league = id(6);
const context = { id: cts, clubId: club, teamId: team, seasonId: season, teamName: 'Al-Madina SC Sub-23',
  displayName: 'Al-Madina SC Sub-23', seasonLabel: '2026/27', startsOn: '2026-07-01', endsOn: '2027-06-30' };
const players = Array.from({ length: 20 }, (_, i) => ({ id: id(100 + i), global_player_id: id(200 + i),
  membership_id: id(300 + i), name: `Jugador ${i + 1}`, number: i + 1, position: i === 0 ? 'Portero' : 'Jugador',
  photo_url: '', active_in_squad: true, stage: { id: id(300 + i), player_id: id(200 + i), team_id: team } }));
['WAEL', 'AYOUB', 'HAMMAM', 'TITI'].forEach((shirt, index) => { players[index].shirt_name = shirt; });
const baseMatch = (n, date, extra = {}) => ({ id: id(n), club_team_season_id: cts, date, time: '18:30', type: 'Amistoso',
  round: '', opponent: n === 10 ? 'Al-Salam' : 'Rival', opponent_crest: '', is_home: true,
  home_team: 'Al-Madina SC Sub-23', away_team: n === 10 ? 'Al-Salam' : 'Rival', home_score: '1', away_score: '1',
  goals_for: '1', goals_against: '1', status: 'Previa', competition_id: friendly, competition_key: 'friendly',
  stats_system: '4-4-2', ...extra });
const alSalam = baseMatch(10, '2026-12-23', { captain_player_id: players[0].id,
  post_notes: 'Bloque compacto. Ajustar la presión tras pérdida.', post_video_link: 'https://video.example/match.mp4' });
const zero = { ...baseMatch(11, '2026-12-24'), type: 'Liga', status: 'Finalizado', competition_id: league,
  competition_key: 'league', home_score: '0', away_score: '0', goals_for: '0', goals_against: '0', stats_system: '' };
const future = { ...baseMatch(12, '2027-01-03'), status: 'Programado', home_score: null, away_score: null,
  goals_for: null, goals_against: null };
const postponed = { ...baseMatch(13, '2026-12-19'), status: 'Aplazado' };
const provisional = { ...baseMatch(14, '2026-12-20'), status: 'Previa' };
const matches = [alSalam, zero, future, postponed, provisional];
const stats = players.map((player, i) => ({ id: id(500 + i), partido_id: alSalam.id, jugador_id: player.id,
  role: i < 11 ? 'Titular' : 'Suplente', minutes: String(i < 2 ? 90 : i < 11 ? 80 : 10),
  yellow_count: i === 0 ? 2 : i === 11 ? 1 : 0, red: false, injured: i === 4,
  incident_minutes: i === 0 ? { yellow1: '45+2', yellow2: '90+4' }
    : i === 11 ? { yellow1: '72' }
    : i === 2 ? { red: null } : i === 4 ? { injury: '67' } : {} }));
const source = { players, stats,
  slots: players.slice(0, 11).map((player, slot) => ({ id: id(600 + slot), partido_id: alSalam.id,
    scope: 'stats', slot, jugador_id: player.id })),
  callups: players.map((player) => ({ partido_id: alSalam.id, jugador_id: player.id, player_name: player.name })),
  substitutions: players.slice(0, 9).map((player, i) => ({ id: id(700 + i), partido_id: alSalam.id,
    minute: i === 0 ? 65 : i === 1 ? 45 : 80, outgoing_jugador_id: players[i + 2].id, incoming_jugador_id: players[i + 11].id })),
  goals: [{ id: id(800), partido_id: alSalam.id, type: 'Gol a favor', minute: '68', scorer_id: players[1].id,
    assistant_id: players[2].id, video_url: 'https://video.example/goal.mp4' },
  { id: id(801), partido_id: alSalam.id, type: 'Gol en contra', minute: '30', scorer_id: null, assistant_id: null }],
  systemEvents: [{ id: id(900), partido_id: alSalam.id, minute: '62', from_system: '4-4-2', to_system: '4-3-3', note: 'Presión alta' }],
  tacticalSnapshots: [{ id: id(901), partido_id: alSalam.id, minute: '67', system: '4-3-3', slots: [] }],
  postEvents: [{ id: id(902), partido_id: alSalam.id, minute: '2', type: 'Presión', video_seconds: 45, jugador_id: players[1].id }],
  quickEvents: [] };
const model = buildRealSeasonMemory({ context, matches, individual: source, catalog: [
  { id: friendly, club_id: club, key: 'friendly', name: 'Amistosos' },
  { id: league, club_id: club, key: 'league', name: 'Liga Sub-23' },
], now: new Date('2026-12-27T12:00:00') });
const card = model.matchCards.find((row) => row.id === alSalam.id);
assert.equal(model.matches.find((row) => row.id === alSalam.id).status, 'played', 'marcador + minutos/once reales superan un status obsoleto Previa');
assert.deepEqual(model.matches.find((row) => row.id === alSalam.id).result,
  { goalsFor: 1, goalsAgainst: 1, home: 1, away: 1 });
assert.equal(card.formation, '4-4-2');
assert.equal(card.lineupCoverage, 11);
assert.equal(card.lineup.length, 11);
assert.equal(card.bench.length, 9);
assert.ok(card.bench.every((player) => player.minutes === 10), 'el banquillo conserva los minutos efectivos de cada suplente');
assert.ok(card.bench[0].events.some((event) => event.kind === 'card' && event.minuteText === '72'), 'el banquillo conserva y marca las incidencias de sus jugadores');
assert.ok(card.bench[0].events.some((event) => event.kind === 'in' && event.minuteText === '65'), 'la entrada se toma de la sustitución acreditada');
assert.ok(card.lineup.some((row) => row.player.events.some((event) => event.kind === 'assist' && event.minuteText === '68')),
  'la asistencia acreditada aparece junto al jugador');
assert.ok(card.lineup.some((row) => row.player.shirtName === 'HAMMAM' && row.player.events.some((event) => event.kind === 'out' && event.minuteText === '65')));
assert.ok(card.lineup.some((row) => row.player.shirtName === 'TITI' && row.player.events.some((event) => event.kind === 'out' && event.minuteText === '45')));
assert.ok(card.lineup.some((row) => row.player.shirtName === 'AYOUB' && row.player.events.some((event) => event.kind === 'goal' && event.minuteText === '68')));
assert.equal(model.individual.totals.minutes, 0, 'los amistosos quedan fuera de las fichas individuales oficiales');
assert.equal(card.captainPlayerId, players[0].id);
assert.equal(card.timeline[0].team, 'rival');
assert.equal(card.timeline.find((event) => event.incident === 'yellow1').minuteText, '45+2');
assert.equal(card.timeline.find((event) => event.incident === 'yellow2').minuteText, '90+4');
assert.ok(card.timeline.some((event) => event.kind === 'dismissal' && event.label.includes('Segunda amarilla')));
assert.ok(card.timeline.some((event) => event.kind === 'dismissal' && event.minuteText === null));
assert.ok(card.timeline.some((event) => event.kind === 'injury'));
assert.ok(card.timeline.some((event) => event.kind === 'system' && event.label.includes('4-3-3')));
assert.ok(card.timeline.some((event) => event.kind === 'disposition'));
const duplicateSnapshots = [
  { id: id(910), partido_id: alSalam.id, minute: '30', system: '4-4-2', slots: [{ slot: 1, jugador_id: players[1].id }] },
  { id: id(911), partido_id: alSalam.id, minute: '30', system: '4-4-2', slots: [{ slot: 1, jugador_id: players[1].id }] },
  { id: id(912), partido_id: alSalam.id, minute: '30', system: '4-4-2', slots: [{ slot: 1, jugador_id: players[2].id }] },
];
const withRepeatedSnapshots = buildRealSeasonMemory({ context, matches, individual: {
  ...source, tacticalSnapshots: [...source.tacticalSnapshots, ...duplicateSnapshots] }, catalog: [
  { id: friendly, club_id: club, key: 'friendly', name: 'Amistosos' },
  { id: league, club_id: club, key: 'league', name: 'Liga Sub-23' },
], now: new Date('2026-12-27T12:00:00') });
assert.equal(withRepeatedSnapshots.matchCards.find((row) => row.id === alSalam.id).timeline
  .filter((event) => event.kind === 'disposition' && event.minuteText === '30').length, 2,
  'solo se condensa la disposición con minuto, sistema y posiciones idénticas');
assert.ok(card.timeline.findIndex((event) => event.minuteText === '90+4') < card.timeline.findIndex((event) => event.minuteText === null),
  'minutos de descuento preceden a incidencias sin minuto');
assert.equal(card.notes.length, 1);
assert.ok(card.videos.some((row) => row.label.includes('POST')));
const friendlyTotals = model.competitions.find((row) => row.kind === 'friendly').totals;
assert.equal(friendlyTotals.played, 1); assert.equal(friendlyTotals.draws, 1);
assert.equal(friendlyTotals.wins, 0); assert.equal(friendlyTotals.losses, 0);
assert.equal(friendlyTotals.goalsFor, 1); assert.equal(friendlyTotals.goalsAgainst, 1); assert.equal(friendlyTotals.goalDifference, 0);
assert.equal(model.competitions.find((row) => row.kind === 'league').totals.played, 1, 'el 0-0 final se contabiliza');
assert.equal(model.matches.find((row) => row.id === future.id).result, null, 'el futuro queda pendiente aunque tenga marcadores provisionados');
assert.equal(model.matches.find((row) => row.id === postponed.id).result, null, 'un aplazado se excluye aunque tenga marcador');
assert.equal(model.matches.find((row) => row.id === provisional.id).result, null, 'XI provisional sin participación no acredita el partido');
assert.equal(model.matchCards.find((row) => row.id === provisional.id).lineup.length, 0, 'un pendiente no muestra participación real');

const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
const sections = [];
renderRealMatchCards(pdf, model.competitions.find((row) => row.kind === 'friendly'), [card], sections, null, {}, { singlePage: true });
pdf.deletePage(1); // Quita la página inicial vacía de jsPDF en este test aislado.
assert.equal(pdf.getNumberOfPages(), 1, 'una ficha A4 vertical por partido disputado');
assert.equal(sections.length, 1);
const bytes = Buffer.from(pdf.output('arraybuffer'));
assert.ok(bytes.toString('latin1').includes('https://video.example/goal.mp4'), 'los enlaces del PDF son clicables');
const pdfPageCommands = pdf.internal.pages.slice(1).map((page) => page.join('')).join('\n');
assert.ok(pdfPageCommands.includes('45+2') && pdfPageCommands.includes("90+4'"), 'la cronología imprime los minutos de descuento sin símbolos incompatibles');
assert.doesNotMatch(pdfPageCommands, /\((?:DFC_[DI]|MC_[DI]|DC_[DI]|POR)\)/, 'el campo no muestra identificadores técnicos de posiciones');
assert.ok(pdfPageCommands.includes('WAEL') && pdfPageCommands.includes('AYOUB'), 'los nombres deportivos aparecen en el campo');
assert.ok(pdfPageCommands.includes('Gol a favor') && !pdfPageCommands.includes('Gol propio'), 'el gol normal tiene una etiqueta inequívoca');
assert.ok(pdfPageCommands.includes('Entrada'), 'el banquillo distingue minuto de entrada y tiempo disputado');
assert.doesNotMatch(pdfPageCommands, /\u00c3|\u00c2|\u00e2\u0080/, 'la ficha no contiene secuencias de texto corruptas');
assert.match(pdfPageCommands, /roundedRect|re|l/, 'la ficha conserva los iconos vectoriales compatibles con impresión');
const qaDirectory = new URL('../../local-exports/season-memory-qa/', import.meta.url);
mkdirSync(qaDirectory, { recursive: true });
writeFileSync(new URL('competitions-match-card-synthetic.pdf', qaDirectory), bytes);
console.log('Memoria capítulo 03: recuperación Al-Salam, estados, cronología y página A4 OK');

// Exercise the actual service path, including a missing selected column and a secondary RLS failure.
const fixtures = {
  partidos: [alSalam], competitions: [{ id: friendly, club_id: club, key: 'friendly', name: 'Amistosos' }],
  player_team_memberships: players.map(player => player.stage), jugadores: players,
  partido_estadisticas_jugador: [...stats, ...Array.from({ length:5 }, (_,i) => ({ id:id(990+i), partido_id:alSalam.id, jugador_id:id(980+i), role:'Fuera', minutes:'0' }))], partido_alineacion_slots: source.slots,
  partido_eventos_sustitucion: source.substitutions, partido_eventos_gol: source.goals,
  partido_eventos_post: source.postEvents, partido_eventos_sistema: source.systemEvents,
  partido_snapshots_tacticos: source.tacticalSnapshots, partido_snapshot_tactico_slots: [],
  partido_convocados: source.callups, players_database: [], season_memory_match_videos: [], match_quick_events: [],
};
const client = { from(table) {
  const filters = [];
  let columns;
  const query = {
    select(value) { columns = value; return this; },
    eq(key,value) { filters.push(row => row[key] === value); return this; },
    in(key,values) { filters.push(row => values.includes(row[key])); return this; },
    order() { return this; }, or() { return this; },
    range(from,to) {
      if (table === 'partido_eventos_gol' && columns !== '*') return Promise.resolve({ error: { code: '42703', message: 'column goal_zone does not exist' } });
      if (table === 'partido_eventos_post') return Promise.resolve({ error: { code: '42501', message: 'permission denied' } });
      return Promise.resolve({ data: fixtures[table].filter(row => filters.every(filter => filter(row))).slice(from,to+1), error: null });
    },
    then(resolve,reject) { return this.range(0,499).then(resolve,reject); },
  };
  return query;
} };
const loadedSnapshot = await loadRealSeasonMemorySnapshot(client, context, { includeIndividual:true,
  individualOptions: { seasonRange:true, allowedPlayerIds:players.map(player=>player.global_player_id) } });
assert.equal(loadedSnapshot.individual.stats.length,25);
assert.equal(loadedSnapshot.individual.goals.length,2);
assert.equal(loadedSnapshot.individual.substitutions.length,9);
assert.equal(loadedSnapshot.sourceErrors.find(error=>error.source==='partido_eventos_gol').recovered,true);
assert.equal(loadedSnapshot.sourceErrors.find(error=>error.source==='partido_eventos_post').recovered,false);
const loadedModel = buildRealSeasonMemory({ context, ...loadedSnapshot, now:new Date('2026-12-27T12:00:00') });
assert.equal(loadedModel.totals.played,1);
assert.equal(loadedModel.totals.draws,1);
assert.equal(loadedModel.individual.totals.minutes,0);
assert.equal(loadedModel.matchCards[0].lineupCoverage,11);
assert.equal(loadedModel.matchCards[0].bench.length,9);
assert.equal(loadedModel.matchCards[0].goals.length,2);
console.log('Servicio Memoria: conserva partido, XI, minutos y goles ante errores parciales');
