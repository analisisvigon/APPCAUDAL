import { getPlayerPositionPresentation } from '../constants/playerPositions.js';

const lineOrder = { goalkeeper: 0, defender: 1, midfielder: 2, forward: 3, '': 4 };
const normalize = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');

export function compareSeasonMemoryPlayers(left, right) {
  const a = getPlayerPositionPresentation(left); const b = getPlayerPositionPresentation(right);
  const line = (lineOrder[a.naturalKey] ?? 4) - (lineOrder[b.naturalKey] ?? 4);
  if (line) return line;
  const specific = (a.order ?? 999) - (b.order ?? 999);
  if (specific) return specific;
  const aHasNumber = Number.isFinite(Number(left?.number)) && String(left.number).trim() !== '';
  const bHasNumber = Number.isFinite(Number(right?.number)) && String(right.number).trim() !== '';
  if (aHasNumber !== bHasNumber) return aHasNumber ? -1 : 1;
  if (aHasNumber && Number(left.number) !== Number(right.number)) return Number(left.number) - Number(right.number);
  return normalize(left?.shirtName || left?.name).localeCompare(normalize(right?.shirtName || right?.name), 'es');
}

export function orderSeasonMemoryPlayers(players = []) {
  return [...players].sort(compareSeasonMemoryPlayers);
}

export const seasonMemoryPlayerLine = (player) => getPlayerPositionPresentation(player).naturalKey || '';
