import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { jsPDF } from 'jspdf';
import { buildRealSeasonMemory } from './realModel.js';
import { renderRealMatchCards } from './realMatchPdf.js';

const id = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const cts = id(1), club = id(2), team = id(3), season = id(4), friendly = id(5), league = id(6);
const context = { id: cts, clubId: club, teamId: team, seasonId: season, teamName: 'Al-Madina SC Sub-23',
  displayName: 'Al-Madina SC Sub-23', seasonLabel: '2026/27', startsOn: '2026-07-01', endsOn: '2027-06-30' };
const players = Array.from({ length: 20 }, (_, i) => ({ id: id(100 + i), global_player_id: id(200 + i),
  membership_id: id(300 + i), name: `Jugador ${i + 1}`, number: i + 1, position: i === 0 ? 'Portero' : 'Jugador',
  photo_url: '', active_in_squad: true, stage: { id: id(300 + i), player_id: id(200 + i), team_id: team } }));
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
  yellow_count: i === 0 ? 2 : 0, red: false, injured: i === 4,
  incident_minutes: i === 0 ? { yellow1: '45+2', yellow2: '90+4' }
    : i === 2 ? { red: null } : i === 4 ? { injury: '67' } : {} }));
const source = { players, stats,
  slots: players.slice(0, 11).map((player, slot) => ({ id: id(600 + slot), partido_id: alSalam.id,
    scope: 'stats', slot, jugador_id: player.id })),
  callups: players.map((player) => ({ partido_id: alSalam.id, jugador_id: player.id, player_name: player.name })),
  substitutions: players.slice(0, 9).map((player, i) => ({ id: id(700 + i), partido_id: alSalam.id,
    minute: 80, outgoing_jugador_id: players[i + 2].id, incoming_jugador_id: players[i + 11].id })),
  goals: [{ id: id(800), partido_id: alSalam.id, type: 'Gol a favor', minute: '75', scorer_id: players[1].id,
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
assert.equal(model.individual.totals.minutes, 990, 'se conservan los minutos totales efectivos del encuentro');
assert.equal(card.captainPlayerId, players[0].id);
assert.equal(card.timeline[0].team, 'rival');
assert.equal(card.timeline.find((event) => event.incident === 'yellow1').minuteText, '45+2');
assert.equal(card.timeline.find((event) => event.incident === 'yellow2').minuteText, '90+4');
assert.ok(card.timeline.some((event) => event.kind === 'dismissal' && event.label.includes('Segunda amarilla')));
assert.ok(card.timeline.some((event) => event.kind === 'dismissal' && event.minuteText === null));
assert.ok(card.timeline.some((event) => event.kind === 'injury'));
assert.ok(card.timeline.some((event) => event.kind === 'system' && event.label.includes('4-3-3')));
assert.ok(card.timeline.some((event) => event.kind === 'disposition'));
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
const qaDirectory = new URL('../../local-exports/season-memory-qa/', import.meta.url);
mkdirSync(qaDirectory, { recursive: true });
writeFileSync(new URL('competitions-match-card-synthetic.pdf', qaDirectory), bytes);
console.log('Memoria capítulo 03: recuperación Al-Salam, estados, cronología y página A4 OK');
