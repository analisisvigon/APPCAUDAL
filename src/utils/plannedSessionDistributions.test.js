import assert from 'node:assert/strict';
import { getFormationSlotsForSavedLineup } from './formationSlotCoordinates.js';
import {
  autoPlayerLayout, distributionPayloadKey, emptyDistribution, layoutPlayerBoardCards, movePlayerBoardLayout, normalizeDistribution,
  mergeSpecificPositionSnapshots, overlappingZonePairs, playerCompactLabels, reconcilePlayerLayoutWithRoster, reconcileSpaceZones, SESSION_SYSTEMS,
  resolvePlayerBoardDrop, specificPositionMap, validateDistribution, distributionForSave, selectPrintableDistribution,
} from './plannedSessionDistributions.js';
import { loadPlannedDistribution, loadPlannedSpecificPositions,
  savePlannedDistribution, savePlannedSessionValue } from '../data/plannedSessionsStore.js';
import { fieldIsMeasured, metresFromZone, seededPlayerLayout, taskZoneMetres,
  zoneFromMetres, normalizeExerciseDimensions, exerciseDimensionsKey,
  exerciseDimensionsPayload, sameFieldDimensions, boardDefaultBlockReason,
  initialBoardFromDefaults, applySessionBoardSeed } from './plannedSessionFieldScale.js';

const field = { length_m: 105, width_m: 68 };
const wideRoster = ['left', 'right', 'another-left', 'secondary', 'unknown'].map((player_id) => ({ player_id }));
const widePositions = specificPositionMap([
  { player_id: 'left', position_key: 'left_winger' },
  { player_id: 'left', position_key: 'right_winger', is_primary: false },
  { player_id: 'right', position_key: 'right_winger' },
  { player_id: 'another-left', position_key: 'left_winger' },
  { player_id: 'secondary', position_key: 'libero' },
  { player_id: 'secondary', position_key: 'right_winger', is_primary: false },
]);
for (const [formation, left, right] of [['4-4-2', 8, 5], ['4-3-3', 10, 8], ['4-2-3-1', 9, 7]]) {
  const slots = getFormationSlotsForSavedLineup(formation);
  const layout = autoPlayerLayout(wideRoster, widePositions, formation);
  assert.deepEqual(layout.slice(0, 4).map(({ x, y }) => [x, y]),
    [left, right, left, right].map((index) => [slots[index].x, slots[index].y]), formation);
  assert.equal(layout[4].placement, 'unplaced');
  const fixed = { ...layout[0], placement: 'manual', x: slots[right].x, y: slots[right].y };
  const seed = JSON.parse(JSON.stringify({ formation_key: formation, player_layout: [fixed] }));
  const reopened = seededPlayerLayout(seed, wideRoster, widePositions, autoPlayerLayout);
  assert.deepEqual(reopened, [fixed, ...layout.slice(1)], 'el ajuste habitual prevalece y las otras plazas se calculan');
}
const defaults = { formation_key: '4-3-3', player_layout: [],
  field_length_m: 105, field_width_m: 68 };
const sessionTwo = initialBoardFromDefaults(defaults);
assert.equal(sessionTwo.distribution.formation_key, '4-3-3');
assert.deepEqual(sessionTwo.fieldDimensions, field);
sessionTwo.distribution.formation_key = '4-4-2';
sessionTwo.fieldDimensions.length_m = 100;
assert.equal(defaults.formation_key, '4-3-3', 'los cambios de sesión no alteran los habituales');
assert.equal(initialBoardFromDefaults(defaults).fieldDimensions.length_m, 105,
  'otra sesión nueva recibe las dimensiones habituales originales');
const savedZonesOnly = { ...emptyDistribution(), space_zones: [{ slot_id: 'slot-1',
  x: 12, y: 14, w: 28, h: 20, color: 'blue', provisional: false }] };
const reopened = applySessionBoardSeed(savedZonesOnly, savedZonesOnly, defaults, [], new Map(), autoPlayerLayout);
assert.equal(reopened.formation_key, '4-3-3', 'el seed se conserva al reabrir sin jugadores');
assert.deepEqual(reopened.space_zones, savedZonesOnly.space_zones, 'las zonas particulares se conservan');
assert.deepEqual(reopened.player_layout, [], 'el esquema vacío no inventa jugadores');
const liveBoard = { ...emptyDistribution(), formation_key: '4-4-2',
  player_layout: [{ player_id: 'p1', placement: 'auto', x: 50, y: 50 }],
  space_zones: [{ slot_id: 'slot-1', x: 10, y: 10, w: 30, h: 20, color: 'blue' }] };
const printableBoard = selectPrintableDistribution(liveBoard, emptyDistribution(), emptyDistribution());
assert.equal(printableBoard.space_zones.length, 1,
  'una fila base vacía no oculta las zonas reconciliadas de la sesión');
assert.equal(printableBoard.player_layout.length, 1,
  'una fila base vacía no oculta la distribución de jugadores de la sesión');
const mergedPositions = mergeSpecificPositionSnapshots(
  [{ player_id: 'p1', position_key: 'centre_forward' }],
  [{ player_id: 'p1', position_key: 'right_back' }, { player_id: 'p2', position_key: 'left_back' }]);
assert.deepEqual(mergedPositions, [
  { player_id: 'p1', position_key: 'centre_forward' },
  { player_id: 'p2', position_key: 'left_back' },
], 'el snapshot de distribución prevalece y el roster completa jugadores ausentes');
const partialPrintable = selectPrintableDistribution({ ...liveBoard,
  space_zones: [...liveBoard.space_zones,
    { slot_id: 'slot-2', x: 50, y: 10, w: 30, h: 20, color: 'red' }] },
  { ...emptyDistribution(), space_zones: [liveBoard.space_zones[0]] }, emptyDistribution());
assert.deepEqual(partialPrintable.space_zones.map((zone) => zone.slot_id), ['slot-1', 'slot-2'],
  'una fila base parcial conserva sus posiciones y completa solo las zonas ausentes');
assert.equal(applySessionBoardSeed(savedZonesOnly, savedZonesOnly, defaults,
  [{ player_id: 'p1' }], new Map(), autoPlayerLayout).formation_key, null,
'un sistema retirado de una sesión con plantilla no se recupera del seed');
const emptyScheme = { ...emptyDistribution(), formation_key: '4-3-3',
  space_zones: [{ slot_id: 'slot-1', x: 10, y: 15, w: 25, h: 20,
    color: 'blue', provisional: true }] };
assert.equal(validateDistribution(emptyScheme, [], [{ id: 'slot-1' }]) !== '', true,
  'la RPC 05 no admite sistema con plantilla vacía');
assert.equal(distributionForSave(emptyScheme, []).formation_key, null);
assert.equal(distributionForSave(emptyScheme, []).space_zones[0].slot_id, 'slot-1');
assert.equal(validateDistribution(distributionForSave(emptyScheme, []), [], [{ id: 'slot-1' }]), '',
  'las zonas se guardan sin fingir que el sistema vacío está persistido');
assert.equal(sameFieldDimensions({ length_m: '105', width_m: '68.00' }, field), true);
const defaultSource = { sessionId: 'session', canEdit: true, busy: false, conflict: false,
  creationUncertain: false, boardsError: '', rosterCount: 24, formationKey: '4-3-3',
  playerCount: 24, playerSourceSaved: true, fieldDimensions: field, fieldSourceSaved: true };
assert.equal(boardDefaultBlockReason('players', defaultSource), '');
assert.equal(boardDefaultBlockReason('field', defaultSource), '');
assert.equal(boardDefaultBlockReason('players', { ...defaultSource, playerSourceSaved: false }), '',
  'Fijar guarda primero la distribución pendiente');
assert.equal(boardDefaultBlockReason('field', { ...defaultSource, fieldSourceSaved: false }), '',
  'Fijar guarda primero las dimensiones pendientes');
assert.match(boardDefaultBlockReason('players', { ...defaultSource, rosterCount: 0 }), /Congela/);
assert.match(boardDefaultBlockReason('field', { ...defaultSource, conflict: true }), /Recarga/);
const proposedZone = { slot_id: 'exercise-1', x: 80, y: 80, w: 24, h: 18,
  color: 'blue', provisional: true };
const scaledZone = zoneFromMetres(proposedZone, field, { length_m: 30, width_m: 20 });
assert.ok(scaledZone && !scaledZone.provisional);
assert.ok(scaledZone.x + scaledZone.w <= 100 && scaledZone.y + scaledZone.h <= 100);
assert.deepEqual(metresFromZone(scaledZone, field), { length_m: 30, width_m: 20 });
const measuredSlots = [{ id: 'exercise-1' }, { id: 'exercise-2' }];
const measured = normalizeExerciseDimensions([{ slot_id: 'exercise-1', length_m: 30, width_m: 20 }]);
assert.deepEqual(exerciseDimensionsPayload(measured, measuredSlots),
  [{ slot_id: 'exercise-1', length_m: 30, width_m: 20 }]);
assert.equal(exerciseDimensionsKey(measured), exerciseDimensionsKey({
  'exercise-1': { length_m: 30, width_m: 20 },
  'exercise-2': { length_m: '', width_m: '' },
}));
assert.throws(() => exerciseDimensionsPayload({
  'exercise-1': { length_m: '30', width_m: '' },
}, measuredSlots), /largo y ancho/i);
assert.equal(zoneFromMetres(scaledZone, field, { length_m: 30, width_m: 20 }).x,
  scaledZone.x, 'cambiar medidas conserva la posición si cabe');
assert.equal(zoneFromMetres(proposedZone, field, { length_m: 106, width_m: 20 }), null);
assert.equal(zoneFromMetres(proposedZone, field, { length_m: -1, width_m: 20 }), null);
assert.equal(fieldIsMeasured({ length_m: '', width_m: 68 }), false);
assert.equal(taskZoneMetres({ items: [{ kind: 'free', preview: { space_length_m: 30,
  space_width_m: 20 } }] }), null, 'la actividad libre no inventa dimensiones de Biblioteca');
assert.deepEqual(taskZoneMetres({ items: [{ kind: 'library_task', preview: {
  space_length_m: 30, space_width_m: 20 } }] }), { length_m: 30, width_m: 20 });
assert.equal(taskZoneMetres({ items: [{ kind: 'library_task', preview: {
  space_length_m: 30, space_width_m: 20 }, working: { space_width_m: null } }] }), null);

const roster = Array.from({ length: 24 }, (_, index) => ({
  player_id: `player-${index}`, player_name_snapshot: index === 0 ? 'Pepe Pérez' :
    index === 1 ? 'Pepe Prieto' : index === 2 ? 'José Martínez' : `Jugador ${index}`,
}));
const rows = roster.map((row, index) => ({ player_id: row.player_id,
  position_key: index < 2 ? 'right_back' : index === 2 ? null :
    index < 4 ? 'goalkeeper' : index < 9 ? 'centre_back' :
      index < 14 ? 'central_midfield' : 'centre_forward' }));
const byId = specificPositionMap(rows);
const presetLateral = autoPlayerLayout(roster, byId, '4-4-2')[0];
const usual = { formation_key: '4-4-2', player_layout: [
  presetLateral,
  { player_id: 'player-2', placement: 'unplaced', x: null, y: null },
] };
const seeded = seededPlayerLayout(usual, roster, byId, autoPlayerLayout);
assert.equal(seeded.length, 24);
assert.deepEqual(seeded[0], { ...presetLateral, placement: 'manual' });
assert.deepEqual(seeded[2], { player_id: 'player-2', placement: 'unplaced', x: null, y: null });
assert.equal(playerCompactLabels(roster).get('player-0'), 'Pepe Pérez');
assert.equal(playerCompactLabels(roster).get('player-1'), 'Pepe Prieto');
assert.equal(playerCompactLabels([{ player_id: 'shirt', player_name_snapshot: 'Nombre Completo',
  player_shirt_name_snapshot: 'CAMISETA' }]).get('shirt'), 'CAMISETA');
for (const system of SESSION_SYSTEMS) {
  const layout = autoPlayerLayout(roster, byId, system);
  assert.equal(layout.length, 24, `${system} no pierde jugadores`);
  assert.deepEqual(layout[0], layout[1] && { ...layout[1], player_id: layout[0].player_id },
    `${system}: los dos laterales derechos comparten sector`);
  assert.equal(layout[2].placement, 'unplaced', `${system}: falta de posición no se inventa`);
  assert.equal(layout[2].x, null);
}
const first442 = autoPlayerLayout(roster, byId, '4-4-2');
const board = layoutPlayerBoardCards(first442, roster, byId, '4-4-2');
assert.equal(board.cards.length, 11, 'siempre hay once demarcaciones, incluso vacías');
assert.equal(board.cards.flatMap((card) => card.players).length + board.unplaced.length, 24);
assert.equal(new Set(board.cards.flatMap((card) => card.players).concat(board.unplaced)
  .map((player) => player.player_id)).size, 24, 'ningún jugador se duplica');
assert.equal(board.unplaced[0].player_id, 'player-2');
const reconciledRoster = roster.slice(1).concat({ player_id: 'new-player',
  player_name_snapshot: 'Nueva Alta' });
const reconciledPositions = new Map(byId);
reconciledPositions.set('new-player', 'centre_forward');
const reconciled = reconcilePlayerLayoutWithRoster({ formation_key: '4-4-2',
  player_layout: first442, space_zones: [] }, reconciledRoster, reconciledPositions);
assert.equal(reconciled.player_layout.some((row) => row.player_id === 'player-0'), false,
  'una baja deja de aparecer en la distribución activa sin borrar el snapshot guardado');
assert.equal(reconciled.player_layout.some((row) => row.player_id === 'new-player'), true,
  'una nueva alta recibe una posición automática sin duplicar jugadores');
assert.deepEqual(reconciled.player_layout.find((row) => row.player_id === 'player-2'), first442[2],
  'las ubicaciones existentes se conservan al reconciliar la plantilla');
const central = board.cards.find((card) => card.key === 'DFC_D');
assert.ok(central && central.players.length, 'central derecho ocupa el ancla táctica');
const centralDrop = resolvePlayerBoardDrop(board.cards, { x: central.x, y: central.y });
assert.deepEqual(centralDrop, { x: central.x, y: central.y, groupKey: central.key });
assert.equal(resolvePlayerBoardDrop(board.cards, { x: 5, y: 5 }), null,
  'no existe caída libre fuera de una demarcación');
const joinedLayout = movePlayerBoardLayout(first442, 'player-2', centralDrop, '4-4-2');
assert.deepEqual(joinedLayout[2], { player_id: 'player-2', placement: 'manual',
  x: central.x, y: central.y }, 'la RPC recibe solo su ancla canónica');
const joinedBoard = layoutPlayerBoardCards(joinedLayout, roster, byId, '4-4-2');
assert.ok(joinedBoard.cards.find((card) => card.key === 'DFC_D').players
  .some((player) => player.player_id === 'player-2'));
assert.equal(joinedBoard.unplaced.some((player) => player.player_id === 'player-2'), false);
const secondUnplacedPositions = new Map(byId);
secondUnplacedPositions.set('player-11', null);
const secondUnplacedLayout = autoPlayerLayout(roster, secondUnplacedPositions, '4-4-2');
const secondUnplacedBoard = layoutPlayerBoardCards(secondUnplacedLayout, roster, secondUnplacedPositions, '4-4-2');
assert.ok(secondUnplacedBoard.unplaced.some((player) => player.player_id === 'player-11'));
const secondMid = secondUnplacedBoard.cards.find((card) => card.key === 'MC_D');
assert.ok(layoutPlayerBoardCards(movePlayerBoardLayout(secondUnplacedLayout, 'player-11',
  { x: secondMid.x, y: secondMid.y }, '4-4-2'), roster, secondUnplacedPositions, '4-4-2')
  .cards.find((card) => card.key === 'MC_D').players.some((player) => player.player_id === 'player-11'),
'otro jugador sin posición puede pasar a mediocentro');
assert.deepEqual(layoutPlayerBoardCards(JSON.parse(JSON.stringify(joinedLayout)), roster, byId, '4-4-2')
  .cards.map((card) => [card.key, card.players.map((player) => player.player_id)]),
joinedBoard.cards.map((card) => [card.key, card.players.map((player) => player.player_id)]),
'los grupos manuales se reconstruyen igual al recargar');
const mid = board.cards.find((card) => card.key === 'MC_D');
const movedMid = movePlayerBoardLayout(joinedLayout, 'player-2',
  resolvePlayerBoardDrop(board.cards, { x: mid.x, y: mid.y }), '4-4-2');
assert.ok(layoutPlayerBoardCards(movedMid, roster, byId, '4-4-2').cards
  .find((card) => card.key === 'MC_D').players.some((player) => player.player_id === 'player-2'),
'se puede mover desde una demarcación a otra');
const lateralToCentral = movePlayerBoardLayout(first442, 'player-0', centralDrop, '4-4-2');
assert.ok(layoutPlayerBoardCards(lateralToCentral, roster, byId, '4-4-2').cards
  .find((card) => card.key === 'DFC_D').players.some((player) => player.player_id === 'player-0'),
'un lateral puede reasignarse sin cambiar su posición canónica');
assert.equal(byId.get('player-0'), 'right_back');
const removed = movePlayerBoardLayout(movedMid, 'player-2', null, '4-4-2');
assert.deepEqual(removed[2], { player_id: 'player-2', placement: 'unplaced', x: null, y: null });
assert.ok(layoutPlayerBoardCards(removed, roster, byId, '4-4-2').unplaced
  .some((player) => player.player_id === 'player-2'));
assert.equal(movePlayerBoardLayout(joinedLayout, 'player-2', { x: 5, y: 5 }, '4-4-2'),
  joinedLayout, 'un punto libre no cambia el estado');
const legacyLayout = joinedLayout.map((item) => item.player_id === 'player-3'
  ? { ...item, placement: 'manual', x: 50, y: 50 } : item);
const legacyBoard = layoutPlayerBoardCards(legacyLayout, roster, byId, '4-4-2');
assert.equal(legacyBoard.legacy.length, 1, 'las coordenadas libres anteriores requieren revisión');
assert.equal(legacyBoard.cards.flatMap((card) => card.players).length + legacyBoard.unplaced.length, 24);
assert.deepEqual(autoPlayerLayout(roster, byId, '4-4-2'), first442,
  'restablecer el sistema elimina los ajustes manuales sin cambiar Plantilla');
assert.notDeepEqual(first442.map(({ x, y }) => [x, y]),
  autoPlayerLayout(roster, byId, '4-2-3-1').map(({ x, y }) => [x, y]),
  'cambiar sistema recalcula las demarcaciones');
for (const system of SESSION_SYSTEMS) {
  const generated = autoPlayerLayout(roster, byId, system);
  const rendered = layoutPlayerBoardCards(generated, roster, byId, system);
  assert.equal(rendered.cards.length, 11, `${system}: once demarcaciones`);
  assert.equal(rendered.cards.flatMap((card) => card.players).length + rendered.unplaced.length, 24,
    `${system}: todos los futbolistas aparecen`);
  const anchors = new Set(rendered.cards.map((card) => `${card.x}:${card.y}`));
  assert.equal(anchors.size, 11, `${system}: cada demarcación tiene ancla propia`);
  assert.ok(generated.every((item) => item.placement === 'unplaced' ||
    anchors.has(`${item.x}:${item.y}`)), `${system}: ningún jugador flota`);
}
const attackingRoster = [
  { player_id: 'winger', player_name_snapshot: 'Extremo Derecho' },
  { player_id: 'striker', player_name_snapshot: 'Delantero Centro' },
];
const attackingPositions = new Map([['winger', 'right_winger'], ['striker', 'centre_forward']]);
const attackingAuto = autoPlayerLayout(attackingRoster, attackingPositions, '4-3-3');
const attackingBoard = layoutPlayerBoardCards(attackingAuto, attackingRoster, attackingPositions, '4-3-3');
const forwardCard = attackingBoard.cards.find((card) => card.key === 'DC');
const attackingDrop = resolvePlayerBoardDrop(attackingBoard.cards, { x: forwardCard.x, y: forwardCard.y });
const attackingMoved = layoutPlayerBoardCards(movePlayerBoardLayout(attackingAuto, 'winger', attackingDrop, '4-3-3'),
  attackingRoster, attackingPositions, '4-3-3');
assert.deepEqual(attackingMoved.cards.find((card) => card.key === 'DC').players
  .map((player) => player.player_id).sort(), ['striker', 'winger']);
const slots = [{ id: 'a', phase: 'activation' }, { id: 'b', phase: 'main' }];
const zones = reconcileSpaceZones([], slots);
assert.equal(zones.length, 2);
assert.equal(reconcileSpaceZones([], [{ ...slots[0], items: [{ id: 'task-a' }, { id: 'task-b' }] }]).length,
  1, 'dos tareas simultáneas comparten la zona de su ejercicio');
assert.ok(zones.every((zone) => zone.provisional));
const moved = { ...zones[0], x: 40, y: 30, provisional: false };
assert.deepEqual(reconcileSpaceZones([moved, zones[1]], [...slots].reverse())[1], moved,
  'reordenar mantiene las coordenadas por slot_id');
assert.deepEqual(reconcileSpaceZones([moved, zones[1]], [slots[0]]), [moved],
  'retirar ejercicio elimina su zona del payload');
assert.equal(reconcileSpaceZones([moved], slots).length, 2,
  'añadir ejercicio crea exactamente una zona provisional');
assert.equal(overlappingZonePairs([{ ...moved, w: 30, h: 30 },
  { ...zones[1], x: 50, y: 40, w: 20, h: 20 }]).length, 1);
const distribution = { ...emptyDistribution(), formation_key: '4-4-2',
  player_layout: first442, space_zones: zones };
assert.equal(validateDistribution(distribution, roster, slots), '');
// Regression: creating an unmeasured free activity with V12 enabled used to
// reject its provisional zone, even though the persistence RPC requires it.
const additional = [...slots, { id: 'new-free-slot', items: [{ kind: 'free' }] }];
const withFreeActivity = { ...distribution, space_zones: reconcileSpaceZones(distribution.space_zones, additional) };
assert.equal(validateDistribution(withFreeActivity, roster, additional, {}), '');
assert.match(validateDistribution(distribution, roster, additional, {}), /zona/);
assert.match(validateDistribution({ ...distribution, player_layout: first442.slice(1) }, roster, slots),
  /todos los jugadores/);
assert.match(validateDistribution({ ...distribution, space_zones: [zones[0]] }, roster, slots),
  /una zona/);
assert.equal(distributionPayloadKey(distribution), distributionPayloadKey({ ...distribution,
  player_layout: [...first442].reverse(), space_zones: [...zones].reverse() }));
assert.deepEqual(normalizeDistribution(null), emptyDistribution());
assert.equal(specificPositionMap([{ player_id: 'x', position_key: 'right_back' },
  { player_id: 'x', position_key: 'left_back' }]).get('x'), null,
  'una posición principal ambigua se deja sin ubicación automática');

const calls = [];
const client = {
  from(table) {
    calls.push(['from', table]);
    return { select() { return this; }, eq() { return this; }, in() { return this; },
      maybeSingle: async () => ({ data: { session_id: 'session-1', formation_key: '4-4-2' }, error: null }),
      then(resolve) { resolve({ data: [{ player_id: 'player-0', position_key: 'right_back' }], error: null }); } };
  },
  async rpc(name, args) { calls.push(['rpc', name, args]); return { data: 7, error: null }; },
};
assert.equal((await loadPlannedDistribution(client, 'session-1')).formation_key, '4-4-2');
assert.equal((await loadPlannedSpecificPositions(client, ['player-0'])).length, 1);
assert.equal(await savePlannedDistribution(client, 'session-1', 6, distribution), 7);
assert.deepEqual(calls.at(-1), ['rpc', 'save_planned_session_distributions_05', {
  p_session_id: 'session-1', p_expected_revision: 6, p_formation_key: '4-4-2',
  p_player_layout: first442, p_space_zones: zones,
}]);
assert.equal(await savePlannedDistribution(client, 'session-1', 7,
  { ...distribution, player_layout: joinedLayout }), 7);
assert.deepEqual(calls.at(-1)[2].p_player_layout[2], {
  player_id: 'player-2', placement: 'manual', x: central.x, y: central.y,
}, 'el guardado manual usa solo las cuatro propiedades aceptadas por RPC 05');
assert.equal(await savePlannedSessionValue(client, 'session-1', 7, '0'), 7);
assert.deepEqual(calls.at(-1), ['rpc', 'save_planned_session_value_06', {
  p_session_id: 'session-1', p_expected_revision: 7, p_value: 0,
}]);
assert.equal(calls.some(([kind]) => ['insert', 'update', 'delete'].includes(kind)), false);
console.log('planned session distributions tests passed');
