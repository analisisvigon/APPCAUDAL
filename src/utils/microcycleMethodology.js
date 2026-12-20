import { aggregateTrainingObjectives } from './groupTrainingObjectives.js';
import { activityObjectiveState } from '../data/trainingObjectiveAssignments.js';

export const METHODOLOGY_VIEWS = [
  ['types', 'Tipologías'], ['phases', 'Fases'], ['moments', 'Momentos'],
  ['families', 'Familias de objetivos'], ['objectives', 'Objetivos específicos'],
];
export const METHODOLOGY_METRICS = [['minutes', 'Minutos'], ['percentage', 'Porcentaje'], ['count', 'Actividades']];
const cycleKey = activity => activity.mc == null ? 'none' : String(activity.mc);
const keys = {
  types: a => a.typeKey,
  phases: a => a.effectiveClassification?.game_phase,
  moments: a => a.effectiveClassification?.game_moment && `${a.effectiveClassification.game_phase}:${a.effectiveClassification.game_moment}`,
};
const summarize = (activities, denominator) => {
  const known = activities.filter(a => a.minutes != null);
  return { count: activities.length, minutes: known.length ? known.reduce((sum, a) => sum + a.minutes, 0) : null,
    unknownMinutes: activities.length - known.length, sessions: new Set(activities.map(a => a.sessionId)).size,
    percentage: denominator ? activities.length * 100 / denominator : null, activities };
};
const order = (a, b) => b.count - a.count || a.label.localeCompare(b.label, 'es');

function groupView(activities, view, catalog, assignments) {
  const grouped = new Map();
  const objectiveView = view === 'families' || view === 'objectives';
  const valid = activities.filter(a => objectiveView ? assignments && activityObjectiveState(assignments.get(a.id)) !== 'pending' : keys[view](a));
  // Existing web denominators: all realized activities for types and objectives;
  // activities with valid phase/moment for those two classifications.
  const denominator = view === 'phases' || view === 'moments' ? valid.length : activities.length;
  if (objectiveView && assignments) {
    const summary = aggregateTrainingObjectives(activities, assignments, { includeFamilyActivities: true });
    const rows = view === 'families' ? summary.familyRows : summary.rows;
    for (const row of rows) grouped.set(row.id, { key: row.id, label: row.name, activities: row.activities.map(entry => entry.activity) });
  } else if (!objectiveView) {
    for (const activity of valid) {
      const key = keys[view](activity);
      const definition = catalog.find(row => row.key === key);
      if (!grouped.has(key)) grouped.set(key, { key, label: definition?.label || key, color: definition?.color, activities: [] });
      grouped.get(key).activities.push(activity);
    }
  }
  const rows = [...grouped.values()].map(row => ({ ...row, ...summarize(row.activities, denominator) })).sort(order);
  return { rows, denominator, validCount: valid.length, missing: activities.length - valid.length,
    knownMinutes: valid.some(a => a.minutes != null) };
}

export function buildMicrocycleMethodology(analysis, assignments) {
  const activities = analysis.activities || [];
  const cycles = [...(analysis.microcycles || [])].sort((a,b) => a.key === 'none' ? 1 : b.key === 'none' ? -1 : a.from.localeCompare(b.from) || Number(a.key) - Number(b.key));
  const buildViews = items => Object.fromEntries(METHODOLOGY_VIEWS.map(([key]) => [key, groupView(items, key, analysis[key] || [], assignments)]));
  const profiles = cycles.map(cycle => {
    const items = activities.filter(a => cycleKey(a) === cycle.key);
    const status = assignments ? items.reduce((counts, a) => {
      counts[activityObjectiveState(assignments.get(a.id))]++; return counts;
    }, { classified: 0, omitted: 0, pending: 0 }) : null;
    return { ...cycle, views: buildViews(items), status };
  });
  const totals = buildViews(activities);
  return { profiles, totals };
}

export function methodologyCell(view, key, metric) {
  const row = view.rows.find(item => item.key === key);
  if (!view.validCount || (metric === 'minutes' && !view.knownMinutes)) return null;
  if (!row) return 0;
  return row[metric];
}
export function methodologyMatrix(model, view, metric) {
  const columns = model.profiles;
  const rows = model.totals[view].rows.map(row => {
    const values = columns.map(profile => methodologyCell(profile.views[view], row.key, metric));
    const known = values.filter(value => value != null);
    return { ...row, values, total: methodologyCell(model.totals[view], row.key, metric),
      average: known.length && methodologyCell(model.totals[view], row.key, metric) != null ? known.reduce((sum, value) => sum + value, 0) / known.length : null };
  }).sort((a,b) => (b.total ?? -1) - (a.total ?? -1) || a.label.localeCompare(b.label, 'es'));
  return { columns, rows };
}
