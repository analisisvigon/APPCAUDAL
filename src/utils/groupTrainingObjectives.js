// Las duraciones y los ejercicios de este modelo proceden del análisis de sesiones realizadas.
// effective_selection resuelve la precedencia de la corrección, incluido el caso de [].
export function aggregateTrainingObjectives(activities, assignments, { familyId, priority } = {}) {
  const families = new Map();
  const allObjectives = new Set();
  const rows = new Map();
  const activityById = new Map(activities.map(activity => [activity.id, activity]));
  let classified = 0;
  for (const activity of activityById.values()) {
    const entries = new Map();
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
    }
  }
  const total = activityById.size;
  return {
    total, classified, objectiveCount: allObjectives.size, familyCount: families.size,
    families: [...families.values()].sort((a, b) => a.name.localeCompare(b.name, 'es')),
    rows: [...rows.values()].map(({ sessions, ...row }) => ({
      ...row,
      count: row.activities.length,
      percentage: row.activities.length * 100 / total,
      sessions: sessions.size,
      minutes: row.unknownMinutes === row.activities.length ? null : row.minutes,
    })),
  };
}
