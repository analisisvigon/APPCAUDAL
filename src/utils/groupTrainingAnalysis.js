import { getTrainingTaskTypeDefinition, TRAINING_TASK_TYPES, TRAINING_TASK_PHASES, TRAINING_TASK_MOMENTS } from './trainingTasks.js';
import { classificationIsComplete, classificationIsReviewed } from './freeActivityClassification.js';

const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0;
const unique = rows => [...new Map(rows.map(r => [r.id, r])).values()];
const bucket = (map, key, label) => {
  if (!map.has(key)) map.set(key, { key, label, count: 0, minutes: 0, unknownMinutes: 0, lastDate: '', sessions: 0 });
  return map.get(key);
};
const add = (row, activity) => {
  row.count++;
  if (activity.minutes == null) row.unknownMinutes++;
  else row.minutes += activity.minutes;
  if (activity.date > row.lastDate) row.lastDate = activity.date;
};
// Classification fields are not in the snapshot's editable working whitelist.
// Consequently task_type/game_phase/game_moment must come from source.
export function aggregateGroupTraining(data, ctsId, filters = {}) {
  const realized = new Set(data.realizations.map(r => r.session_id));
  const sessions = unique(data.sessions).filter(s => s.club_team_season_id === ctsId && realized.has(s.id)
    && (!filters.from || s.session_date >= filters.from) && (!filters.to || s.session_date <= filters.to)
    && (!filters.mc || (filters.mc === 'none' ? s.mc_number == null : String(s.mc_number) === filters.mc)));
  const sessionMap = new Map(sessions.map(s => [s.id, s]));
  const slots = unique(data.slots).filter(s => sessionMap.has(s.session_id));
  const slotMap = new Map(slots.map(s => [s.id, s]));
  const items = unique(data.items).filter(i => slotMap.get(i.slot_id)?.session_id === i.session_id);
  const counts = new Map();
  items.forEach(i => counts.set(i.slot_id, (counts.get(i.slot_id) || 0) + 1));
  const quality = { missingType: 0, missingPhase: 0, missingMoment: 0, pendingReview: 0, reviewedFree: 0, withoutOwn: 0, derived: 0, indeterminate: 0, invalidDuration: 0, invalidSlots: slots.filter(s => !positive(s.duration_minutes)).length };
  const types = new Map(), phases = new Map(), moments = new Map(), microcycles = new Map(), freeActivities = [];
  for (const s of sessions) bucket(microcycles, s.mc_number == null ? 'none' : String(s.mc_number), s.mc_number == null ? 'Sin MC' : `MC ${s.mc_number}`).sessions++;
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
    const source = i.kind === 'library_task' ? i.task_snapshot?.source || {} : i.statistical_classification || {};
    const type = getTrainingTaskTypeDefinition(source.task_type);
    const typeKey = type.key || (i.kind === 'free' ? 'free' : `unknown:${source.task_type || ''}`);
    const typeLabel = type.key ? TRAINING_TASK_TYPES.find(t => t.key === type.key).label : source.task_type ? `${source.task_type} (no normalizado)` : 'Sin clasificar';
    const phase = TRAINING_TASK_PHASES.find(p => p.value && p.value === source.game_phase);
    const moment = TRAINING_TASK_MOMENTS[phase?.value]?.find(m => m.value === source.game_moment);
    if (i.kind === 'free') {
      const reviewed = classificationIsReviewed(i.statistical_classification);
      freeActivities.push({ ...i, date: s.session_date, mc: s.mc_number, minutes,
        minuteSource: own ? 'propios' : derived ? 'derivados' : 'indeterminados',
        complete: classificationIsComplete(i.statistical_classification), reviewed });
      if (reviewed) quality.reviewedFree++;
      else quality.pendingReview++;
    }
    if (!type.key) quality.missingType++;
    if (!phase) quality.missingPhase++;
    if (!moment) quality.missingMoment++;
    const activity = { minutes, date: s.session_date };
    add(bucket(types, typeKey, typeLabel), activity);
    add(bucket(phases, phase?.value || 'none', phase?.label || 'Sin fase'), activity);
    add(bucket(moments, `${phase?.value || 'none'}:${moment?.value || 'none'}`, `${phase?.label || 'Sin fase'} · ${moment?.label || 'Sin momento'}`), activity);
    microcycles.get(s.mc_number == null ? 'none' : String(s.mc_number)).count++;
  }
  const minutes = slots.reduce((total, s) => total + (positive(s.duration_minutes) ? s.duration_minutes : 0), 0);
  return { sessionCount: sessions.length, minutes, average: sessions.length ? minutes / sessions.length : 0,
    activityCount: items.length, libraryCount: items.filter(i => i.kind === 'library_task').length,
    freeCount: items.filter(i => i.kind === 'free').length, quality,
    freeActivities, types: [...types.values()], phases: [...phases.values()], moments: [...moments.values()],
    microcycles: [...microcycles.values()].sort((a, b) => a.key === 'none' ? 1 : b.key === 'none' ? -1 : Number(a.key) - Number(b.key)) };
}
