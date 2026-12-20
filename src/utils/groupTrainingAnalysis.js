import { getTrainingTaskTypeDefinition, TRAINING_TASK_TYPES, TRAINING_TASK_PHASES, TRAINING_TASK_MOMENTS } from './trainingTasks.js';
import { classificationIsComplete, classificationIsReviewed } from './freeActivityClassification.js';

const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0;
const unique = rows => [...new Map(rows.map(r => [r.id, r])).values()];
const taskTypesByKey = new Map(TRAINING_TASK_TYPES.map(type => [type.key, type]));
const bucket = (map, key, label, color) => {
  if (!map.has(key)) map.set(key, { key, label, color, count: 0, minutes: 0, unknownMinutes: 0, lastDate: '', sessions: 0, from: '', to: '' });
  return map.get(key);
};
const add = (row, activity) => {
  row.count++;
  if (activity.minutes == null) row.unknownMinutes++;
  else row.minutes += activity.minutes;
  if (activity.date > row.lastDate) row.lastDate = activity.date;
};
// The correction is a complete selection. An explicitly empty field must not
// fall back to the original snapshot or the planning classification.
export function aggregateGroupTraining(data, ctsId, filters = {}) {
  const realized = new Set(data.realizations.map(r => r.session_id));
  const sessions = unique(data.sessions).filter(s => s.club_team_season_id === ctsId && realized.has(s.id)
    && (!s.planning_state || s.planning_state === 'confirmed') && !s.cancelled_at && !s.retired_at
    && (!filters.from || s.session_date >= filters.from) && (!filters.to || s.session_date <= filters.to)
    && (!filters.mc || (filters.mc === 'none' ? s.mc_number == null : String(s.mc_number) === filters.mc)));
  const sessionMap = new Map(sessions.map(s => [s.id, s]));
  const slots = unique(data.slots).filter(s => sessionMap.has(s.session_id));
  const slotMap = new Map(slots.map(s => [s.id, s]));
  const items = unique(data.items).filter(i => slotMap.get(i.slot_id)?.session_id === i.session_id);
  const counts = new Map();
  items.forEach(i => counts.set(i.slot_id, (counts.get(i.slot_id) || 0) + 1));
  const quality = {
    missingType: 0, noType: 0, unnormalizedType: 0, unclassifiedMinutes: 0,
    unclassifiedUnknownMinutes: 0, missingPhase: 0, missingMoment: 0,
    pendingReview: 0, reviewedFree: 0, withoutOwn: 0, derived: 0, indeterminate: 0,
    invalidDuration: 0, invalidSlots: slots.filter(s => !positive(s.duration_minutes)).length,
  };
  const types = new Map(), phases = new Map(), moments = new Map(), microcycles = new Map(), microcycleBreakdown = new Map();
  const freeActivities = [], unclassifiedActivities = [], activities = [];
  let phaseActivityCount = 0, momentActivityCount = 0;
  for (const s of sessions) {
    const group = bucket(microcycles, s.mc_number == null ? 'none' : String(s.mc_number), s.mc_number == null ? 'Sin MC' : `MC ${s.mc_number}`);
    group.sessions++;
    if (!group.from || s.session_date < group.from) group.from = s.session_date;
    if (!group.to || s.session_date > group.to) group.to = s.session_date;
    if (!microcycleBreakdown.has(group.key)) microcycleBreakdown.set(group.key, { key: group.key, types: new Map(), phases: new Map(), moments: new Map() });
  }
  for (const sl of slots) {
    const s = sessionMap.get(sl.session_id);
    if (positive(sl.duration_minutes)) microcycles.get(s.mc_number == null ? 'none' : String(s.mc_number)).minutes += sl.duration_minutes;
  }
  for (const i of items) {
    const sl = slotMap.get(i.slot_id), s = sessionMap.get(i.session_id);
    const own = positive(i.activity_minutes) && positive(sl.duration_minutes) && i.activity_minutes <= sl.duration_minutes;
    const derived = i.activity_minutes == null && counts.get(sl.id) === 1 && positive(sl.duration_minutes);
    const minutes = own ? i.activity_minutes : derived ? sl.duration_minutes : null;
    if (!own) quality.withoutOwn++;
    if (derived) quality.derived++;
    if (minutes == null) quality.indeterminate++;
    if (i.activity_minutes != null && !own) quality.invalidDuration++;
    const original = i.kind === 'library_task' ? i.task_snapshot?.source || {} : i.statistical_classification || {};
    const source = i.classificationCorrection?.correction ?? original;
    const type = getTrainingTaskTypeDefinition(source.task_type);
    const typeDefinition = taskTypesByKey.get(type.key);
    const rawType = source.task_type == null ? '' : String(source.task_type).trim();
    const hasValidType = Boolean(typeDefinition);
    const typeLabel = typeDefinition?.label || (rawType ? `${rawType} (no normalizado)` : 'Sin tipología válida');
    const phase = TRAINING_TASK_PHASES.find(p => p.value && p.value === source.game_phase);
    const moment = TRAINING_TASK_MOMENTS[phase?.value]?.find(m => m.value === source.game_moment);
    if (i.kind === 'free') {
      const reviewed = classificationIsReviewed(source);
      freeActivities.push({
        ...i, date: s.session_date, sessionNumber: s.session_number, mc: s.mc_number,
        minutes, hasValidType, typeLabel,
        phaseLabel: phase?.label || 'Sin fase',
        momentLabel: moment?.label || 'Sin momento',
        minuteSource: own ? 'propios' : derived ? 'derivados' : 'indeterminados',
        complete: classificationIsComplete(source), reviewed,
      });
      if (reviewed) quality.reviewedFree++;
      else quality.pendingReview++;
    }
    const activity = {
      ...i,
      date: s.session_date,
      sessionId: s.id,
      sessionNumber: s.session_number,
      mc: s.mc_number,
      minutes,
      slotMinutes: positive(sl.duration_minutes) ? sl.duration_minutes : null,
      minuteSource: own ? 'propios' : derived ? 'derivados' : 'indeterminados',
      hasValidType,
      typeKey: typeDefinition?.key || '',
      typeLabel,
      phaseLabel: phase?.label || 'Sin fase',
      momentLabel: moment?.label || 'Sin momento',
      rawType,
      displayName: i.free_title || original.name || original.title || 'Actividad sin nombre',
      effectiveClassification: { task_type: typeDefinition?.key ?? null, game_phase: phase?.value ?? null,
        game_moment: moment?.value ?? null, reviewed: i.kind === 'free' && classificationIsReviewed(source) },
    };
    activities.push(activity);
    if (!hasValidType) {
      quality.missingType++;
      quality.unclassifiedMinutes += minutes || 0;
      if (minutes == null) quality.unclassifiedUnknownMinutes++;
      if (rawType) quality.unnormalizedType++;
      else quality.noType++;
      unclassifiedActivities.push(activity);
    }
    if (!phase) quality.missingPhase++;
    if (!moment) quality.missingMoment++;
    if (hasValidType) add(bucket(types, type.key, typeDefinition.label, typeDefinition.color), { minutes, date: s.session_date });
    if (phase) {
      phaseActivityCount++;
      add(bucket(phases, phase.value, phase.label), { minutes, date: s.session_date });
    }
    if (phase && moment) {
      momentActivityCount++;
      add(bucket(moments, `${phase.value}:${moment.value}`, `${phase.label} · ${moment.label}`), { minutes, date: s.session_date });
    }
    const breakdown = microcycleBreakdown.get(s.mc_number == null ? 'none' : String(s.mc_number));
    if (hasValidType) add(bucket(breakdown.types, type.key, typeDefinition.label, typeDefinition.color), { minutes, date: s.session_date });
    if (phase) add(bucket(breakdown.phases, phase.value, phase.label), { minutes, date: s.session_date });
    if (phase && moment) add(bucket(breakdown.moments, `${phase.value}:${moment.value}`, `${phase.label} · ${moment.label}`), { minutes, date: s.session_date });
    microcycles.get(s.mc_number == null ? 'none' : String(s.mc_number)).count++;
  }
  const minutes = slots.reduce((total, s) => total + (positive(s.duration_minutes) ? s.duration_minutes : 0), 0);
  return { sessionCount: sessions.length, minutes, average: sessions.length ? minutes / sessions.length : 0,
    activityCount: items.length, phaseActivityCount, momentActivityCount,
    libraryCount: items.filter(i => i.kind === 'library_task').length,
    freeCount: items.filter(i => i.kind === 'free').length, quality,
    freeActivities, unclassifiedActivities, activities, types: [...types.values()], phases: [...phases.values()], moments: [...moments.values()],
    microcycles: [...microcycles.values()].sort((a, b) => a.key === 'none' ? 1 : b.key === 'none' ? -1 : Number(a.key) - Number(b.key)),
    microcycleBreakdown: [...microcycleBreakdown.values()].map((row) => ({ ...row, types: [...row.types.values()], phases: [...row.phases.values()], moments: [...row.moments.values()] })) };
}
