import assert from 'node:assert/strict';
import { availabilityChanges, eligibleRosterCandidates, groupSessionPlayers,
  hasUncertainRosterDate, plannedSessionPlayerDisplayName, resolvePlannedSessionPlayerId,
  sessionPlayerCounts } from './plannedSessionPlayers.js';

assert.equal(resolvePlannedSessionPlayerId({ id: 'legacy-player', globalPlayerId: 'global-player' }),
  'global-player', 'las estadísticas de Sesiones usan la identidad global canónica');
assert.equal(resolvePlannedSessionPlayerId({ id: 'legacy-player', global_player_id: ' global-player ' }),
  'global-player');
assert.equal(resolvePlannedSessionPlayerId({ id: 'legacy-player' }), '',
  'nunca sustituye silenciosamente players_database.id por jugadores.id');
assert.equal(plannedSessionPlayerDisplayName({ shirt_name: '  CAMISETA  ', name: 'Nombre completo' }), 'CAMISETA');
assert.equal(plannedSessionPlayerDisplayName({ shirt_name: ' ', name: 'Nombre completo' }), 'Nombre completo');
assert.equal(plannedSessionPlayerDisplayName({ player_shirt_name_snapshot: 'HISTÓRICO',
  player_name_snapshot: 'Nombre anterior' }, true), 'HISTÓRICO');
assert.equal(plannedSessionPlayerDisplayName({ player_shirt_name_snapshot: null,
  player_name_snapshot: 'Nombre anterior' }, true), 'Nombre anterior');

const candidates = [
  { id: 'm1', player_id: 'p1', name: 'Alex', position_key: 'goalkeeper', joined_on: null, left_on: null, has_departed: false },
  { id: 'm2', player_id: 'p2', name: 'Borja', position_key: 'defender', joined_on: '2026-11-01', left_on: null, has_departed: false },
  { id: 'm3', player_id: 'p3', name: 'Luis', position_key: null, joined_on: '2026-07-01', left_on: '2026-10-25', has_departed: true },
  { id: 'm4', player_id: 'p4', name: 'Baja sin fecha', position_key: null, joined_on: null, left_on: null, has_departed: true },
];
assert.deepEqual(eligibleRosterCandidates(candidates, '2026-10-25').map((row) => row.id), ['m1']);
assert.deepEqual(eligibleRosterCandidates(candidates, '2026-11-01').map((row) => row.id), ['m1', 'm2']);
assert.equal(hasUncertainRosterDate(candidates[0]), true);
assert.equal(hasUncertainRosterDate(candidates[1]), false);
assert.equal(groupSessionPlayers(candidates, false)[0].label, 'Porteros');
assert.equal(groupSessionPlayers(candidates, false).at(-1).label, 'Sin posición');

const positions = [
  ['goalkeeper', 'goalkeeper'],
  ['central', 'centre_back'],
  ['lateral', 'right_back'],
  ['midfielder', 'holding_midfield'],
  ['winger', 'left_winger'],
  ['forward', 'centre_forward'],
];
const classifiedRoster = positions.map(([, specific_position_key], index) => ({
  player_id: `position-${index}`, name: `Jugador ${index}`, player_name_snapshot: `Jugador ${index}`,
  position_key: index === 0 ? 'goalkeeper' : index === 5 ? 'forward' : 'defender',
  position_key_snapshot: index === 0 ? 'goalkeeper' : index === 5 ? 'forward' : 'defender',
  specific_position_key,
}));
classifiedRoster.push({ player_id: 'unspecified', name: 'Sin demarcación', player_name_snapshot: 'Sin demarcación',
  position_key: 'defender', position_key_snapshot: 'defender' });
const primaryPositionMap = new Map(positions.map(([, key], index) => [`position-${index}`, key]));
for (const frozen of [false, true]) {
  const grouped = groupSessionPlayers(classifiedRoster, frozen, primaryPositionMap);
  assert.deepEqual(grouped.map((group) => group.key), [
    'goalkeeper', 'central', 'lateral', 'midfielder', 'winger', 'forward', null,
  ]);
  assert.deepEqual(grouped.map((group) => group.players.length), [1, 1, 1, 1, 1, 1, 1]);
  assert.equal(grouped.flatMap((group) => group.players).length, classifiedRoster.length,
    'cada jugador queda exactamente en un grupo, incluidos quienes no tienen demarcación específica');
}
const snapshottedSpecific = groupSessionPlayers([{
  player_id: 'snapshot-specific', player_name_snapshot: 'Lateral histórico',
  position_key_snapshot: 'defender', specific_position_key_snapshot: 'left_back',
}], true, new Map([['snapshot-specific', 'centre_forward']]));
assert.equal(snapshottedSpecific.find((group) => group.players.length)?.key, 'lateral',
  'la posición específica congelada prevalece sobre una lectura actual posterior');
const invited = [
  { id: 'guest-1', name: 'Pablo', position_group: 'forward', status: 'available', is_guest: true },
  { id: 'guest-2', name: 'Mario', position_group: 'midfielder', status: 'absent', is_guest: true },
];
const groupsWithGuests = groupSessionPlayers([...classifiedRoster, ...invited], true, primaryPositionMap);
assert.equal(groupsWithGuests.find((group) => group.key === 'forward').players.some((row) => row.id === 'guest-1'), true);
assert.equal(groupsWithGuests.find((group) => group.key === 'midfielder').players.some((row) => row.id === 'guest-2'), true);

const roster = Array.from({ length: 24 }, (_, i) => ({ player_id: `p${i}` }));
const states = { p0: { status: 'absent', observation: '' }, p1: { status: 'injured', observation: 'Lesión' },
  p2: { status: 'adapted', observation: '' } };
assert.deepEqual(sessionPlayerCounts(roster, states), {
  total: 24, template: 24, guests: 0, available: 21, absent: 1, injured: 1, adapted: 1, first_team: 0, participants: 22,
});
assert.deepEqual(sessionPlayerCounts(roster.slice(0, 2), {}, invited), {
  total: 4, template: 2, guests: 2, available: 3, absent: 1, injured: 0,
  adapted: 0, first_team: 0, participants: 3,
});
assert.deepEqual(availabilityChanges(states, {}, roster), [
  { player_id: 'p0', status: 'absent', observation: null },
  { player_id: 'p1', status: 'injured', observation: 'Lesión' },
  { player_id: 'p2', status: 'adapted', observation: null },
]);
assert.deepEqual(availabilityChanges(states, states, roster), []);
console.log('planned session players tests passed');

const firstTeam = { ...states, p3: { status: 'first_team', observation: 'Convocatoria' } };
const before = JSON.stringify(roster);
assert.deepEqual(sessionPlayerCounts(roster, firstTeam), {
  total: 24, template: 24, guests: 0, available: 20, absent: 1,
  injured: 1, adapted: 1, first_team: 1, participants: 21,
});
assert.deepEqual(availabilityChanges(firstTeam, states, roster), [{ player_id: 'p3', status: 'first_team', observation: 'Convocatoria' }]);
assert.equal(JSON.stringify(roster), before, 'no cambia la pertenencia ni los snapshots');
