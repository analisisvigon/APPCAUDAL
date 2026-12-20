// Las duraciones y los ejercicios de este modelo proceden del análisis de sesiones realizadas.
// effective_selection resuelve la precedencia de la corrección, incluido el caso de [].
export function aggregateTrainingObjectives(activities, assignments, { familyId, priority, includeFamilyActivities = false } = {}) {
  const families = new Map();
  const familyRows = new Map();
  const allObjectives = new Set();
  const rows = new Map();
  const activityById = new Map(activities.map(activity => [activity.id, activity]));
  let classified = 0;
  for (const activity of activityById.values()) {
    const entries = new Map();
    const activeFamilies = new Set();
    for (const entry of assignments.get(activity.id)?.effective_selection || []) {
      if (entry?.id && (!entries.has(entry.id) || entry.primary === true)) entries.set(entry.id, entry);
    }
    if (entries.size) classified++;
    for (const entry of entries.values()) {
      const { id, name, family_id: family, family_name: familyName } = entry;
      allObjectives.add(id);
      if (family && (!families.has(family) || families.get(family).lastDate < activity.date)) {
        families.set(family, { id: family, name: familyName, lastDate: activity.date });
      }
      const primary = entry.primary === true;
      if ((familyId && familyId !== family) ||
          (priority === 'primary' && !primary) || (priority === 'secondary' && primary)) continue;
      if (!rows.has(id)) rows.set(id, {
        id, name, familyId: family, familyName, lastDate: activity.date,
        activities: [], sessions: new Set(), minutes: 0, unknownMinutes: 0,
      });
      const row = rows.get(id);
      if (row.lastDate < activity.date) {
        Object.assign(row, { lastDate: activity.date, name, familyId: family, familyName });
      }
      row.activities.push({ activity, primary, familyName });
      row.sessions.add(activity.sessionId);
      if (activity.minutes == null) row.unknownMinutes++;
      else row.minutes += activity.minutes;
      if (family && !activeFamilies.has(family)) {
        activeFamilies.add(family);
        const group = familyRows.get(family) || { id: family, name: familyName, activities: [] };
        group.activities.push({ activity });
        familyRows.set(family, group);
      }
    }
  }
  const total = activityById.size;
  return {
    total, classified, objectiveCount: allObjectives.size, familyCount: families.size,
    families: [...families.values()].sort((a, b) => a.name.localeCompare(b.name, 'es')),
    familyRows: [...familyRows.values()].map(({ id, activities: matches }) => ({
      id, name: families.get(id).name, ...(includeFamilyActivities ? { activities: matches } : {}), ...summarizeObjectiveOccurrences(matches), percentage: matches.length * 100 / total,
    })),
    rows: [...rows.values()].map(({ sessions, ...row }) => ({
      ...row,
      count: row.activities.length,
      percentage: row.activities.length * 100 / total,
      sessions: sessions.size,
      minutes: row.unknownMinutes === row.activities.length ? null : row.minutes,
      ...objectiveMicrocycles(row.activities),
    })),
  };
}

function summarizeObjectiveOccurrences(entries) {
  const known = entries.filter(({ activity }) => activity.minutes != null);
  return {
    count: entries.length,
    sessions: new Set(entries.map(({ activity }) => activity.sessionId)).size,
    minutes: known.length ? known.reduce((sum, { activity }) => sum + activity.minutes, 0) : null,
  };
}

function objectiveMicrocycles(entries) {
  const groups = new Map();
  for (const entry of entries) {
    const key = entry.activity.mc ?? null;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry);
  }
  const microcycles = [...groups].map(([key, group]) => ({
    key, label: key == null ? 'Sin microciclo' : `MC ${key}`,
    lastDate: group.reduce((last, { activity }) => activity.date > last ? activity.date : last, ''),
    ...summarizeObjectiveOccurrences(group),
  })).sort((a, b) => a.lastDate.localeCompare(b.lastDate) || (a.key ?? -1) - (b.key ?? -1));
  return { microcycles, lastMicrocycle: microcycles.filter(row => row.key != null).at(-1)?.label || null };
}
