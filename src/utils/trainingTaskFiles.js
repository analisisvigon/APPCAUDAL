import { deleteTrainingTask, saveTrainingTask } from './trainingTaskStore.js';
import { prepareTrainingTaskEditorPayload } from './trainingTasks.js';

export const TRAINING_TASK_BUCKET = 'training-task-files';
export const TRAINING_TASK_MAX_FILE_SIZE = 10 * 1024 * 1024;
const MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

const cleanFileName = (value) => String(value || 'archivo')
  .replace(/[^a-z0-9._-]+/gi, '-')
  .replace(/^-+|-+$/g, '')
  .toLowerCase() || 'archivo';

export const trainingTaskFilePath = (task, file, fileId) => (
  `${task.club_id}/${task.id}/${task.author_user_id}/attachment-${fileId}-${cleanFileName(file.name)}`
);

export const removeTrainingTaskFiles = async (client, paths) => {
  const uniquePaths = [...new Set(paths.filter(Boolean))];
  if (!uniquePaths.length) return;
  const { error } = await client.storage.from(TRAINING_TASK_BUCKET).remove(uniquePaths);
  if (error) throw error;
};

export const uploadTrainingTaskFile = async (client, task, file, fileId = crypto.randomUUID()) => {
  if (!MIME_TYPES.has(file.type)) throw new Error('Formato no permitido. Usa JPG, PNG, WEBP o PDF.');
  if (file.size > TRAINING_TASK_MAX_FILE_SIZE || file.size <= 0) throw new Error('El archivo debe pesar entre 1 byte y 10 MB.');
  const path = trainingTaskFilePath(task, file, fileId);
  const { error } = await client.storage.from(TRAINING_TASK_BUCKET).upload(path, file, {
    upsert: false,
    contentType: file.type,
  });
  if (error) throw error;
  return { path, name: file.name, mime: file.type, size: file.size, isImage: file.type.startsWith('image/') };
};

const withCleanupDetail = (error, cleanupError, path) => {
  if (!cleanupError) return error;
  return new Error(`${error.message || 'No se pudo guardar.'} Limpieza pendiente del archivo ${path}: ${cleanupError.message || 'error desconocido'}.`);
};

export const saveTrainingTaskWithFile = async (client, draft, context, existing = null) => {
  const safeDraft = {
    ...draft,
    editorPayload: prepareTrainingTaskEditorPayload(draft, existing),
  };
  if (!safeDraft.file) return { task: await saveTrainingTask(client, safeDraft, context, existing), cleanupPending: [] };

  // El objeto necesita una tarea existente para que Storage autorice el upload.
  const task = existing || await saveTrainingTask(client, { ...safeDraft, previewPath: '', attachmentPath: '', attachmentName: '', attachmentMime: '', attachmentSize: null }, context);
  let uploaded;
  let savingReference = false;
  try {
    uploaded = await uploadTrainingTaskFile(client, task, safeDraft.file);
    savingReference = true;
    const taskWithFile = await saveTrainingTask(client, {
      ...safeDraft,
      // Un PDF no puede conservar un preview_path cuyo objeto legacy se elimina debajo.
      previewPath: uploaded.isImage ? uploaded.path : '',
      attachmentPath: uploaded.path,
      attachmentName: uploaded.name,
      attachmentMime: uploaded.mime,
      attachmentSize: uploaded.size,
    }, context, task);

    const previousPaths = existing
      ? [...new Set([existing.previewPath, existing.attachmentPath].filter((path) => path && path !== uploaded.path))]
      : [];
    try {
      await removeTrainingTaskFiles(client, previousPaths);
      return { task: taskWithFile, cleanupPending: [] };
    } catch (cleanupError) {
      return { task: taskWithFile, cleanupPending: previousPaths, cleanupError };
    }
  } catch (error) {
    const rejected = ['PT409', '42501', '23503', '23505', '23514', '22001', '22023'].includes(error?.code);
    if (savingReference && !rejected) {
      // La respuesta puede haberse perdido después del commit. El objeto
      // nuevo puede estar en uso y la fila provisional puede ser la final.
      throw Object.assign(new Error(
        `No se pudo confirmar el adjunto de la tarea ${task.id}. Conserva los cambios visibles, actualiza la Biblioteca y comprueba la ficha antes de reintentar.`,
        { cause: error },
      ), { code: 'TASK_FILE_SAVE_UNCERTAIN' });
    }
    let cleanupError = null;
    if (uploaded?.path) {
      try { await removeTrainingTaskFiles(client, [uploaded.path]); } catch (failure) { cleanupError = failure; }
    }
    if (!existing) {
      try {
        if (!task.updated_at) throw new Error('No se pudo acreditar la versión de la tarea provisional.');
        await deleteTrainingTask(client, task.id, task.updated_at);
      } catch (failure) { cleanupError ||= failure; }
    }
    throw withCleanupDetail(error, cleanupError, uploaded?.path || 'tarea sin adjunto');
  }
};

export const deleteTrainingTaskWithFiles = async (client, task) => {
  const { data: ready, error: readyError } = await client.rpc('training_task_delete_ready_v1');
  if (readyError || ready !== true) {
    throw new Error('Eliminar tarea no está disponible hasta instalar y verificar su protección en Supabase.');
  }
  // La fila se borra primero: un rechazo de RLS, del guard o de una FK no debe
  // dejar una tarea existente con sus archivos privados ya eliminados.
  const { data: mediaRows, error: mediaError } = await client
    .from('training_task_media')
    .select('storage_path')
    .eq('task_id', task.id)
    .eq('source', 'upload');
  if (mediaError) throw mediaError;
  const paths = [
    task.previewPath,
    task.attachmentPath,
    ...(mediaRows || []).map((row) => row.storage_path),
  ].filter(Boolean);
  await deleteTrainingTask(client, task.id, task.updated_at);
  try {
    await removeTrainingTaskFiles(client, paths);
    return { cleanupPending: [] };
  } catch (cleanupError) {
    // Storage y Postgres no comparten transacción. Tras borrar la fila, la
    // política de Storage puede impedir limpiar objetos huérfanos.
    return { cleanupPending: [...new Set(paths)], cleanupError };
  }
};
