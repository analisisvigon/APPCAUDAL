export const objectiveNameKey = (name = '') => name.normalize('NFD').toLowerCase()
  .replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ');

export function updateObjectiveSelection(selection, id, action) {
  const { objectiveIds, primaryObjectiveId } = selection;
  if (action === 'remove') return { objectiveIds: objectiveIds.filter((value) => value !== id),
    primaryObjectiveId: primaryObjectiveId === id ? null : primaryObjectiveId };
  if (action === 'primary') return objectiveIds.includes(id)
    ? { objectiveIds, primaryObjectiveId: primaryObjectiveId === id ? null : id } : selection;
  return objectiveIds.includes(id) ? selection : { ...selection, objectiveIds: [...objectiveIds, id] };
}

async function loadTeamRows(client, table, teamId) {
  const rows = [];
  for (let offset = 0; ; offset += 200) {
    const { data, error } = await client.from(table).select('id,team_id,name,description,sort_order,archived_at,created_by,created_at,updated_at,revision,seed_key' +
      (table === 'training_objectives' ? ',family_id' : '')).eq('team_id', teamId)
      .order('sort_order').order('name').order('id').range(offset, offset + 199);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 200) return rows;
  }
}

export async function loadTrainingObjectives(client, teamId) {
  if (!teamId) throw new Error('Selecciona un equipo autorizado.');
  const { data: allowed, error } = await client.rpc('can_read_training_objectives_v1', { p_team_id: teamId });
  if (error) throw error;
  if (allowed !== true) throw new Error('No tienes acceso al catálogo de este equipo.');
  const [families, objectives] = await Promise.all([
    loadTeamRows(client, 'training_objective_families', teamId), loadTeamRows(client, 'training_objectives', teamId),
  ]);
  return { families, objectives };
}

export async function saveTrainingObjective(client, ctsId, kind, draft) {
  const { data, error } = await client.rpc('save_training_objective_v1', {
    p_cts_id: ctsId, p_kind: kind, p_id: draft.id || null, p_expected_revision: draft.revision ?? null,
    p_name: draft.name, p_description: draft.description || null, p_sort_order: draft.sort_order ?? 1000,
    p_family_id: kind === 'objective' ? draft.family_id || null : null, p_archived: Boolean(draft.archived_at),
  });
  if (error) throw error;
  if (!data?.id || (draft.id && data.id !== draft.id)) throw new Error('No se pudo confirmar el guardado. Actualiza el catálogo.');
  return data;
}

export async function seedTrainingObjectives(client, ctsId) {
  const { data, error } = await client.rpc('seed_training_objectives_v1', { p_cts_id: ctsId });
  if (error) throw error;
  if (data !== true) throw new Error('No se pudo confirmar la carga inicial.');
}

export function trainingObjectiveError(error) {
  if (error?.code === '23505') return 'Ya existe un nombre equivalente en este equipo.';
  if (['PGRST202', 'PGRST205', '42P01', '42883'].includes(error?.code)) return 'El catálogo aún no está instalado en Supabase.';
  return error?.message || 'No se pudo completar la operación.';
}
