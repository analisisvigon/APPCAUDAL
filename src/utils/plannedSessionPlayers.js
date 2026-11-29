import { getPlayerPositionPresentation } from '../constants/playerPositions.js';

export const PLAYER_GROUPS = [
  { key: 'goalkeeper', label: 'Porteros' },
  { key: 'central', label: 'Centrales' },
  { key: 'lateral', label: 'Laterales' },
  { key: 'midfielder', label: 'Mediocentros' },
  { key: 'winger', label: 'Extremos' },
  { key: 'forward', label: 'Delanteros' },
  { key: null, label: 'Sin posición' },
];

const rosterGroupByPositionPresentation = {
  PORTEROS: 'goalkeeper',
  'CENTRALES': 'central',
  'LATERALES DERECHOS': 'lateral',
  'LATERALES IZQUIERDOS': 'lateral',
  CARRILEROS: 'lateral',
  PIVOTES: 'midfielder',
  MEDIOCENTROS: 'midfielder',
  INTERIORES: 'midfielder',
  MEDIAPUNTAS: 'midfielder',
  'EXTREMOS DERECHOS': 'winger',
  'EXTREMOS IZQUIERDOS': 'winger',
  'SEGUNDOS PUNTAS': 'forward',
  'DELANTEROS CENTRO': 'forward',
};

const sessionPlayerGroupKey = (row, frozen, positionById) => {
  if (row.is_guest) return row.position_group;
  const specificPosition = frozen
    ? row.specific_position_key_snapshot || positionById.get(row.player_id)
    : row.specific_position_key;
  if (specificPosition) {
    const presentation = getPlayerPositionPresentation({ primarySpecificPosition: specificPosition });
    return rosterGroupByPositionPresentation[presentation.group] || null;
  }
  const position = frozen ? row.position_key_snapshot : row.position_key;
  if (position === 'goalkeeper') return 'goalkeeper';
  if (position === 'forward') return 'forward';
  return null;
};

export const PLAYER_STATUSES = [
  { key: 'available', label: 'Disponible', short: 'Disp.' },
  { key: 'absent', label: 'Ausente', short: 'Aus.' },
  { key: 'injured', label: 'Lesionado', short: 'Les.' },
  { key: 'adapted', label: 'Trabajo adaptado', short: 'Adap.' },
  { key: 'first_team', label: 'Convocado con el primer equipo', short: 'Primer equipo' },
];

export const resolvePlannedSessionPlayerId = (player) => {
  const value = player?.globalPlayerId ?? player?.global_player_id;
  return typeof value === 'string' ? value.trim() : '';
};

export const plannedSessionPlayerDisplayName = (row = {}, frozen = false) => {
  const values = frozen
    ? [row.player_shirt_name_snapshot, row.player_name_snapshot]
    : [row.shirt_name, row.shirtName, row.name, row.player_name];
  return values.map((value) => String(value || '').trim()).find(Boolean) || 'Jugador sin nombre';
};

export const eligibleRosterCandidates = (candidates, date) => candidates.filter((row) =>
  Boolean(date) && !(row.has_departed && !row.left_on) &&
  (!row.joined_on || row.joined_on <= date) &&
  (!row.left_on || row.left_on > date));

export const hasUncertainRosterDate = (row) => !row.joined_on || (row.has_departed && !row.left_on);

export const groupSessionPlayers = (players, frozen, positionById = new Map()) => PLAYER_GROUPS.map((group) => ({
  ...group,
  players: players.filter((row) => sessionPlayerGroupKey(row, frozen, positionById) === group.key)
    .sort((a, b) => plannedSessionPlayerDisplayName(a, frozen)
      .localeCompare(plannedSessionPlayerDisplayName(b, frozen), 'es')),
})).filter((group) => group.key !== null || group.players.length);

export const sessionPlayerCounts = (roster, availability = {}, guests = []) => {
  const counts = {
    total: roster.length + guests.length,
    template: roster.length,
    guests: guests.length,
    available: 0,
    absent: 0,
    injured: 0,
    adapted: 0,
    first_team: 0,
    participants: 0,
  };
  for (const player of [...roster, ...guests]) {
    const status = player.is_guest
      ? player.status || 'available'
      : availability[player.player_id]?.status || 'available';
    if (Object.hasOwn(counts, status)) counts[status] += 1;
  }
  counts.participants = counts.available + counts.adapted;
  return counts;
};

export const availabilityChanges = (current, baseline, roster) => roster.flatMap((player) => {
  const next = current[player.player_id] || { status: 'available', observation: '' };
  const previous = baseline[player.player_id] || { status: 'available', observation: '' };
  return next.status !== previous.status || next.observation !== previous.observation
    ? [{ player_id: player.player_id, status: next.status, observation: next.observation || null }] : [];
});
