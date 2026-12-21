import { SESSION_RETIREMENT_BACKEND_VERIFIED } from './plannedSessionsStore.js';
import { loadActivityClassificationCorrections } from './activityClassificationCorrections.js';

// Read-only, paginated queries. Parent IDs always originate from the selected CTS.
async function readAll(query, key = 'id') {
  const rows = [];
  const size = 500;
  for (let start = 0; ; start += size) {
    const { data, error } = await query().order(key).range(start, start + size - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if ((data || []).length < size) return rows;
  }
}
export async function loadGroupTrainingChildren(client, table, fields, parentKey, ids, orderKey = 'id') {
  const rows = [];
  for (let offset = 0; offset < ids.length; offset += 100) {
    const batch = ids.slice(offset, offset + 100);
    rows.push(...await readAll(() => client.from(table).select(fields).in(parentKey, batch), orderKey));
  }
  return rows;
}
export async function loadGroupTraining(client, ctsId) {
  if (!ctsId) throw new Error('Selecciona un equipo y temporada autorizados.');
  const lifecycleFields = SESSION_RETIREMENT_BACKEND_VERIFIED ? ',cancelled_at,retired_at' : '';
  const sessions = await readAll(() => client.from('planned_training_sessions')
    .select(`id,club_team_season_id,session_date,session_number,mc_number,planning_state${lifecycleFields}`)
    .eq('club_team_season_id', ctsId));
  const realizations = await loadGroupTrainingChildren(client, 'planned_session_realizations', 'session_id', 'session_id', sessions.map(s => s.id), 'session_id');
  const realizedIds = new Set(realizations.map(r => r.session_id));
  const realized = sessions.filter(s => realizedIds.has(s.id) && s.planning_state === 'confirmed' && !s.cancelled_at && !s.retired_at);
  const ids = realized.map(s => s.id);
  const [slots, items] = await Promise.all([
    loadGroupTrainingChildren(client, 'planned_session_slots', 'id,session_id,duration_minutes,phase', 'session_id', ids),
    loadGroupTrainingChildren(client, 'planned_session_items', 'id,session_id,slot_id,kind,activity_minutes,task_snapshot,free_title,statistical_classification', 'session_id', ids),
  ]);
  const corrected = await loadActivityClassificationCorrections(client, items, loadGroupTrainingChildren);
  const { data: canClassify, error } = await client.rpc(corrected.supported
    ? 'training_objectives_phase2_scope_v1' : 'can_classify_free_activities_v2', { p_cts_id: ctsId });
  return { sessions: realized, realizations, slots, items: corrected.items,
    microcycleSchedule: sessions.filter(s => s.planning_state === 'confirmed' && !s.cancelled_at && !s.retired_at && s.mc_number != null)
      .map(s => ({ date: s.session_date, mc: s.mc_number })), classificationCorrectionsSupported: corrected.supported,
    canClassify: !error && (corrected.supported ? canClassify?.canWrite === true : canClassify === true),
    classificationPermissionError: error ? 'No se pudo verificar el permiso de clasificación. Pulsa Actualizar para reintentar.' : '' };
}

export async function saveFreeActivityClassification(client, ctsId, item, value) {
  const { error } = await client.rpc('classify_free_activity_v2', {
    p_cts_id: ctsId, p_item_id: item.id,
    p_expected: item.statistical_classification || null, p_value: value,
  });
  if (error) throw error;
}
