import { getPlayerPositionalGroupKey } from '../constants/playerPositions.js';

export function groupRosterPlayers(players, groups) {
  if (groups?.every((group) => group?.key)) {
    const grouped = groups.map((group) => ({ ...group, players: [] }));
    const byKey = new Map(grouped.map((group) => [group.key, group]));
    players.forEach((player) => byKey.get(getPlayerPositionalGroupKey(player))?.players.push(player));
    const assigned = new Set(grouped.flatMap((group) => group.players.map((player) => player.id)));
    const unknown = players.filter((player) => !assigned.has(player.id));
    return unknown.length ? [...grouped, { key: 'unknown', title: 'Sin posición definida', label: 'Sin posición', players: unknown }] : grouped;
  }
  const grouped = groups.map((group) => ({ ...group,
    players: players.filter((player) => group.positions.includes(player.position)),
  }));
  const assigned = new Set(grouped.flatMap((group) => group.players.map((player) => player.id)));
  return [...grouped, { title: 'Sin posición definida',
    players: players.filter((player) => !assigned.has(player.id)),
  }];
}
