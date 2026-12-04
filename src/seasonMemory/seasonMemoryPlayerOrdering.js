import { getPlayerPositionPresentation, SPECIFIC_POSITION_CATALOG } from '../constants/playerPositions.js';

const lineOrder = { goalkeeper: 0, defender: 1, midfielder: 2, forward: 3, '': 4 };
const specificOrder = new Map(Object.values(SPECIFIC_POSITION_CATALOG).flatMap((positions) => positions.map((position, index) => [position.value, index])));
const normalize = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');
const numericDorsal = (value) => {
  if (value === null || value === undefined) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
};

export function compareSeasonMemoryPlayers(left, right) {
  const a = getPlayerPositionPresentation(left); const b = getPlayerPositionPresentation(right);
  const line = (lineOrder[a.naturalKey] ?? 4) - (lineOrder[b.naturalKey] ?? 4);
  if (line) return line;
  const specific = (specificOrder.get(a.specificKey) ?? 999) - (specificOrder.get(b.specificKey) ?? 999);
  if (specific) return specific;
  const aNumber = numericDorsal(left?.number); const bNumber = numericDorsal(right?.number);
  const aHasNumber = aNumber !== null; const bHasNumber = bNumber !== null;
  if (aHasNumber !== bHasNumber) return aHasNumber ? -1 : 1;
  if (aHasNumber && aNumber !== bNumber) return aNumber - bNumber;
  return normalize(left?.shirtName || left?.name).localeCompare(normalize(right?.shirtName || right?.name), 'es');
}

export function orderSeasonMemoryPlayers(players = []) {
  return [...players].sort(compareSeasonMemoryPlayers);
}

export const seasonMemoryPlayerLine = (player) => getPlayerPositionPresentation(player).naturalKey || '';
