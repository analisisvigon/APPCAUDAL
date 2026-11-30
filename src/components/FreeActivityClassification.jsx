import React from 'react';
import { TRAINING_TASK_TYPES, TRAINING_TASK_PHASES, TRAINING_TASK_MOMENTS } from '../utils/trainingTasks.js';
import { changeClassification } from '../utils/freeActivityClassification.js';
export default function FreeActivityClassification({ value, onChange, disabled = false }) {
  const data = value || {};
  return <div className="grid gap-3 sm:grid-cols-3">{[
    ['task_type', 'Tipo de tarea', TRAINING_TASK_TYPES.map(t => ({ value: t.key, label: t.label }))],
    ['game_phase', 'Fase del juego', TRAINING_TASK_PHASES.filter(p => p.value)],
    ['game_moment', 'Momento del juego', TRAINING_TASK_MOMENTS[data.game_phase] || []],
  ].map(([key, label, options]) => <label key={key} className="grid gap-1 text-sm">{label}<select disabled={disabled || (key === 'game_moment' && !data.game_phase)} value={data[key] || ''} onChange={event => onChange(changeClassification(data, key, event.target.value))} className="rounded border border-white/20 bg-slate-900 p-2 text-white"><option value="">Sin clasificar</option>{options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>)}</div>;
}
