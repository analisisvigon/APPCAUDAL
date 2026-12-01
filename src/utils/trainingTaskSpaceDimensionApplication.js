import {
  getTrainingTaskInteractionPlayers,
  getTrainingTaskSpaceMembership,
  isValidTrainingTaskSpacePresetElement,
  resizeTrainingBoardZone,
  resizeTrainingTaskPresetSpace,
} from './trainingTaskBoardElements.js';

const isFinitePositive = (value) => Number.isFinite(value) && value > 0;
const closeEnough = (first, second) => Math.abs(first - second) <= 1e-6;

const getSpaceCenter = (space) => ({
  x: Number(space.x) + Number(space.width) / 2,
  y: Number(space.y) + Number(space.height) / 2,
});

const getRotatedBounds = (space) => {
  const radians = (space.type === 'preset_space' ? Number(space.rotation) || 0 : 0) * Math.PI / 180;
  const cosine = Math.abs(Math.cos(radians));
  const sine = Math.abs(Math.sin(radians));
  return {
    width: cosine * Number(space.width) + sine * Number(space.height),
    height: sine * Number(space.width) + cosine * Number(space.height),
  };
};

const fitsWithinBounds = (space, bounds) => {
  const center = getSpaceCenter(space);
  const footprint = getRotatedBounds(space);
  return Number.isFinite(center.x) && Number.isFinite(center.y) &&
    center.x - footprint.width / 2 >= -1e-6 &&
    center.y - footprint.height / 2 >= -1e-6 &&
    center.x + footprint.width / 2 <= Number(bounds.width) + 1e-6 &&
    center.y + footprint.height / 2 <= Number(bounds.height) + 1e-6;
};

const getResizedSpaceAtCenter = (space, dimensions, center, bounds) => {
  const target = {
    ...space,
    x: center.x - dimensions.width / 2,
    y: center.y - dimensions.height / 2,
  };
  const resized = space.type === 'preset_space'
    ? resizeTrainingTaskPresetSpace(target, dimensions, bounds)
    : {
      ...target,
      ...resizeTrainingBoardZone(
        target,
        dimensions.width - Number(space.width),
        dimensions.height - Number(space.height),
        bounds,
      ),
    };
  if (!closeEnough(Number(resized.width), dimensions.width) ||
      !closeEnough(Number(resized.height), dimensions.height) ||
      !fitsWithinBounds(resized, bounds)) return null;
  if (space.type === 'preset_space' && !isValidTrainingTaskSpacePresetElement(resized, bounds)) {
    return null;
  }
  return resized;
};

const countPlayersInSpace = (space, players) => {
  const inside = players.filter((player) => getTrainingTaskSpaceMembership(space, {
    x: Number(player.x),
    y: Number(player.y),
  }).inside);
  return {
    participantCount: inside.length,
    fieldPlayerCount: inside.filter((player) => player.role !== 'goalkeeper').length,
  };
};

export const prepareTrainingTaskSpaceDimensionApplication = ({
  space = null,
  targetDimensionsM = null,
  bounds = null,
  coordinateScale = null,
  elements = [],
} = {}) => {
  if (!space || !['zone', 'preset_space'].includes(space.type)) {
    return { valid: false, reason: 'Solo se pueden aplicar dimensiones a rectángulos o espacios prediseñados.' };
  }
  const scaleX = Number(coordinateScale?.x);
  const scaleY = Number(coordinateScale?.y);
  const widthM = Number(targetDimensionsM?.widthM);
  const heightM = Number(targetDimensionsM?.heightM);
  const boundsWidth = Number(bounds?.width);
  const boundsHeight = Number(bounds?.height);
  if (!isFinitePositive(scaleX) || !isFinitePositive(scaleY) ||
      !isFinitePositive(widthM) || !isFinitePositive(heightM) ||
      !isFinitePositive(boundsWidth) || !isFinitePositive(boundsHeight)) {
    return { valid: false, reason: 'La propuesta, la escala métrica o los límites del terreno no son válidos.' };
  }
  const currentWidth = Number(space.width);
  const currentHeight = Number(space.height);
  const currentCenter = getSpaceCenter(space);
  if (!isFinitePositive(currentWidth) || !isFinitePositive(currentHeight) ||
      !Number.isFinite(currentCenter.x) || !Number.isFinite(currentCenter.y)) {
    return { valid: false, reason: 'El espacio seleccionado no tiene dimensiones o posición válidas.' };
  }
  const targetDimensions = { width: widthM / scaleX, height: heightM / scaleY };
  if (targetDimensions.width < 4 || targetDimensions.height < 4) {
    return { valid: false, reason: 'Las dimensiones propuestas son menores que el mínimo editable.' };
  }
  if (closeEnough(currentWidth, targetDimensions.width) &&
      closeEnough(currentHeight, targetDimensions.height)) {
    return { valid: false, reason: 'El espacio ya tiene esas dimensiones.' };
  }

  const boardCenter = { x: boundsWidth / 2, y: boundsHeight / 2 };
  const centered = getResizedSpaceAtCenter(space, targetDimensions, currentCenter, bounds);
  const repositionedSpace = centered
    ? centered
    : getResizedSpaceAtCenter(space, targetDimensions, boardCenter, bounds);
  if (!repositionedSpace) {
    return { valid: false, reason: 'La propuesta no cabe dentro de los límites métricos del terreno, ni siquiera centrando el espacio.' };
  }

  const finalCenter = getSpaceCenter(repositionedSpace);
  const players = getTrainingTaskInteractionPlayers(elements);
  const currentPlayers = players.filter((player) => getTrainingTaskSpaceMembership(space, {
    x: Number(player.x),
    y: Number(player.y),
  }).inside);
  const playersOutside = currentPlayers.filter((player) => !getTrainingTaskSpaceMembership(repositionedSpace, {
    x: Number(player.x),
    y: Number(player.y),
  }).inside);
  const resultingCounts = countPlayersInSpace(repositionedSpace, players);
  const currentCounts = countPlayersInSpace(space, players);
  const spaceAreaM2 = widthM * heightM;

  return {
    valid: true,
    space: repositionedSpace,
    targetDimensionsM: { widthM, heightM },
    repositioned: !closeEnough(finalCenter.x, currentCenter.x) ||
      !closeEnough(finalCenter.y, currentCenter.y),
    originalCenter: currentCenter,
    finalCenter,
    spaceAreaM2,
    currentParticipantCount: currentCounts.participantCount,
    resultingParticipantCount: resultingCounts.participantCount,
    currentFieldPlayerCount: currentCounts.fieldPlayerCount,
    resultingFieldPlayerCount: resultingCounts.fieldPlayerCount,
    playersOutside: playersOutside.map(({ id, playerRef, role, teamKey }) => ({
      id,
      playerRef: playerRef || null,
      role: role || 'player',
      teamKey: teamKey || '',
    })),
    resultingM2PerParticipant: resultingCounts.participantCount
      ? spaceAreaM2 / resultingCounts.participantCount : null,
    resultingM2PerFieldPlayer: resultingCounts.fieldPlayerCount
      ? spaceAreaM2 / resultingCounts.fieldPlayerCount : null,
  };
};

export const getTrainingTaskSpaceResizeSnapshotKey = ({
  selectedSpaceId = '',
  space = null,
  elements = [],
  profile = null,
  goalKey = '',
  bounds = null,
  coordinateScale = null,
  pitchType = '',
  revision = 0,
} = {}) => {
  const players = getTrainingTaskInteractionPlayers(elements)
    .map(({ id, playerRef, x, y, role, teamKey }) => ({
      id,
      playerRef: playerRef || null,
      x,
      y,
      role: role || 'player',
      teamKey: teamKey || '',
    }))
    .sort((first, second) => String(first.id).localeCompare(String(second.id)));
  return JSON.stringify({
    selectedSpaceId,
    space,
    players,
    profile,
    goalKey,
    bounds,
    coordinateScale,
    pitchType,
    revision,
  });
};
