import { checkPlannedExerciseDimensionsV12 } from '../data/plannedSessionsStore.js';
import { loadPlannedSessionPrintData } from '../utils/plannedSessionBatchExport.js';

export async function loadSeasonMemoryTrainingPrintData(client, sessions, ctsId, onProgress) {
  if (!sessions.length) return [];
  const dimensionsSupported = await checkPlannedExerciseDimensionsV12(client);
  const cards = [];
  for (const row of sessions) {
    onProgress?.(cards.length, sessions.length);
    let card;
    try {
      card = await loadPlannedSessionPrintData(client, row, ctsId, dimensionsSupported, false, false, false,
        { recordedSpaceOnly: true, snapshotImagesOnly: true });
    } catch (error) {
      throw new Error(`No se pudo preparar la ficha de la sesión ${row.session_number || row.id}: ${error.message}`, { cause: error });
    }
    cards.push({
      ...card,
      exerciseDimensions: dimensionsSupported ? card.exerciseDimensions : null,
      memoryMeta: { session_date: row.session_date, session_number: row.session_number, minutes: row.minutes },
    });
  }
  return cards;
}
