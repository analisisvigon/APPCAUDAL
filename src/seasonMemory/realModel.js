import { getMatchStatus, isMatchScheduledInFuture, parseLocalMatchDate } from '../utils/matchStatus.js';
import { normalizeCompetitionKey } from '../utils/competitionFilters.js';
import { OWN_CLUB_IDENTITY, normalizeOwnClubName } from '../constants/clubIdentity.js';
import { buildRealIndividualMemory } from './realIndividualModel.js';
import { buildRealMatchCards } from './realMatchModel.js';
import { buildRealPerformanceMemory, buildRealGroupMemory } from './realPerformanceModel.js';
import { SEASON_MEMORY_METRICS as METRICS } from './realModelMetrics.js';
import { getPlayerPositionUsage } from '../utils/playerPositionUsage.js';
import { getStatsMatchDurationMinutes } from '../utils/statsWorkingMinutes.js';

const trim = (value) => String(value ?? '').trim();
const fold = (value) => trim(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const KNOWN_LEGACY_TYPES = new Map([
  ['liga', 'league'], ['league', 'league'], ['copa', 'cup'],
  ['copa rfef', 'copa_rfef'], ['amistoso', 'friendly'], ['amistosos', 'friendly'],
  ['playoff', 'playoff'], ['play-off', 'playoff'],
]);
const LABELS = { league: 'Liga', cup: 'Copa', copa_rfef: 'Copa RFEF',
  friendly: 'Amistosos', playoff: 'Playoff' };
export const SEASON_MEMORY_METRICS = METRICS;

export function resolveSeasonMemoryContexts({ membership, links = [], seasons = [], teams = [], ownTeams = [] }) {
  if (!membership?.club_id || !['owner', 'admin', 'staff'].includes(membership.role) || membership.is_active !== true) {
    throw new Error('No se pudo acreditar el acceso del cuerpo técnico.');
  }
  const clubId = membership.club_id;
  const own = ownTeams.filter((row) => row.team_kind === 'own' && trim(row.name));
  const ownById = new Map(own.map((row) => [row.id, row]));
  const teamById = new Map(teams.filter((row) => row.club_id === clubId).map((row) => [row.id, row]));
  const seasonById = new Map(seasons.filter((row) => row.club_id === clubId).map((row) => [row.id, row]));
  const contexts = links.filter((row) => row.club_id === clubId && teamById.has(row.team_id))
    .map((row) => {
      const team = teamById.get(row.team_id);
      const ownTeam = ownById.get(row.team_id);
      const season = seasonById.get(row.season_id);
      if (!season || !trim(season.label) || !parseLocalMatchDate(season.starts_on)
        || !parseLocalMatchDate(season.ends_on) || season.starts_on > season.ends_on) {
        throw new Error('Hay un CTS propio con temporada incompleta o incompatible.');
      }
      const teamName = normalizeOwnClubName(ownTeam?.name || team.code || 'Equipo');
      return { id: row.id, clubId, teamId: team.id, teamName,
        displayName: fold(teamName) === fold(OWN_CLUB_IDENTITY.name)
          ? OWN_CLUB_IDENTITY.shortName : teamName,
        crest: ownTeam?.crest || null, seasonId: season.id, seasonLabel: season.label,
        startsOn: season.starts_on, endsOn: season.ends_on,
        active: season.is_active === true, status: season.status };
    });
  if (new Set(contexts.map((row) => row.id)).size !== contexts.length) throw new Error('CTS propio duplicado.');
  return contexts.sort((a, b) => b.startsOn.localeCompare(a.startsOn));
}

function competitionKind(value) {
  const key = fold(value);
  if (['league', 'liga'].includes(key)) return 'league';
  if (key === 'friendly' || key === 'amistoso' || key === 'amistosos') return 'friendly';
  if (key.includes('copa') || key.includes('cup')) return 'cup';
  return 'other';
}

function seasonToken(value) {
  const match = trim(value).match(/^(\d{4})\s*[/\-]\s*(\d{2}|\d{4})$/);
  if (!match) return null;
  const first = Number(match[1]);
  const second = Number(match[2].length === 2 ? `${String(first).slice(0, 2)}${match[2]}` : match[2]);
  return `${first}-${second}`;
}

export function resolveSeasonMemoryCompetition(match, catalog = [], clubId, seasonLabel = '') {
  const explicitId = trim(match.competition_id);
  const explicitKey = trim(match.competition_key);
  const catalogItem = explicitId ? catalog.find((row) => row.id === explicitId) : null;
  if (explicitId && (!catalogItem || (catalogItem.club_id && catalogItem.club_id !== clubId))) {
    return { conflict: 'Identificador de competición sin catálogo autorizado' };
  }
  if (catalogItem) {
    if (seasonToken(catalogItem.season) && seasonToken(seasonLabel)
      && seasonToken(catalogItem.season) !== seasonToken(seasonLabel)) {
      return { conflict: 'Competición catalogada en otra temporada' };
    }
    if (explicitKey && normalizeCompetitionKey({ competition_key: explicitKey })
      !== normalizeCompetitionKey({ competition_key: catalogItem.key })) {
      return { conflict: 'Identificadores de competición discrepantes' };
    }
    return { id: `catalog:${catalogItem.id}`, name: trim(catalogItem.name),
      kind: competitionKind(catalogItem.key) === 'other'
        ? competitionKind(catalogItem.competition_type) : competitionKind(catalogItem.key),
      source: 'competition_id' };
  }
  if (explicitKey) {
    const key = normalizeCompetitionKey({ competition_key: explicitKey });
    const hits = catalog.filter((row) => (!row.club_id || row.club_id === clubId)
      && (!seasonToken(row.season) || !seasonToken(seasonLabel)
        || seasonToken(row.season) === seasonToken(seasonLabel))
      && normalizeCompetitionKey({ competition_key: row.key }) === key);
    if (hits.length > 1) return { conflict: 'Clave de competición no unívoca' };
    if (hits.length === 1) return { id: `catalog:${hits[0].id}`, name: trim(hits[0].name),
      kind: competitionKind(hits[0].key) === 'other'
        ? competitionKind(hits[0].competition_type) : competitionKind(hits[0].key), source: 'competition_key' };
    return { id: `key:${key}`, name: LABELS[key] || explicitKey,
      kind: competitionKind(key), source: 'competition_key' };
  }
  const legacyKey = KNOWN_LEGACY_TYPES.get(fold(match.type));
  if (legacyKey) {
    const candidates = catalog.filter((row) => (!row.club_id || row.club_id === clubId)
      && (!seasonToken(row.season) || !seasonToken(seasonLabel)
        || seasonToken(row.season) === seasonToken(seasonLabel))
      && (legacyKey === 'cup' ? competitionKind(row.key) === 'cup'
        : normalizeCompetitionKey({ competition_key: row.key }) === legacyKey));
    if (candidates.length > 1) return { conflict: 'Tipo legacy no unívoco en el catálogo' };
    if (candidates.length === 1) return { id: `catalog:${candidates[0].id}`,
      name: trim(candidates[0].name), kind: competitionKind(candidates[0].key), source: 'type' };
    return { id: `legacy:${legacyKey}`, name: LABELS[legacyKey],
      kind: competitionKind(legacyKey), source: 'type' };
  }
  return { id: 'unknown', name: 'Competición sin identificar', kind: 'other', source: 'unknown' };
}

const scoreNumber = (value) => /^\d+$/.test(trim(value)) ? Number(value) : null;
function scoreForMatch(match) {
  if (typeof match.is_home !== 'boolean') return null;
  const home = scoreNumber(match.home_score);
  const away = scoreNumber(match.away_score);
  const own = scoreNumber(match.goals_for);
  const rival = scoreNumber(match.goals_against);
  const hasHomePair = home !== null && away !== null;
  const hasOwnPair = own !== null && rival !== null;
  if (!hasHomePair && !hasOwnPair) return null;
  const goalsFor = hasHomePair ? (match.is_home ? home : away) : own;
  const goalsAgainst = hasHomePair ? (match.is_home ? away : home) : rival;
  if (hasOwnPair && (own !== goalsFor || rival !== goalsAgainst)) return null;
  return { goalsFor, goalsAgainst, home: hasHomePair ? home : (match.is_home ? own : rival),
    away: hasHomePair ? away : (match.is_home ? rival : own) };
}

const FINAL_STATUSES = new Set(['finalizado', 'jugado', 'played', 'finished', 'cerrado', 'closed', 'revisado', 'reviewed']);
const STOPPED_STATUSES = new Set(['aplazado', 'postponed', 'suspendido', 'suspended', 'cancelado', 'cancelled', 'canceled']);

function hasRecordedParticipation(match, source = {}) {
  const slots = (source.slots || []).filter((row) => row.partido_id === match.id
    && row.scope === 'stats' && row.jugador_id && Number.isInteger(Number(row.slot))
    && Number(row.slot) >= 0 && Number(row.slot) < 11);
  const distinctStarters = new Set(slots.map((row) => row.jugador_id)).size >= 11;
  const stats = (source.stats || []).filter((row) => row.partido_id === match.id);
  const minutes = stats.reduce((sum, row) => sum + (Number.isFinite(Number(row.minutes)) ? Number(row.minutes) : 0), 0);
  const substitutions = (source.substitutions || []).some((row) => row.partido_id === match.id
    && row.incoming_jugador_id && row.outgoing_jugador_id);
  const goals = (source.goals || []).some((row) => row.partido_id === match.id
    && ['gol a favor', 'gol en contra'].includes(fold(row.type)));
  // A provisional XI by itself is not evidence that the game took place.
  // Require recorded minutes for that path; real goals or substitutions are
  // independently sufficient gameplay evidence.
  return (distinctStarters && minutes > 0) || substitutions || goals;
}

function metricValue(value, max) {
  const raw = trim(value).replace(max === 100 ? /%$/ : /$^/, '');
  if (!raw || !/^\d+(?:[.,]\d+)?$/.test(raw)) return null;
  const number = Number(raw.replace(',', '.'));
  if (!Number.isFinite(number) || number < 0 || (max !== null && number > max)
    || (max === null && !Number.isInteger(number))) return null;
  return number;
}

function newTotals() {
  return { played: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0,
    homePlayed: 0, awayPlayed: 0, homeWins: 0, awayWins: 0 };
}
function addResult(target, match) {
  if (!match.result) return;
  target.played++;
  target[{ win: 'wins', draw: 'draws', loss: 'losses' }[match.outcome]]++;
  target.goalsFor += match.result.goalsFor;
  target.goalsAgainst += match.result.goalsAgainst;
  target[match.isHome ? 'homePlayed' : 'awayPlayed']++;
  if (match.outcome === 'win') target[match.isHome ? 'homeWins' : 'awayWins']++;
}
function finalize(target) {
  target.goalDifference = target.goalsFor - target.goalsAgainst;
  target.winRate = target.played ? target.wins / target.played : 0;
  return target;
}
function aggregateMetrics(matches) {
  return METRICS.map(([key, label, unit, max]) => {
    const values = matches.filter((match) => match.result)
      .map((match) => metricValue(match.raw[key], max)).filter((value) => value !== null);
    return { key, label, unit, covered: values.length,
      eligible: matches.filter((match) => match.result).length,
      average: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null };
  });
}

const positionRowsForMatches = (matches, source = {}) => {
  const players = Array.isArray(source.players) ? source.players : [];
  const namesById = new Map(players.map((player) => [player.id, trim(player.name)]));
  const statsByMatch = new Map();
  (source.stats || []).forEach((row) => {
    if (!row?.partido_id || !namesById.has(row.jugador_id)) return;
    const list = statsByMatch.get(row.partido_id) || [];
    statsByMatch.set(row.partido_id, [...list, row]);
  });
  const slotsByMatch = new Map();
  (source.slots || []).filter((row) => row?.scope === 'stats').forEach((row) => {
    const list = slotsByMatch.get(row.partido_id) || [];
    slotsByMatch.set(row.partido_id, [...list, row]);
  });
  const substitutionsByMatch = new Map();
  (source.substitutions || []).forEach((row) => {
    const list = substitutionsByMatch.get(row.partido_id) || [];
    substitutionsByMatch.set(row.partido_id, [...list, row]);
  });
  return matches.map((match) => {
    const stats = Object.fromEntries((statsByMatch.get(match.id) || []).map((row) => [
      namesById.get(row.jugador_id), { ...row, jugadorId: row.jugador_id, playerId: row.jugador_id },
    ]));
    return {
      matchId: match.id,
      duration: getStatsMatchDurationMinutes(match.raw || {}),
      initialSystem: trim(match.raw?.stats_system),
      initialSlots: slotsByMatch.get(match.id) || [],
      substitutionEvents: substitutionsByMatch.get(match.id) || [],
      playerStats: stats,
      playerIdentities: players,
      matchMetadata: { opponent: match.opponent, date: match.date, competition: match.competition?.name || '', result: '' },
    };
  });
};

const attachPositionUsage = (memory, matches, source) => {
  if (!memory) return memory;
  const baseRows = positionRowsForMatches(matches, source);
  const usageFor = (row, subset) => {
    const byMatch = new Map((row.contributions || []).map((item) => [item.matchId, item]));
    return getPlayerPositionUsage({
      playerId: row.id,
      playerName: row.name,
      playerIdentity: { id: row.id, playerId: row.id, name: row.name, playerName: row.name },
      playerIdentities: source.players || [],
      matchRows: baseRows.filter((item) => subset.some((match) => match.id === item.matchId))
        .map((item) => ({ ...item, minutes: byMatch.get(item.matchId)?.minutes || 0 })),
    });
  };
  const rows = memory.rows.map((row) => ({ ...row, positionUsage: usageFor(row, matches) }));
  const byCompetition = memory.byCompetition.map((competition) => {
    const competitionMatches = matches.filter((match) => match.competition.id === competition.id);
    return { ...competition, rows: competition.rows.map((row) => ({
      ...row, positionUsage: usageFor(row, competitionMatches),
    })) };
  });
  return { ...memory, rows, byCompetition };
};

export function buildRealSeasonMemory({ context, matches = [], catalog = [], unlinkedCount = 0,
  individual, individualError = null, performance = null, performanceError = null, videoSelections = [],
  sourceErrors = [], includeAllIndividualPlayers = false, competitionId = 'all', now = new Date() }) {
  if (!context?.id || !context?.teamId || !context?.clubId || !context?.seasonId) {
    throw new Error('Temporada y equipo no acreditados.');
  }
  const seen = new Set();
  const excluded = { unlinked: unlinkedCount, otherContext: 0, invalidDate: 0,
    duplicate: 0, competitionConflict: 0, teamContradiction: 0 };
  const accepted = [];
  const matchDiagnostics = [];
  for (const raw of matches) {
    if (raw.club_team_season_id !== context.id) { excluded.otherContext++; continue; }
    if (!raw.id || seen.has(raw.id)) { excluded.duplicate++; continue; }
    seen.add(raw.id);
    if (!parseLocalMatchDate(raw.date) || raw.date < context.startsOn || raw.date > context.endsOn) {
      excluded.invalidDate++; continue;
    }
    // El CTS acredita pertenencia; el nombre solo descarta contradicciones.
    // Se admite el alias exacto anterior del mismo club sin renombrar el histórico.
    const storedOwnName = raw.is_home === true ? raw.home_team : raw.is_home === false ? raw.away_team : '';
    if (typeof raw.is_home !== 'boolean' || !trim(storedOwnName)
      || fold(normalizeOwnClubName(storedOwnName)) !== fold(normalizeOwnClubName(context.teamName))) {
      excluded.teamContradiction++; continue;
    }
    const competition = resolveSeasonMemoryCompetition(raw, catalog, context.clubId,
      context.seasonLabel);
    if (competition.conflict) { excluded.competitionConflict++; continue; }
    const status = getMatchStatus(raw, now);
    const result = scoreForMatch(raw);
    const storedStatus = fold(raw.status);
    const recordedParticipation = hasRecordedParticipation(raw, individual || {});
    const played = !STOPPED_STATUSES.has(storedStatus)
      && !isMatchScheduledInFuture(raw, now) && result !== null
      && (FINAL_STATUSES.has(storedStatus) || recordedParticipation);
    matchDiagnostics.push({ id: raw.id, status: raw.status, score: result, played,
      recordedParticipation, future: isMatchScheduledInFuture(raw, now),
      stats: (individual?.stats || []).filter(row => row.partido_id === raw.id).length,
      slots: (individual?.slots || []).filter(row => row.partido_id === raw.id).length,
      substitutions: (individual?.substitutions || []).filter(row => row.partido_id === raw.id).length,
      goals: (individual?.goals || []).filter(row => row.partido_id === raw.id).length });
    accepted.push({ id: raw.id, date: raw.date, time: raw.time, round: raw.round,
      opponent: trim(raw.opponent) || 'Rival no registrado', isHome: raw.is_home,
      competition, status: played ? 'played' : status === 'played' ? 'pending_result' : status,
      result: played ? result : null,
      outcome: played ? (result.goalsFor > result.goalsAgainst ? 'win'
        : result.goalsFor < result.goalsAgainst ? 'loss' : 'draw') : null, raw });
  }
  accepted.sort((a, b) => a.date.localeCompare(b.date) || trim(a.time).localeCompare(trim(b.time))
    || a.id.localeCompare(b.id));
  const ids = [...new Set(accepted.map((match) => match.competition.id))];
  if (competitionId !== 'all' && !ids.includes(competitionId)) throw new Error('Competición no disponible.');
  const selected = competitionId === 'all' ? accepted : accepted.filter((match) => match.competition.id === competitionId);
  const competitions = [...new Set(selected.map((match) => match.competition.id))].map((id) => {
    const rows = selected.filter((match) => match.competition.id === id);
    const totals = finalize(rows.reduce((acc, match) => { addResult(acc, match); return acc; }, newTotals()));
    return { ...rows[0].competition, matches: rows, verified: rows.length, totals,
      metrics: aggregateMetrics(rows) };
  });
  const totals = finalize(competitions.reduce((acc, competition) => {
    Object.keys(newTotals()).forEach((key) => { acc[key] += competition.totals[key]; });
    return acc;
  }, newTotals()));
  const officialMatches = selected.filter(match => ['league', 'cup'].includes(match.competition?.kind));
  const officialCompetitions = competitions.filter(competition => ['league', 'cup'].includes(competition.kind));
  const matchIndividualMemory = individual
    ? attachPositionUsage(buildRealIndividualMemory({ context, matches: selected, competitions, source: individual,
      includeAllPlayers: includeAllIndividualPlayers }), selected, individual) : null;
  const individualMemory = individual
    ? attachPositionUsage(buildRealIndividualMemory({ context, matches: officialMatches,
      competitions: officialCompetitions, source: individual, includeAllPlayers: includeAllIndividualPlayers }), officialMatches, individual) : null;
  const matchCards = buildRealMatchCards({ context, matches: selected, individual: matchIndividualMemory,
    source: individual, videoSelections });
  const physical = competitionId === 'all'
    ? buildRealPerformanceMemory({ context, source: performance }) : null;
  const groupAnalysis = buildRealGroupMemory({ matches: selected, source: individual, matchCards });
  return { context, matches: selected, competitions, totals, individual: individualMemory,
    matchCards, physical, groupAnalysis,
    performanceUnavailable: performanceError !== null,
    individualUnavailable: individualError !== null, sourceErrors,
    metrics: aggregateMetrics(selected), verified: selected.length,
    allVerified: accepted.length, excluded, matchDiagnostics,
    excludedTotal: Object.values(excluded).reduce((a, b) => a + b, 0),
    selection: competitionId === 'all' ? 'season' : 'competition', generatedAt: now };
}
