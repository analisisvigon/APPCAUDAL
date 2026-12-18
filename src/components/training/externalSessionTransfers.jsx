import { renderToStaticMarkup } from 'react-dom/server';
import TrainingTaskBoardPreview from './TrainingTaskBoardPreview';
import { assertPlanned03cReload, buildPlannedSavePayload, createEmptyPlannedEditor, getPlannedEditorIssues, getPlannedLibraryValue, hydratePlannedEditor, plannedFreeVideoLinkChanges } from '../../utils/plannedSessions.js';
import { externalItemObjectives, externalObjectives } from '../../utils/externalSessions.js';
import { getPlannedSessionPrintLinks } from '../../utils/plannedSessionPrintLinks.js';
import { plannedSessionArtwork } from '../../utils/plannedSessionArtwork.js';
import { validClassification } from '../../utils/freeActivityClassification.js';
import { exerciseDimensionsPayload, fieldIsMeasured } from '../../utils/plannedSessionFieldScale.js';
import { emptyDistribution } from '../../utils/plannedSessionDistributions.js';
import { checkPlannedExerciseDimensionsV12, checkPlannedMicrocycleV4, checkPlannedTaskContent, checkPlannedTaskSeries, checkPlannedFreeVideoLinksReady, createPlannedDraft, loadPlannedSession, savePlannedSession, savePlannedSessionMcV4, savePlannedDistribution, savePlannedDistributionV12, savePlannedFieldDimensionsV11, savePlannedFreeVideoLinks, checkPlannedSessionRosterSyncReady, syncPlannedSessionRoster } from '../../data/plannedSessionsStore.js';
import { attachSessionObjectives, readObjectiveScope, verifyPlannedObjectiveChanges } from '../../data/trainingObjectiveAssignments.js';
import { loadTrainingObjectives, objectiveNameKey } from '../../data/trainingObjectivesStore.js';
import { validateSessionActivityImage, uploadSessionActivityImage, SESSION_ACTIVITY_IMAGE_MAX_COUNT } from '../../utils/plannedSessionActivityImages.js';
import { normalizeTrainingTask, trainingTaskToDraft, validateTrainingTaskDraft } from '../../utils/trainingTasks.js';
import { saveTrainingTask } from '../../utils/trainingTaskStore.js';
import { uploadTaskMediaFile, createUrlMedia } from '../../utils/trainingTaskMedia.js';

export const imageData = file => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
  reader.onload = () => resolve({ id: crypto.randomUUID(), originalName: file.name, mimeType: file.type, sizeBytes: file.size, signedUrl: reader.result });
  reader.readAsDataURL(file);
});
export async function imageFile(image) {
  if (!image.signedUrl) throw new Error('No se pudo recuperar una imagen original de la tarea.');
  const response = await fetch(image.signedUrl);
  if (!response.ok) throw new Error('No se pudo recuperar una imagen original de la tarea.');
  const blob = await response.blob();
  return validateSessionActivityImage(new File([blob], image.originalName || 'imagen.png', { type: blob.type }));
}
async function boardFile(item) {
  const { hasBoard, payload } = plannedSessionArtwork(item);
  if (!hasBoard) return null;
  const markup = renderToStaticMarkup(<TrainingTaskBoardPreview payload={payload} />);
  const node = new DOMParser().parseFromString(markup, 'text/html').querySelector('svg');
  if (!node) throw new Error('No se pudo preparar la pizarra para la sesión del equipo.');
  const [,,width,height] = node.getAttribute('viewBox').split(/\s+/).map(Number);
  node.setAttribute('width', String(width)); node.setAttribute('height', String(height));
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(node)], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const image = new Image(); image.src = url; await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = 1200; canvas.height = Math.round(1200 * height / width);
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('No se pudo convertir la pizarra en imagen.');
    return new File([blob], 'pizarra-observada.png', { type: 'image/png' });
  } finally { URL.revokeObjectURL(url); }
}
async function requireWrite(client, context) {
  const { data, error } = await client.rpc('can_write_club_team_season', { target_club_team_season_id: context.id });
  if (error) throw error;
  if (context.status !== 'open' || data !== true) throw new Error('El CTS seleccionado no permite escribir.');
}
async function objectiveSelectionForNames(client, context, names) {
  const scope = await readObjectiveScope(client, context.id);
  if (!scope?.canWrite || !scope?.canReadCatalog) return null;
  const { objectives } = await loadTrainingObjectives(client, scope.teamId);
  const ids = [...new Set(names.map(name => objectives.find(row => !row.archived_at && objectiveNameKey(row.name) === objectiveNameKey(name))?.id).filter(Boolean))];
  return ids.length ? { objectiveIds: ids, primaryObjectiveId: null } : null;
}
const activityName = item => item.kind === 'library_task' ? getPlannedLibraryValue(item, 'name') : item.title;
const activityDescription = item => item.kind === 'library_task' ? getPlannedLibraryValue(item, 'description') || '' : item.description;
const field = (item, key) => getPlannedLibraryValue(item, key) ?? '';
const cleanObjectives = item => externalItemObjectives(item).map(name => name.trim()).filter(Boolean);

export async function saveExternalActivityAsTask(client, userId, context, source, slot, item, objective) {
  await requireWrite(client, context);
  const [seriesEnabled, contentEnabled] = await Promise.all([checkPlannedTaskSeries(client), checkPlannedTaskContent(client)]);
  const dimensions = source.document.exerciseDimensions[slot.id] || {};
  const classification = item.statisticalClassification || {};
  const taskObjectives = cleanObjectives(item);
  const objectiveText = [objective.trim(), ...taskObjectives.filter(name => !objective.includes(name))].filter(Boolean).join('\n');
  const draft = trainingTaskToDraft(normalizeTrainingTask({
    name: activityName(item), description: activityDescription(item), objective: objectiveText, task_type: classification.task_type,
    game_phase: classification.game_phase, game_moment: classification.game_moment, duration_minutes: item.minutes || slot.duration,
    series_count: field(item, 'series_count'), minutes_per_series: field(item, 'minutes_per_series'),
    space_width_m: dimensions.width_m ?? '', space_length_m: dimensions.length_m ?? '', material: field(item, 'material'),
    exercise_rules: field(item, 'exercise_rules'), technical_content: field(item, 'technical_content'), tactical_content: field(item, 'tactical_content'), tactical_content_offensive: field(item, 'tactical_content_offensive'), tactical_content_defensive: field(item, 'tactical_content_defensive'),
    observations: [item.comments, field(item, 'observations')].filter(Boolean).join('\n'), editor_payload: field(item, 'editor_payload') || {},
  }));
  if (!seriesEnabled && (draft.seriesCount || draft.minutesPerSeries)) throw new Error('La biblioteca todavía no admite series.');
  if (!contentEnabled && (draft.exerciseRules || draft.tacticalOffensiveContent || draft.tacticalDefensiveContent)) throw new Error('La biblioteca todavía no admite los contenidos ampliados.');
  const errors = validateTrainingTaskDraft(draft);
  if (Object.keys(errors).length) throw new Error(Object.values(errors)[0]);
  const selection = await objectiveSelectionForNames(client, context, taskObjectives);
  if (selection) draft.objectiveSelection = selection;
  const images = await Promise.all((source.document.activityImages[item.id] || []).map(imageFile));
  const task = await saveTrainingTask(client, draft, { clubId: context.club_id, clubTeamSeasonId: context.id, authorUserId: userId, seriesEnabled, contentEnabled });
  try {
    for (const [index, file] of images.entries()) await uploadTaskMediaFile(client, task, file, { sortOrder: index });
    for (const [index, link] of getPlannedSessionPrintLinks(item).entries()) await createUrlMedia(client, task, { url: link.url, title: link.title, sortOrder: images.length + index });
  } catch (cause) { throw Object.assign(new Error(`La tarea ${task.name} se creó. No se completaron todos los recursos: ${cause.message}. Continúa desde Tareas.`), { createdTask: task.id }); }
  return task;
}

// The current official contract admits freely authored activities and their attached images.
// Copy observed content into that contract without creating new library entries or referring to the original.
export async function copyExternalToTeam(client, userId, context, source, date, mc) {
  await requireWrite(client, context);
  if (!date || date < context.starts_on || date > context.ends_on) throw new Error('Selecciona una fecha de la temporada de destino.');
  if (!/^[1-9]\d{0,3}$/.test(mc)) throw new Error('Selecciona un microciclo válido (1–9999).');
  const doc = source.document;
  const editor = createEmptyPlannedEditor(); editor.session_date = date;
  editor.header = { ...doc.editor.header, morphology_pattern: '', period_label: '', next_opponent_label: '', objectives: externalObjectives(doc.editor).join('\n'),
    notes: [source.title, doc.editor.header.notes, doc.groups && `Organización observada: ${doc.groups}`].filter(Boolean).join('\n') };
  editor.header = Object.fromEntries(Object.entries(editor.header).map(([key, value]) => [key, String(value || '').trim()]));
  const copiedAssets = [];
  const slotMap = new Map();
  const objectiveChanges = [];
  for (const slot of doc.editor.slots) {
    const id = crypto.randomUUID(); slotMap.set(slot.id, id);
    const items = [];
    for (const item of slot.items) {
      const itemId = crypto.randomUUID();
      const names = cleanObjectives(item);
      const links = getPlannedSessionPrintLinks(item).map(link => link.url);
      const description = [activityDescription(item), ...[['Reglas', 'exercise_rules'], ['Contenido técnico', 'technical_content'], ['Contenido táctico', 'tactical_content'], ['Contenido ofensivo', 'tactical_content_offensive'], ['Contenido defensivo', 'tactical_content_defensive']].map(([label,key]) => field(item,key) ? `${label}: ${field(item,key)}` : '')].filter(Boolean).join('\n');
      const comments = [item.comments, field(item,'observations'), field(item,'material') && `Material: ${field(item,'material')}`, field(item,'series_count') && `${field(item,'series_count')} series × ${field(item,'minutes_per_series')} min`, names.length && `Objetivos: ${names.join(' · ')}`].filter(Boolean).join('\n');
      const classification = validClassification(item.statisticalClassification) ? { ...item.statisticalClassification, reviewed: false } : null;
      items.push({ id: itemId, kind: 'free', title: activityName(item), description, comments, minutes: item.minutes, url: links[0] || '', video_urls: links, statisticalClassification: classification });
      const selection = names.length ? await objectiveSelectionForNames(client, context, names) : null;
      if (selection) objectiveChanges.push({ item_id: itemId, objective_ids: selection.objectiveIds, primary_id: selection.primaryObjectiveId });
      const files = await Promise.all((doc.activityImages[item.id] || []).map(imageFile));
      const board = await boardFile(item); if (board) files.unshift(board);
      if (files.length > SESSION_ACTIVITY_IMAGE_MAX_COUNT) throw new Error(`La actividad «${activityName(item)}» supera el límite de imágenes de una sesión del equipo.`);
      copiedAssets.push({ itemId, files });
    }
    editor.slots.push({ id, phase: slot.phase, duration: slot.duration, items });
  }
  const problems = getPlannedEditorIssues(editor, context); if (problems.length) throw new Error(problems[0].message);
  const dimensions = exerciseDimensionsPayload(doc.exerciseDimensions, doc.editor.slots).map(row => ({ ...row, slot_id: slotMap.get(row.slot_id) }));
  const [mcReady, dimsReady, linksReady, rosterSyncReady] = await Promise.all([checkPlannedMicrocycleV4(client), checkPlannedExerciseDimensionsV12(client), checkPlannedFreeVideoLinksReady(client), checkPlannedSessionRosterSyncReady(client)]);
  if (!mcReady || (!dimsReady && dimensions.length)) throw new Error('El CTS no dispone de los contratos de microciclo o dimensiones necesarios.');
  const linkChanges = plannedFreeVideoLinkChanges(editor, null);
  if (!linksReady && linkChanges.some(change => change.urls.length > 1)) throw new Error('El CTS todavía no admite varios enlaces en actividades libres.');
  const distribution = { ...emptyDistribution(), space_zones: doc.distribution.space_zones.map(zone => ({ ...zone, slot_id: slotMap.get(zone.slot_id) })).filter(zone => zone.slot_id) };
  let id;
  try {
    id = await createPlannedDraft(client, context.id, date);
    editor.id = id; editor.revision = 1;
    let revision = await savePlannedSession(client, buildPlannedSavePayload(editor, null), false, [], objectiveChanges.length ? objectiveChanges : null);
    if (linksReady && linkChanges.length) { const result = await savePlannedFreeVideoLinks(client, context.id, id, revision, linkChanges); revision = Number(result?.revision ?? result); }
    if (fieldIsMeasured(doc.fieldDimensions)) revision = await savePlannedFieldDimensionsV11(client, id, revision, doc.fieldDimensions);
    if (distribution.space_zones.length || dimensions.length) revision = dimsReady ? await savePlannedDistributionV12(client, id, revision, distribution, dimensions) : await savePlannedDistribution(client, id, revision, distribution);
    revision = await savePlannedSessionMcV4(client, id, revision, Number(mc));
    const today = new Date(); const localDate = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
    if (rosterSyncReady && date >= localDate) revision = await syncPlannedSessionRoster(client, id, revision);
    for (const { itemId, files } of copiedAssets) for (const [index, file] of files.entries()) await uploadSessionActivityImage(client, { clubId: context.club_id, clubTeamSeasonId: context.id, sessionId: id, itemId, userId }, file, index);
    const raw = await loadPlannedSession(client, id, context.id);
    const saved = objectiveChanges.length ? await attachSessionObjectives(client, raw) : raw;
    const reloaded = hydratePlannedEditor(saved.session, saved.slots, saved.items);
    assertPlanned03cReload(editor, reloaded, revision);
    if (objectiveChanges.length) verifyPlannedObjectiveChanges(objectiveChanges, reloaded);
    const reloadedItems = new Map(reloaded.slots.flatMap(slot => slot.items).map(item => [item.id, item]));
    if (editor.slots.some(slot => slot.items.some(item => {
      const received = reloadedItems.get(item.id);
      return !received || received.title.trim() !== item.title.trim() || received.description.trim() !== item.description.trim() ||
        received.comments.trim() !== item.comments.trim() || received.minutes !== item.minutes || received.url !== item.url;
    }))) throw new Error('Las actividades recargadas no coinciden con la copia.');
    if (saved.session.planning_state !== 'draft' || saved.session.session_number != null || saved.session.mc_number !== Number(mc) || saved.session.revision !== revision) throw new Error('No se pudo verificar el borrador creado.');
    return { id };
  } catch (cause) {
    if (!id) {
      if (cause?.code) throw cause;
      throw Object.assign(new Error(`No se pudo confirmar la creación del borrador. Comprueba Sesiones del equipo antes de repetir: ${cause.message}`), { creationUncertain: true });
    }
    throw Object.assign(new Error(`Se creó un borrador del equipo, pero la copia quedó incompleta: ${cause.message}. Abre el borrador para revisar los datos antes de volver a duplicar.`), { partialDraft: { id, contextId: context.id } });
  }
}
