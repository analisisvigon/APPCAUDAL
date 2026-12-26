export const MATCH_INCIDENT_TYPES = {
  yellow1: { label: 'Primera amarilla', key: 'yellow_card' },
  yellow2: { label: 'Segunda amarilla · expulsión', key: 'yellow_card' },
  red: { label: 'Roja directa', key: 'red_card' },
  injury: { label: 'Lesión', key: 'injury' },
};

const owns = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

// Missing keys mean no incident. A null value means an existing incident without a recorded minute.
export function getMatchIncidents(stats = {}) {
  const saved = stats.incidentMinutes ?? stats.incident_minutes;
  if (saved && typeof saved === 'object' && !Array.isArray(saved)) return { ...saved };
  const incidents = {};
  const yellowCount = Number(stats.yellowCount ?? stats.yellow_count ?? (stats.yellow ? 1 : 0));
  if (yellowCount > 0) incidents.yellow1 = null;
  if (yellowCount > 1) incidents.yellow2 = null;
  if (stats.red && yellowCount < 2) incidents.red = null;
  if (stats.injured) incidents.injury = null;
  return incidents;
}

export function parseIncidentMinute(value, duration = 90) {
  const raw = String(value ?? '').trim();
  const match = raw.match(/^(\d{1,3})(?:\s*\+\s*(\d{1,2}))?$/);
  if (!match) return null;
  const base = Number(match[1]);
  const added = Number(match[2] || 0);
  const ends = duration > 90
    ? [45, 90, ...(duration > 105 ? [105] : []), duration]
    : [Math.ceil(duration / 2), duration];
  if (base < 1 || base > duration || (match[2] && (!added || !ends.includes(base)))) return null;
  return { label: added ? `${base}+${added}` : String(base), minute: base, added, period: ends.findIndex(end => base <= end) + 1, order: base * 100 + added };
}

export function validateMatchIncidents(incidents, duration) {
  if (owns(incidents, 'yellow2') && !owns(incidents, 'yellow1')) return 'Registra primero la primera amarilla.';
  if (owns(incidents, 'yellow2') && owns(incidents, 'red')) return 'Ya existe una expulsión. Corrige el registro anterior.';
  for (const [kind, value] of Object.entries(incidents)) {
    if (!owns(MATCH_INCIDENT_TYPES, kind) || (value !== null && !parseIncidentMinute(value, duration))) return 'Minuto de incidencia no válido.';
  }
  const first = parseIncidentMinute(incidents.yellow1, duration);
  const second = parseIncidentMinute(incidents.yellow2 ?? incidents.red, duration);
  if (first && second && first.order > second.order) return 'La primera amarilla debe ser anterior a la expulsión.';
  return '';
}

export function getMatchDismissals(playerStats = {}, duration = 90) {
  return Object.entries(playerStats).flatMap(([playerName, stats]) => {
    const incidents = getMatchIncidents(stats);
    const parsed = parseIncidentMinute(incidents.yellow2 ?? incidents.red, duration);
    const playerId = stats.jugadorId || stats.jugador_id || stats.playerId;
    return parsed && playerId ? [{ playerId, playerName, ...parsed }] : [];
  });
}
