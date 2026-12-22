import { calendarWeekDays } from './teamCalendar.js';

// Visual segments only. The original MC dates and assignments remain intact.
export function microcycleSegments(days, microcycles) {
  const lanes = [];
  return microcycles.flatMap((mc, index) => {
    const first = days.findIndex(day => day && day >= mc.start && day <= mc.end);
    if (first < 0) return [];
    const last = days.findLastIndex(day => day && day >= mc.start && day <= mc.end);
    let lane = lanes.findIndex(end => end < first);
    if (lane < 0) lane = lanes.length;
    lanes[lane] = last;
    return [{ mc, first, last, lane, tone: index % 2, date: mc.dates.find(day => days.includes(day)) || mc.dates[0] }];
  });
}

export function agendaWeekRows(days) {
  const rows = [];
  for (let i = 0; i < days.length; i += 7) rows.push(days.slice(i, i + 7));
  return rows;
}

export function agendaDatedWeeks(days) {
  const included = new Set(days.filter(Boolean));
  const weeks = new Map();
  for (const day of included) {
    const week = calendarWeekDays(day);
    if (!weeks.has(week[0])) weeks.set(week[0], week.map(date => included.has(date) ? date : null));
  }
  return [...weeks.values()];
}

export const agendaStatusText = (event, meta) =>
  event.source === 'training' && ['realized', 'confirmed'].includes(event.type) ? '' :
    event.source === 'training' && event.type === 'draft' && event.title.toLowerCase().includes('borrador') ? '' :
    event.source === 'match' ? '' : meta.label;
