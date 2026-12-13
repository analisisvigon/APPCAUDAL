import { getPlannedLibraryValue } from './plannedSessions.js';
import { readTrainingTaskEditorPayload } from './trainingTaskEditorPayload.js';

export function plannedSessionArtwork(item, activityImages = [], libraryImages = {}) {
  const library = item.kind === 'library_task';
  const payload = (library && getPlannedLibraryValue(item, 'editor_payload')) || {};
  const parsed = readTrainingTaskEditorPayload(payload);
  const hasBoard = parsed.kind === 'v1' && parsed.scene.board.elements.length > 0;
  const reference = libraryImages[item.snapshot ? item.id : item.sourceTaskId];
  const referenced = library && !item.snapshot?.historic_images
    ? (Array.isArray(reference) ? reference : reference ? [reference] : []).slice(0, 4) : [];
  const candidates = referenced.length ? referenced : activityImages;
  return {
    payload, boardKind: parsed.kind, hasBoard, elementCount: parsed.scene?.board.elements.length ?? null,
    images: candidates.filter(image => image.signedUrl),
    unavailableImages: candidates.filter(image => !image.signedUrl).length,
  };
}
