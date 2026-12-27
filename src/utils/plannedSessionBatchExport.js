import {
  loadPlannedSession,
  loadPlannedSessionPlayers,
  loadPlannedSessionGuests,
  loadPlannedDistribution,
  loadPlannedBoardSeedV11,
  loadPlannedExerciseDimensionsV12,
  loadPlannedSessionLibraryImages,
  syncPlannedSessionRoster,
} from '../data/plannedSessionsStore.js';
import { hydratePlannedEditor } from './plannedSessions.js';
import { attachSessionObjectives } from '../data/trainingObjectiveAssignments.js';
import { BOARD_V11_ENABLED, normalizeExerciseDimensions } from './plannedSessionFieldScale.js';
import { emptyDistribution, mergeSpecificPositionSnapshots, normalizeDistribution, reconcileSpaceZones, reconcilePlayerLayoutWithRoster, specificPositionMap, rosterSnapshotPositions } from './plannedSessionDistributions.js';
import { readPlannedSessionValue } from './plannedSessionValue.js';
import { assertHistoricalImagesReady, loadSessionActivityImages } from './plannedSessionActivityImages.js';

export const plannedSessionExportFileName = (fromDate, toDate) =>
  `Sesiones_${fromDate}_a_${toDate}.pdf`;

export const loadPlannedSessionPrintData = async (client, row, clubTeamSeasonId, v12Supported,
  guestsSupported = false, rosterSyncReady = false, maySync = false, { recordedSpaceOnly = false, snapshotImagesOnly = false } = {}) => {
  let data = await loadPlannedSession(client, row.id, clubTeamSeasonId);
  const localNow = new Date();
  const today = `${localNow.getFullYear()}-${String(localNow.getMonth() + 1).padStart(2, '0')}-${String(localNow.getDate()).padStart(2, '0')}`;
  if (rosterSyncReady && maySync && data.session.session_date >= today &&
      !data.session.cancelled_at && !data.session.retired_at) {
    const revision = await syncPlannedSessionRoster(client, row.id, data.session.revision);
    if (revision !== data.session.revision) data = await loadPlannedSession(client, row.id, clubTeamSeasonId);
  }
  const [players, distributionRow, seed, dimensionRows, guests, activityImages] = await Promise.all([
    // Historical documents must read the frozen position columns even when
    // roster synchronization is deliberately disabled for a read-only export.
    loadPlannedSessionPlayers(client, row.id, rosterSyncReady, true),
    loadPlannedDistribution(client, row.id),
    BOARD_V11_ENABLED ? loadPlannedBoardSeedV11(client, row.id) : Promise.resolve(null),
    v12Supported ? loadPlannedExerciseDimensionsV12(client, row.id) : Promise.resolve([]),
    guestsSupported ? loadPlannedSessionGuests(client, row.id) : Promise.resolve([]),
    loadSessionActivityImages(client, row.id),
  ]);
  if (data.session?.club_team_season_id !== clubTeamSeasonId ||
      data.session?.session_date !== row.session_date ||
      data.slots.some((slot) => slot.session_id !== row.id) ||
      data.items.some((item) => item.session_id !== row.id))
    throw new Error('Los datos de la sesión no coinciden con el equipo, temporada o fecha consultados.');
  const objectiveData = await attachSessionObjectives(client, data);
  const editor = hydratePlannedEditor(objectiveData.session, objectiveData.slots, objectiveData.items);
  assertHistoricalImagesReady(editor.slots, activityImages);
  const libraryTaskImages = await loadPlannedSessionLibraryImages(client, editor.slots.flatMap(slot => slot.items),
    { snapshotOnly: snapshotImagesOnly });
  // Match the editor's non-persistent reconciliation for legacy rows (or
  // sessions without a distribution row) that do not yet contain a complete
  // zone array. This only affects presentation.
  const savedDistribution = distributionRow ? normalizeDistribution(distributionRow) : emptyDistribution();
  const distribution = {
    ...savedDistribution,
    space_zones: recordedSpaceOnly ? savedDistribution.space_zones : reconcileSpaceZones(savedDistribution.space_zones, editor.slots),
  };
  const positions = mergeSpecificPositionSnapshots(distribution.specific_positions_snapshot,
    rosterSnapshotPositions(players.roster));
  return {
    id: row.id,
    editor,
    roster: players.roster,
    guests,
    availability: Object.fromEntries(players.availability.map((player) => [player.player_id,
      { status: player.status, observation: player.observation || '' }])),
    distribution: rosterSyncReady && maySync && data.session.session_date >= today && !data.session.cancelled_at && !data.session.retired_at ? reconcilePlayerLayoutWithRoster(distribution, players.roster, specificPositionMap(positions)) : distribution,
    positionById: specificPositionMap(positions),
    fieldDimensions: seed ? { length_m: seed.field_length_m ?? '', width_m: seed.field_width_m ?? '' } : null,
    exerciseDimensions: normalizeExerciseDimensions(dimensionRows),
    sessionValue: readPlannedSessionValue(data.session).value,
    mcNumber: data.session.mc_number == null ? '' : String(data.session.mc_number),
    activityImages,
    libraryTaskImages,
  };
};
