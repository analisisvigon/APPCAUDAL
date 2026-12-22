import { buildTeamCalendarEvents, calendarDateKey, calendarLocalDateKey, calendarTime } from './teamCalendar.js';
import { getMatchStatusPresentation } from './matchStatus.js';
import { formatMatchCalendarRound } from './matchCalendarCard.js';

export const EXTRA_TYPES = {
  rest: { label: 'Descanso', icon: '☾', color: '#94a3b8', group: 'rest' },
  travel: { label: 'Viaje', icon: '✈', color: '#38bdf8', group: 'travel' },
  camp: { label: 'Concentración', icon: '⌂', color: '#22d3ee', group: 'travel' },
  meal: { label: 'Comida', icon: '♨', color: '#fbbf24', group: 'other' },
  video: { label: 'Vídeo', icon: '▶', color: '#a78bfa', group: 'meetings' },
  meeting: { label: 'Reunión', icon: '▤', color: '#c084fc', group: 'meetings' },
  gym: { label: 'Gimnasio', icon: '◆', color: '#fb923c', group: 'other' },
  other: { label: 'Otro evento', icon: '•', color: '#cbd5e1', group: 'other' },
};
export const AGENDA_TYPES = {
  realized: { label: 'Realizado', icon: '✓', color: '#34d399', group: 'training' },
  confirmed: { label: 'Confirmado', icon: '◉', color: '#60a5fa', group: 'training' },
  draft: { label: 'Borrador', icon: '✎', color: '#94a3b8', group: 'training' },
  unverified: { label: 'Estado pendiente', icon: '?', color: '#60a5fa', group: 'training' },
  cancelled: { label: 'Anulado', icon: '×', color: '#f87171', group: 'training' },
  official: { label: 'Oficial', icon: '⚽', color: '#60a5fa', group: 'matches' },
  friendly: { label: 'Amistoso', icon: '⚽', color: '#a78bfa', group: 'matches' },
  ...EXTRA_TYPES,
};
export const AGENDA_FILTERS = [
  ['training', 'Entrenamientos'], ['matches', 'Partidos'], ['rest', 'Descansos'],
  ['travel', 'Viajes y concentraciones'], ['meetings', 'Vídeo y reuniones'], ['other', 'Otros'],
];

export function normalizeAgendaDraft(draft, context) {
  const { type, start_date, all_day } = draft;
  const end_date = draft.end_date || start_date;
  const start_time = all_day ? '' : calendarTime(draft.start_time);
  const end_time = all_day ? '' : calendarTime(draft.end_time);
  if (!Object.hasOwn(EXTRA_TYPES, type) || !start_date || calendarDateKey(start_date) !== start_date ||
      calendarDateKey(end_date) !== end_date || end_date < start_date ||
      start_date < context.starts_on || end_date > context.ends_on)
    throw new Error('Introduce un intervalo válido dentro de la temporada.');
  if (end_date === start_date && start_time && end_time && end_time < start_time)
    throw new Error('La hora de finalización debe ser posterior a la de inicio.');
  return { type, title: draft.title?.trim() || EXTRA_TYPES[type].label,
    start_date, end_date, start_time: start_time || null, end_time: end_time || null,
    all_day: Boolean(all_day), location: draft.location?.trim() || null,
    notes: draft.notes?.trim() || null };
}

export function buildAgendaEvents(sessions, matches, teams, competitions, extra, realizationVerified = true) {
  const sessionById = new Map(sessions.map(s => [String(s.id), s]));
  const canonical = buildTeamCalendarEvents(sessions.filter(s => !s.retired_at), matches, teams, competitions);
  return [...canonical.map(event => {
    if (event.kind === 'training') {
      const session = sessionById.get(event.id);
      return { ...event, source: 'training', type: event.cancelled ? 'cancelled' :
        session.planning_state !== 'confirmed' ? 'draft' : session.realized_at ? 'realized' :
          realizationVerified ? 'confirmed' : 'unverified', location: session.location };
    }
    return { ...event, source: 'match', type: event.kind === 'friendly' ? 'friendly' : 'official',
      location: event.match.stadium, round: formatMatchCalendarRound(event.match.round),
      statusText: getMatchStatusPresentation(event.match).label };
  }), ...extra.filter(row => Object.hasOwn(EXTRA_TYPES, row.type)).map(row => ({
    ...row, source: 'extra', date: row.start_date, endDate: row.end_date,
    time: calendarTime(row.start_time), endTime: calendarTime(row.end_time),
  }))].sort((a, b) => a.date.localeCompare(b.date) || compareAgendaTimes(a, b));
}

export function compareAgendaTimes(a, b) {
  return Number(Boolean(b.all_day)) - Number(Boolean(a.all_day)) ||
    (a.time || '99:99').localeCompare(b.time || '99:99') || a.title.localeCompare(b.title);
}
export const agendaTime = (event, day = event.date) => {
  if (event.all_day) return 'Todo el día';
  if (day > event.date && day < event.endDate) return 'En curso';
  if (day > event.date) return event.endTime ? `Hasta ${event.endTime}` : 'Hora pendiente';
  if (event.endDate && event.endDate > event.date) return event.time ? `Desde ${event.time}` : 'Hora pendiente';
  if (!event.time && event.endTime) return `Hasta ${event.endTime}`;
  return [event.time, event.endTime].filter(Boolean).join(' – ') || 'Hora pendiente';
};
export const overlapsAgenda = (event, start, end) => event.date <= end && (event.endDate || event.date) >= start;
export const agendaDays = (start, end) => {
  if (!calendarDateKey(start) || !calendarDateKey(end) || start > end) return [];
  const date = new Date(`${start}T12:00:00`);
  const days = [];
  while (calendarLocalDateKey(date) <= end) {
    days.push(calendarLocalDateKey(date));
    date.setDate(date.getDate() + 1);
  }
  return days;
};
export const agendaEventsOn = (events, date) => events.filter(event => overlapsAgenda(event, date, date)).sort(compareAgendaTimes);

// MC assignment is manual per session. The range represents the first and last
// recorded session with that number, even when it crosses a calendar week.
export function agendaMicrocycles(sessions, contextId) {
  const ranges = new Map();
  for (const session of sessions) {
    const number = session.mc_number;
    const date = calendarDateKey(session.session_date);
    if (session.club_team_season_id !== contextId || session.retired_at ||
        !Number.isInteger(number) || number < 1 || !date) continue;
    const range = ranges.get(number) || { number, start: date, end: date, dates: [] };
    range.start = date < range.start ? date : range.start;
    range.end = date > range.end ? date : range.end;
    range.dates.push(date);
    ranges.set(number, range);
  }
  return [...ranges.values()].sort((a, b) => a.start.localeCompare(b.start) || a.number - b.number);
}
export function agendaSummary(events, microcycles, start, end) {
  const visible = events.filter(event => overlapsAgenda(event, start, end));
  return [
    ['Entrenamientos', visible.filter(e => e.source === 'training' && e.type !== 'cancelled').length],
    ['Oficiales', visible.filter(e => e.type === 'official').length],
    ['Amistosos', visible.filter(e => e.type === 'friendly').length],
    ['Descansos', visible.filter(e => e.type === 'rest').length],
    ['Microciclos', microcycles.filter(mc => mc.start <= end && mc.end >= start).length],
  ];
}
