const dateValue = (value) => {
  const timestamp = Date.parse(`${value || ''}T12:00:00`);
  return Number.isFinite(timestamp) ? timestamp : 0;
};

const timeValue = (value) => {
  const match = String(value || '').match(/^(\d{2}):(\d{2})/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : -1;
};

const microcycleDescriptor = (row) => {
  const number = Number(row?.mc_number);
  if (Number.isInteger(number) && number > 0) {
    return { key: `mc:${number}`, label: `Microciclo ${number}`, number };
  }
  const pattern = String(row?.morphology_pattern || '').trim();
  if (pattern) return { key: `pattern:${pattern}`, label: pattern, number: null };
  return { key: 'none', label: 'Sin microciclo', number: null };
};

export const formatPlannedGroupDuration = (minutes) => {
  const total = Math.max(0, Number(minutes) || 0);
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return hours ? `${hours} h ${rest} min` : `${rest} min`;
};

export const groupPlannedSessions = (sessions = []) => {
  const groups = new Map();
  for (const row of sessions) {
    const descriptor = microcycleDescriptor(row);
    const current = groups.get(descriptor.key) || {
      ...descriptor, sessions: [], totalMinutes: 0, firstDate: null, lastDate: null,
    };
    current.sessions.push(row);
    current.totalMinutes += Number(row.total_minutes) || 0;
    if (!current.firstDate || dateValue(row.session_date) < dateValue(current.firstDate)) current.firstDate = row.session_date;
    if (!current.lastDate || dateValue(row.session_date) > dateValue(current.lastDate)) current.lastDate = row.session_date;
    groups.set(descriptor.key, current);
  }
  return [...groups.values()].map((group) => ({
    ...group,
    sessions: group.sessions.sort((a, b) =>
      dateValue(b.session_date) - dateValue(a.session_date) ||
      timeValue(b.starts_at) - timeValue(a.starts_at) ||
      String(b.id).localeCompare(String(a.id))),
  })).sort((a, b) => dateValue(b.lastDate) - dateValue(a.lastDate) ||
    (a.key === 'none' ? 1 : b.key === 'none' ? -1 : a.label.localeCompare(b.label, 'es')));
};

