import { getMatchStatus } from './matchStatus.js';
import { goalParticipantMatchesPlayer, isGoalOwnGoal } from './goalEvents.js';
import { normalizeSubstitutionEvent } from './matchSubstitutions.js';

const list = value => Array.isArray(value) ? value : [];
const id = value => String(value?.jugador_id || value?.jugadorId || value?.playerId || value?.player_id || '');
const name = value => String(value?.playerName || value?.player_name || value?.name || value || '').trim().toLowerCase();
const samePlayer = (row, player) => {
  const playerId = id(player) || String(player?.id || '');
  return id(row) && playerId ? id(row) === playerId : Boolean(name(row) && name(row) === name(player));
};

// A saved role is a presentation field. Participation must have independent evidence.
export function participationEvidence({ started = false, minutes, entered = false, exited = false, goals = 0, assists = 0, playedMatch = true } = {}) {
  const played = playedMatch && Boolean(started || Number(minutes) > 0 || entered || exited || goals > 0 || assists > 0);
  return { played, started: playedMatch && Boolean(started), entered: playedMatch && Boolean(entered) };
}

export function matchPlayerParticipation(match, player, stats = {}, { goals = 0, assists = 0, now = new Date() } = {}) {
  const slots = list(match?.lineupSlots?.stats);
  const lineup = list(match?.statsLineup);
  const started = slots.length ? slots.some(slot => samePlayer(slot, player)) : lineup.some(entry => samePlayer(entry, player));
  const events = list(match?.substitutionEvents).map(normalizeSubstitutionEvent);
  const entered = events.some(event => samePlayer(event.incomingPlayer, player));
  const exited = events.some(event => samePlayer(event.outgoingPlayer, player));
  const ownGoals = list(match?.statsGoalEvents).filter(event => event.type === 'Gol a favor' && !isGoalOwnGoal(event));
  const scored = goals || ownGoals.filter(event => goalParticipantMatchesPlayer(event, 'scorer', player)).length;
  const assisted = assists || ownGoals.filter(event => goalParticipantMatchesPlayer(event, 'assistant', player)).length;
  return participationEvidence({ started, minutes: stats.minutes, entered, exited, goals: scored, assists: assisted, playedMatch: getMatchStatus(match, now) === 'played' });
}
