import { objectiveNameKey } from './trainingObjectivesStore.js';

export const EMPTY_OBJECTIVES = Object.freeze({ objectiveIds: Object.freeze([]), primaryObjectiveId: null });
export const activityObjectiveState = row => row?.effective_selection?.length ? 'classified'
  : Array.isArray(row?.correction) && row.correction.length === 0 ? 'omitted' : 'pending';

export async function omitActivityObjectives(client, ctsId, candidates, onSaved) {
  const saved = [], failed = [];
  for (const { id, revision, name } of candidates) {
    try {
      const result = await saveActivityObjectives(client, ctsId, id, revision, EMPTY_OBJECTIVES);
      onSaved(result);
      saved.push({ id, name });
    } catch (error) {
      failed.push({ id, name, error });
    }
  }
  return { saved, failed };
}

export function objectiveSelection(entries = []) {
  return {
    objectiveIds: entries.map(entry => entry.id),
    primaryObjectiveId: entries.find(entry => entry.primary)?.id ?? null,
  };
}

export function plannedObjectiveChanges(editor, baseline) {
  const previous = new Map((baseline?.slots || []).flatMap(slot => slot.items).map(item => [item.id, item]));
  return editor.slots.flatMap(slot => slot.items).flatMap(item => {
    const selection = item.objectiveSelection;
    const saved = previous.get(item.id);
    if (!selection || JSON.stringify(selection) === JSON.stringify(
      saved?.objectiveSelection ?? objectiveSelection(saved?.objectiveEntries ?? item.objectiveEntries))) return [];
    return [{ item_id: item.id, objective_ids: selection.objectiveIds, primary_id: selection.primaryObjectiveId }];
  });
}

export async function readObjectiveScope(client, ctsId) {
  const { data, error } = await client.rpc('training_objectives_phase2_scope_v1', { p_cts_id: ctsId });
  if (['PGRST202', '42883'].includes(error?.code)) return null;
  if (error) throw error;
  return data;
}

export async function loadObjectiveAssignments(client, table, column, ids, teamId) {
  const rows = new Map();
  for (let offset = 0; offset < ids.length; offset += 100) {
    let query = client.from(table)
      .select(table === 'training_task_objective_selections'
        ? 'task_id,selection' : 'item_id,effective_selection,correction,revision')
      .in(column, ids.slice(offset, offset + 100));
    if (teamId) query = query.eq('team_id', teamId);
    const { data, error } = await query;
    if (error) throw error;
    for (const row of data || []) rows.set(row[column], row);
  }
  return rows;
}

export const loadTaskObjectives = (client, ids, teamId) =>
  loadObjectiveAssignments(client, 'training_task_objective_selections', 'task_id', ids, teamId);

export const loadSessionObjectives = (client, ids) =>
  loadObjectiveAssignments(client, 'planned_session_item_objectives', 'item_id', ids);

export async function attachSessionObjectives(client, data) {
  try {
    const assignments = await loadSessionObjectives(client, data.items.map(item => item.id));
    return { ...data, items: data.items.map(item => ({
      ...item, objectiveEntries: assignments.get(item.id)?.effective_selection || [],
    })) };
  } catch (error) {
    if (['PGRST205', '42P01'].includes(error?.code)) return data;
    throw error;
  }
}

export function verifyPlannedObjectiveChanges(changes, editor) {
  const items = new Map(editor.slots.flatMap(slot => slot.items).map(item => [item.id, item]));
  for (const change of changes) {
    const item = items.get(change.item_id);
    const selection = objectiveSelection(item?.objectiveEntries);
    if (!item || JSON.stringify(selection.objectiveIds) !== JSON.stringify(change.objective_ids) ||
        selection.primaryObjectiveId !== change.primary_id) {
      throw new Error('Los objetivos recargados no coinciden con la selección guardada.');
    }
  }
}

export function filterRealizedActivities(activities, assignments, filters) {
  const name = objectiveNameKey(filters.name || '');
  return activities.filter(item => {
    const row = assignments.get(item.id);
    const entries = row?.effective_selection || [];
    return (filters.selection !== 'with' || entries.length > 0) &&
      (!filters.status || filters.status === activityObjectiveState(row)) &&
      (filters.selection !== 'without' || entries.length === 0) &&
      (filters.selection !== 'invalid' || !item.hasValidType) &&
      (!filters.mc || filters.mc === (item.mc == null ? 'none' : String(item.mc))) &&
      (!filters.from || item.date >= filters.from) &&
      (!filters.to || item.date <= filters.to) &&
      (!filters.type || item.typeKey === filters.type) &&
      (!filters.objective || entries.some(entry => entry.id === filters.objective)) &&
      (!name || objectiveNameKey(item.displayName).includes(name));
  }).sort((a, b) => b.date.localeCompare(a.date) || a.displayName.localeCompare(b.displayName, 'es'));
}

export async function saveActivityObjectives(client, ctsId, itemId, revision, selection) {
  const { data, error } = await client.rpc('correct_planned_activity_objectives_v1', {
    p_cts_id: ctsId,
    p_item_id: itemId,
    p_expected_revision: revision,
    p_objective_ids: selection.objectiveIds,
    p_primary: selection.primaryObjectiveId,
  });
  if (error) throw error;
  if (data?.item_id !== itemId || data.revision !== revision + 1) {
    throw new Error('No se pudo confirmar la corrección. Actualiza la lista antes de reintentar.');
  }
  return data;
}
