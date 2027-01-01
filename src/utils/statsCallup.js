import { getPlayerPositionalGroupKey, POSITION_GROUPS } from '../constants/playerPositions.js';

export const STATS_CALLUP_POSITION_GROUPS = [
  ...POSITION_GROUPS.map(({ key, label }) => ({ key, label })),
];
const LEGACY_STATS_CALLUP_POSITION_GROUPS = [
  { key: 'POR', label: 'Porteros' }, { key: 'DEF', label: 'Defensas' },
  { key: 'MC', label: 'Centrocampistas' }, { key: 'ATA', label: 'Atacantes' }, { key: 'OTROS', label: 'Otros' },
];

export const getStatsCallupPositionGroup = (player = {}) => {
  const key = getPlayerPositionalGroupKey(player);
  if (key === 'unknown' && ['defender', 'defensa'].includes(String(player.primaryNaturalPosition || player.primary_natural_position || player.position || '').toLowerCase())) return 'DEF';
  return ({ goalkeeper: 'POR', central: 'DEF', lateral: 'DEF', midfielder: 'MC', winger: 'ATA', forward: 'ATA' }[key] || 'OTROS');
};

export const getStatsCallupCanonicalPositionGroup = (player = {}) => getPlayerPositionalGroupKey(player);

export const groupStatsCallupRowsByCanonicalPosition = (rows = []) => {
  const groupedRows = new Map(STATS_CALLUP_POSITION_GROUPS.map(({ key }) => [key, []]));
  rows.forEach((row) => {
    const group = getStatsCallupCanonicalPositionGroup(row?.player);
    groupedRows.get(group).push(row);
  });
  return STATS_CALLUP_POSITION_GROUPS
    .map((group) => ({ ...group, rows: groupedRows.get(group.key) }))
    .filter((group) => group.rows.length > 0);
};

// Kept as a compatibility export for consumers that used the old API. The
// Partidos UI uses the canonical function above.
export const groupStatsCallupRowsByPosition = (rows = []) => {
  const groupedRows = new Map(LEGACY_STATS_CALLUP_POSITION_GROUPS.map(({ key }) => [key, []]));
  rows.forEach((row) => groupedRows.get(getStatsCallupPositionGroup(row?.player)).push(row));
  return LEGACY_STATS_CALLUP_POSITION_GROUPS.map((group) => ({ ...group, rows: groupedRows.get(group.key) })).filter((group) => group.rows.length);
};

export const calculateStatsCallupCounts = (rows = []) => {
  const starters = rows.filter((row) => row?.status === 'Titular').length;
  const substitutes = rows.filter((row) => row?.status === 'Suplente').length;
  const outside = rows.filter((row) => row?.status === 'Fuera').length;
  return {
    called: starters + substitutes,
    starters,
    substitutes,
    outside,
    total: starters + substitutes + outside,
  };
};

export const getOutsideStatsCallupPlayerNames = (rows = []) => Array.from(new Set(
  rows
    .filter((row) => row?.status === 'Fuera' && row?.player?.name)
    .map((row) => row.player.name)
));

export const toggleStatsCallupGroupState = (state = {}, key = '') => ({
  ...state,
  [key]: !state[key],
});

export const addAllOutsideStatsCallups = (rows = []) => rows.map((row) => (
  row?.status === 'Fuera' ? { ...row, status: 'Suplente' } : row
));
