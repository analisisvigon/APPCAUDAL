import { createMatchPlayerIdentityIndex, resolveMatchPlayerCandidate } from './matchPlayerIdentity.js';
import { projectSubstitutionMinutes } from './matchSubstitutions.js';
import { getTacticalParticipantKey, normalizeTacticalParticipant, moveTacticalDispositionPlayer, removeTacticalDispositionPlayer } from './tacticalDispositionEditor.js';
import { validateMatchSquadSnapshot } from './statsSquadSnapshot.js';

const list = value => Array.isArray(value) ? value : [];
const uuid = value => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value || '');

export function createInitialSquad({ match = {}, players = [], lineup, called } = {}) {
  const index = createMatchPlayerIdentityIndex(players);
  const key = player => getTacticalParticipantKey(player, index);
  const roster = new Map();
  for (const player of players) {
    const identity = key(player);
    if (identity && !roster.has(identity)) roster.set(identity, player);
  }
  const identify = row => {
    const candidate = roster.get(key(row)) || resolveMatchPlayerCandidate({ reference: normalizeTacticalParticipant(row), candidates: [...roster.values()], identityIndex: index }).candidate;
    return normalizeTacticalParticipant(candidate || row);
  };
  const warnings = [];
  const slots = Array(11).fill(null);
  const used = new Set();
  const source = lineup ? lineup.map((player, slot) => ({ ...player, slot })) :
    list(match.lineupSlots?.stats).length ? match.lineupSlots.stats :
      list(match.statsLineup).map((playerName, slot) => ({ slot, playerName, playerId: match.statsCalledPlayerIds?.[playerName] }));
  for (const row of source) {
    const participant = identify(row);
    const identity = key(participant);
    const slot = Number(row.slot);
    if (!identity) continue;
    if (!Number.isInteger(slot) || slot < 0 || slot > 10 || slots[slot] || used.has(identity)) {
      warnings.push('La alineación guardada contiene posiciones o jugadores repetidos. Revisa los huecos antes de confirmar.');
      continue;
    }
    slots[slot] = participant;
    used.add(identity);
  }
  const calls = new Map();
  const sourceCalled = called || list(match.statsCalledPlayers).map(playerName => ({ playerName, playerId: match.statsCalledPlayerIds?.[playerName] }));
  for (const row of [...sourceCalled, ...slots.filter(Boolean)]) {
    const participant = identify(row), identity = key(participant);
    if (!identity) continue;
    calls.set(identity, participant);
    if (!roster.has(identity)) roster.set(identity, { id: participant.playerId || undefined, name: participant.playerName });
  }
  return { lineup: slots, called: [...calls.values()], roster: [...roster.values()], warnings: [...new Set(warnings)], index };
}

export function editInitialSquad(state, player, action, targetSlot) {
  const key = row => getTacticalParticipantKey(row, state.index);
  const participant = normalizeTacticalParticipant(player);
  const identity = key(participant);
  if (!identity || !state.roster.some(row => key(row) === identity)) throw new Error('El jugador no pertenece a la plantilla o convocatoria de este partido.');
  const called = new Map(state.called.map(row => [key(row), row]));
  let lineup = state.lineup;
  if (action === 'Titular') {
    if (lineup.some(row => row && key(row) === identity) && targetSlot == null) return state;
    const slot = targetSlot ?? lineup.findIndex(row => !row);
    if (slot < 0 || slot > 10 || !Number.isInteger(slot)) throw new Error('Selecciona una posición o libera un hueco del once.');
    lineup = moveTacticalDispositionPlayer({ lineup, player: participant, targetSlot: slot, identityIndex: state.index });
    called.set(identity, participant);
  } else {
    lineup = removeTacticalDispositionPlayer({ lineup, player: participant, identityIndex: state.index });
    if (action === 'Fuera') called.delete(identity);
    else called.set(identity, participant);
  }
  return { ...state, lineup, called: [...called.values()] };
}

export function initialSquadRows(state) {
  const key = row => getTacticalParticipantKey(row, state.index);
  const starters = new Set(state.lineup.filter(Boolean).map(key));
  const called = new Set(state.called.map(key));
  return state.roster.map(player => ({ player, status: starters.has(key(player)) ? 'Titular' : called.has(key(player)) ? 'Suplente' : 'Fuera' }));
}

export function initialSquadSnapshot(state, matchId, system) {
  const slots = state.lineup.flatMap((participant, slot) => participant ? [{ slot, jugador_id: uuid(participant.playerId) ? participant.playerId : null, player_name: participant.playerName }] : []);
  const squad = initialSquadRows(state).map(({ player, status }) => ({
    jugador_id: uuid(player.id) ? player.id : null, player_name: player.name, role: status,
  }));
  if (slots.length !== 11) throw new Error('Debes colocar 11 titulares únicos antes de confirmar.');
  if (squad.some(row => row.role !== 'Fuera' && !row.jugador_id)) throw new Error('Hay convocados sin identidad estable. Identifica esos jugadores antes de confirmar.');
  return validateMatchSquadSnapshot({ p_partido_id: matchId, p_stats_system: system, p_squad: squad, p_slots: slots });
}

export function initialSquadVersion(state) {
  const key = row => getTacticalParticipantKey(row, state.index);
  return JSON.stringify([state.lineup.map(row => row ? key(row) : ''), state.called.map(key).sort()]);
}

export function validateInitialSquadSubstitutionContinuity({ state, events = [], duration = 90 } = {}) {
  const key = row => getTacticalParticipantKey(row, state?.index);
  const projection = projectSubstitutionMinutes({
    initialPlayers: list(state?.lineup).filter(Boolean),
    events,
    duration,
  });
  const called = new Set(list(state?.called).map(key).filter(Boolean));
  const missingCallups = list(events).flatMap(event => [
    event.outgoingPlayer,
    event.incomingPlayer,
  ]).filter(player => {
    const identity = key(player);
    return !identity || !called.has(identity);
  });
  const errors = [...projection.errors];
  if (missingCallups.length) {
    errors.push(`Hay ${missingCallups.length} participantes de sustituciones fuera de la convocatoria propuesta.`);
  }
  return { ...projection, valid: projection.valid && !missingCallups.length, errors };
}
