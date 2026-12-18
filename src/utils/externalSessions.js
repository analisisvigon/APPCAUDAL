import { createEmptyPlannedEditor, createPlannedLibraryItem, getPlannedLibraryValue, getPlannedEditorIssues, plannedExerciseTaskDurationPreservingManual, plannedSeriesDuration } from './plannedSessions.js';
import { emptyDistribution, reconcileSpaceZones } from './plannedSessionDistributions.js';
import { splitTrainingObjectiveText, trainingObjectiveNames } from './trainingObjectiveText.js';
import { readTrainingTaskEditorPayload, serializeTrainingTaskEditorScene } from './trainingTaskEditorPayload.js';

export const externalNames = value => [...new Set(String(value || '').split(/[,\n]+/).map(name => name.trim()).filter(Boolean))];
export const externalItemObjectives = item => item.externalObjectives ?? trainingObjectiveNames(item.objectiveEntries);
export const externalObjectives = editor => [...new Set([...externalNames(editor.header.objectives), ...editor.slots.flatMap(slot => slot.items.flatMap(externalItemObjectives)).map(name => name.trim()).filter(Boolean)])];
export const blankExternalActivity = (id = crypto.randomUUID()) => ({ id, kind: 'free', title: '', description: '', comments: '', url: '', minutes: '', working: {}, externalObjectives: [] });
export const newExternalSession = () => ({ id: crypto.randomUUID(), revision: null, title: '', observed_team: '', category: '', coach: '', player_count: '', goalkeeper_count: '', document: {
  editor: createEmptyPlannedEditor(), roster: [], groups: '', distribution: emptyDistribution(), fieldDimensions: { length_m: '', width_m: '' }, exerciseDimensions: {}, activityImages: {},
} });
export const externalIdentity = session => ({ external: true, team_name: session.observed_team, label: [session.title, session.category].filter(Boolean).join(' · ') });
export const externalPrintData = session => ({ id: session.id, selected: externalIdentity(session), external: session, ...session.document,
  editor: { ...session.document.editor, id: session.id }, availability: {}, positionById: new Map() });
export function externalIssues(session) {
  const issues = getPlannedEditorIssues(session.document.editor, { starts_on: '0001-01-01', ends_on: '9999-12-31' });
  // Observation dates are optional. Exercise and text validation is shared with the team editor.
  const result = issues.filter(issue => issue.field !== 'session_date' || session.document.editor.session_date);
  if (!session.title.trim()) result.unshift({ field: 'title', message: 'Indica el título de la sesión.' });
  if ([session.title, session.observed_team, session.category, session.coach].some(value => value.length > 300)) result.unshift({ field: 'title', message: 'Título, equipo, categoría y entrenador admiten hasta 300 caracteres.' });
  if (!session.observed_team.trim()) result.unshift({ field: 'observed_team', message: 'Indica el equipo observado.' });
  for (const key of ['player_count', 'goalkeeper_count']) if (session[key] !== '' && (!/^\d+$/.test(String(session[key])) || Number(session[key]) > 999)) result.push({ field: key, message: 'Indica un número de participantes válido.' });
  for (const slot of session.document.editor.slots) for (const item of slot.items) {
    const count = getPlannedLibraryValue(item, 'series_count');
    const minutes = getPlannedLibraryValue(item, 'minutes_per_series');
    if ((count != null && count !== '') || (minutes != null && minutes !== '')) {
      const duration = plannedSeriesDuration(count, minutes);
      if (!duration || Number(item.minutes) !== duration) result.push({ field: 'series', slotId: slot.id, itemId: item.id, message: 'Indica series y minutos por serie válidos.' });
    }
  }
  return result;
}
export function copyExternalSession(session) {
  const copy = structuredClone(session);
  copy.id = crypto.randomUUID(); copy.revision = null; copy.title = `${copy.title.slice(0, 292)} (copia)`;
  copy.document.editor.id = null;
  return copy;
}
export function snapshotExternalTask(id, task) {
  const item = createPlannedLibraryItem(id, task);
  const parsed = readTrainingTaskEditorPayload(task.editor_payload);
  if (parsed.kind === 'v1') {
    const scene = parsed.scene;
    const elements = scene.board.elements.map(element => {
      if (!element.playerRef) return element;
      const { playerRef, ...participant } = element;
      return { ...participant, label: participant.label || playerRef.snapshot?.number || '' };
    });
    item.preview.editor_payload = serializeTrainingTaskEditorScene({ ...scene, board: { ...scene.board, elements },
      ...(scene.assignments ? { assignments: { ...scene.assignments, players: [] } } : {}) });
  }
  return { ...item, snapshot: { snapshot_version: 1, source_task_id: task.id, source: { ...item.preview, task_type: task.task_type, game_phase: task.game_phase, game_moment: task.game_moment }, working: {}, media: item.previewMedia },
    externalObjectives: [...new Set([...trainingObjectiveNames(task.objectiveEntries), ...externalNames(splitTrainingObjectiveText(task.objective).manual)])], statisticalClassification: { task_type: task.task_type, game_phase: task.game_phase, game_moment: task.game_moment } };
}
export function updateExternalActivity(slot, itemId, key, value) {
  const items = slot.items.map(item => {
    if (item.id !== itemId) return item;
    if (['externalObjectives', 'statisticalClassification', 'title', 'description', 'comments', 'url', 'video_urls'].includes(key) && (item.kind === 'free' || ['externalObjectives', 'statisticalClassification'].includes(key))) return { ...item, [key]: value };
    const working = { ...item.working, [key]: value };
    if (key === 'minutes') return { ...item, minutes: value, working: { ...working, duration_minutes: value || null } };
    const next = { ...item, working };
    if (['series_count', 'minutes_per_series'].includes(key)) {
      working[key] = value === '' ? null : Number(value);
      const total = plannedSeriesDuration(getPlannedLibraryValue(next, 'series_count'), getPlannedLibraryValue(next, 'minutes_per_series'));
      if (total) return { ...next, minutes: String(total), working: { ...working, duration_minutes: total } };
    }
    return next;
  });
  return { ...slot, items, duration: ['minutes', 'series_count', 'minutes_per_series'].includes(key) ? plannedExerciseTaskDurationPreservingManual(items, slot.duration) : slot.duration };
}
export function externalRoster(text, previous = []) {
  return [...new Set(String(text).split('\n').map(line => line.trim()).filter(Boolean))].map(name => previous.find(row => row.player_name_snapshot === name) || ({ player_id: crypto.randomUUID(), player_name_snapshot: name }));
}
export function externalDistribution(document, slots = document.editor.slots) {
  return { ...document.distribution, space_zones: reconcileSpaceZones(document.distribution.space_zones, slots) };
}
