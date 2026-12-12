import { buildTrainingTaskPayload, normalizeTrainingTask } from './trainingTasks.js';
import { summarizeTrainingTaskRatings } from './trainingTaskFeedback.js';
import { duplicateUrlMedia, sortTrainingTaskMedia } from './trainingTaskMedia.js';
import { chunkTrainingTaskIds, loadTrainingTaskLibraryScope } from './trainingTaskLibraryScope.js';
import { EMPTY_OBJECTIVES } from '../data/trainingObjectiveAssignments.js';

export const checkTrainingTaskPlayerDistribution = async (client) => {
  const { error } = await client.from('training_tasks').select('player_distribution').limit(0);
  return !error;
};

export const loadTrainingTasks = async (client, clubTeamSeasonId) => {
  const scope = await loadTrainingTaskLibraryScope(client, clubTeamSeasonId);
  if (!scope.length) return [];
  const tasks = [];
  const feedback = [];
  for (const ids of chunkTrainingTaskIds(scope.map((entry) => entry.taskId))) {
    const [tasksResult, feedbackResult] = await Promise.all([
      client.from('training_tasks').select('*, training_task_media(*)').in('id', ids),
      client.from('training_task_feedback').select('task_id,rating,post_text,used_on').in('task_id', ids),
    ]);
    if (tasksResult.error) throw tasksResult.error;
    if (feedbackResult.error) throw feedbackResult.error;
    tasks.push(...(tasksResult.data || []));
    feedback.push(...(feedbackResult.data || []));
  }

  const feedbackByTask = new Map();
  feedback.forEach((row) => {
    const rows = feedbackByTask.get(row.task_id) || [];
    rows.push(row);
    feedbackByTask.set(row.task_id, rows);
  });

  const scopeByTask = new Map(scope.map((entry) => [entry.taskId, entry]));
  const taskById = new Map(tasks.map((row) => [row.id, row]));
  return scope.map((scopeEntry) => taskById.get(scopeEntry.taskId)).filter(Boolean).map((row) => ({
    ...normalizeTrainingTask({
      ...row,
      ...summarizeTrainingTaskRatings(feedbackByTask.get(row.id) || []),
      feedbackSearchText: (feedbackByTask.get(row.id) || [])
        .map((entry) => entry.post_text)
        .filter(Boolean)
        .join('\n'),
      is_personal: scopeByTask.get(row.id)?.isPersonal === true,
      is_shared_with_team: scopeByTask.get(row.id)?.isSharedWithTeam === true,
      is_shared: scopeByTask.get(row.id)?.isSharedWithTeam === true,
    }),
    media: sortTrainingTaskMedia(row.training_task_media || []),
  }));
};

const createSharedTrainingTask = async (client, payload, context, taskId = crypto.randomUUID()) => {
  if (!context.clubTeamSeasonId) throw new Error('Selecciona un equipo y temporada autorizados.');
  const rpcPayload = { ...payload };
  delete rpcPayload.club_id;
  delete rpcPayload.author_user_id;
  const { data, error } = await client.rpc('create_shared_training_task_v1', {
    p_cts_id: context.clubTeamSeasonId,
    p_task_id: taskId,
    p_task_payload: rpcPayload,
  });
  if (error) throw error;
  if (data?.id !== taskId) throw new Error('Supabase no confirmó la creación compartida.');
  return normalizeTrainingTask(data);
};

async function saveTaskWithObjectives(client, payload, context, taskId, updatedAt, selection, duplicateFrom = null) {
  const { club_id, author_user_id, ...taskPayload } = payload;
  const { data, error } = await client.rpc('save_training_task_objectives_v1', {
    p_cts_id: context.clubTeamSeasonId,
    p_task_id: taskId,
    p_expected_updated_at: updatedAt,
    p_task_payload: taskPayload,
    p_objective_ids: selection.objectiveIds,
    p_primary: selection.primaryObjectiveId,
    p_duplicate_from: duplicateFrom,
  });
  if (error) throw error;
  if (data?.id !== taskId || !Array.isArray(data.objective_entries)) {
    throw new Error('No se pudo confirmar el guardado de la tarea y sus objetivos.');
  }
  return normalizeTrainingTask(data);
}

export const saveTrainingTask = async (client, draft, context, existing = null) => {
  const payload = buildTrainingTaskPayload(draft, { ...context, existing });
  if (draft.objectiveSelection) {
    if (existing && !existing.updated_at) throw new Error('Recarga la tarea antes de guardar sus objetivos.');
    return saveTaskWithObjectives(client, payload, context, existing?.id || context.draftTaskId || crypto.randomUUID(),
      existing?.updated_at ?? null, draft.objectiveSelection);
  }
  if (existing) {
    delete payload.club_id;
    delete payload.author_user_id;
  }
  let data;
  let error;
  if (existing) {
    if (!existing.updated_at) throw new Error('Recarga la tarea para verificar su versión antes de guardar.');
    ({ data, error } = await client.from('training_tasks').update(payload)
      .eq('id', existing.id).eq('updated_at', existing.updated_at).select('*').maybeSingle());
    if (!error && !data) throw Object.assign(
      new Error('La tarea cambió o ya no está disponible. Conserva tus cambios y reabre la versión actual.'),
      { code: 'PT409' },
    );
  } else {
    return createSharedTrainingTask(client, payload, context, context.draftTaskId);
  }
  if (error) throw error;
  return normalizeTrainingTask(data);
};

export const duplicateTrainingTask = async (client, task, context) => {
  const payload = buildTrainingTaskPayload({ ...task, taskType: task.taskType, technicalContent: task.technicalContent, tacticalContent: task.tacticalContent }, { ...context, existing: task });
  delete payload.id;
  payload.name = `${task.name || 'Tarea'} copia`;
  payload.preview_path = null;
  payload.attachment_path = null;
  payload.attachment_name = null;
  payload.attachment_mime = null;
  payload.attachment_size = null;
  const copy = context.copyObjectives
    ? await saveTaskWithObjectives(client, payload, context, crypto.randomUUID(), null, EMPTY_OBJECTIVES, task.id)
    : await createSharedTrainingTask(client, payload, context);
  try {
    const media = await duplicateUrlMedia(client, task.id, copy, context.authorUserId);
    return { ...copy, media };
  } catch (mediaError) {
    const { error: cleanupError } = await client.from('training_tasks').delete().eq('id', copy.id);
    if (cleanupError) throw new Error(`No se pudo copiar Multimedia y quedó una copia incompleta (${copy.id}): ${mediaError.message || 'error desconocido'}.`);
    throw new Error(`No se pudo duplicar la tarea con su Multimedia: ${mediaError.message || 'error desconocido'}.`);
  }
};

export const deleteTrainingTask = async (client, id, expectedUpdatedAt) => {
  let request = client.from('training_tasks').delete().eq('id', id);
  if (expectedUpdatedAt) request = request.eq('updated_at', expectedUpdatedAt);
  const { data, error } = await request.select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('No se eliminó la tarea: comprueba tus permisos.');
};

export const shareTrainingTask = async (client, taskId, clubTeamSeasonId, shared) => {
  const { data, error } = await client.rpc('set_training_task_team_link_v1', {
    p_task_id: taskId,
    p_cts_id: clubTeamSeasonId,
    p_shared: shared === true,
  });
  if (error) throw error;
  if (data !== true) throw new Error('No se confirmó la actualización de la biblioteca.');
};
