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
async function children(client, table, fields, parentKey, ids, orderKey = 'id') {
  const rows = [];
  for (let offset = 0; offset < ids.length; offset += 100) {
    const batch = ids.slice(offset, offset + 100);
    rows.push(...await readAll(() => client.from(table).select(fields).in(parentKey, batch), orderKey));
  }
  return rows;
}
export async function loadGroupTraining(client, ctsId) {
  if (!ctsId) throw new Error('Selecciona un equipo y temporada autorizados.');
  const sessions = await readAll(() => client.from('planned_training_sessions')
    .select('id,club_team_season_id,session_date,mc_number').eq('club_team_season_id', ctsId));
  const realizations = await children(client, 'planned_session_realizations', 'session_id', 'session_id', sessions.map(s => s.id), 'session_id');
  const realizedIds = new Set(realizations.map(r => r.session_id));
  const realized = sessions.filter(s => realizedIds.has(s.id));
  const ids = realized.map(s => s.id);
  const [slots, items] = await Promise.all([
    children(client, 'planned_session_slots', 'id,session_id,duration_minutes,phase', 'session_id', ids),
    children(client, 'planned_session_items', 'id,session_id,slot_id,kind,activity_minutes,task_snapshot', 'session_id', ids),
  ]);
  return { sessions: realized, realizations, slots, items };
}
