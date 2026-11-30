import { TRAINING_TASK_TYPES, TRAINING_TASK_PHASES, TRAINING_TASK_MOMENTS } from './trainingTasks.js';
export const emptyClassification = () => ({ task_type: null, game_phase: null, game_moment: null });
export function validClassification(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (Object.keys(value).some(k => !['task_type', 'game_phase', 'game_moment'].includes(k))) return false;
  return (value.task_type == null || TRAINING_TASK_TYPES.some(t => t.key === value.task_type))
    && (value.game_phase == null || TRAINING_TASK_PHASES.some(p => p.value && p.value === value.game_phase))
    && (value.game_moment == null || Boolean(TRAINING_TASK_MOMENTS[value.game_phase]?.some(m => m.value === value.game_moment)));
}
export function changeClassification(value, key, next) {
  const result = { ...emptyClassification(), ...value, [key]: next || null };
  if (key === 'game_phase' && !TRAINING_TASK_MOMENTS[next]?.some(m => m.value === result.game_moment)) result.game_moment = null;
  return result;
}
