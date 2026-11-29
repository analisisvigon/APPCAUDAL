import { calendarWeekDays } from './teamCalendar.js';

export function mcWeekIssue(rows, cts, sessionId, date, number) {
  if (!number || !date) return '';
  const days = calendarWeekDays(date);
  const start = days[0], end = days[6];
  for (const row of rows) {
    if (row.club_team_season_id !== cts || row.id === sessionId || row.mc_number == null) continue;
    const sameWeek = start <= row.session_date && row.session_date <= end;
    if (sameWeek && row.mc_number !== Number(number)) return `Esta semana ya tiene asignado el MC ${row.mc_number}.`;
    if (!sameWeek && row.mc_number === Number(number)) return `El MC ${number} pertenece a otra semana (sesión del ${row.session_date}).`;
  }
  return '';
}
