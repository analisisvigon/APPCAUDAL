import assert from 'node:assert/strict';
import {
  addAllAvailableOutsidePlayers,
  buildAvailabilityRpcInput,
  consumeSuspensionsForEligibleMatches,
  consumeSuspensionModel,
  getAvailableOutsidePlayerNames,
  getEligibleSuspensionMatches,
  getPlayerAvailabilityPresentation,
  isPlayerAvailable,
  normalizePlayerAvailability,
  saveCtsPlayerAvailability,
  transitionPlayerAvailability,
} from './playerAvailability.js';

const available = { id: 'a', name: 'Disponible', availabilityStatus: 'available' };
const injured = { id: 'i', name: 'Lesionado', availabilityStatus: 'injured' };
const unavailable = { id: 'u', name: 'No disponible', availabilityStatus: 'unavailable' };
const suspended = { id: 's', name: 'Sancionado', availabilityStatus: 'suspended', suspensionMatchesRemaining: 2 };
const baseRows = [available, injured, unavailable, suspended].map((player) => ({ player, status: 'Fuera' }));

assert.deepEqual(getAvailableOutsidePlayerNames(baseRows), ['Disponible'], 'A-D: solo disponible entra en añadir todos');
const bulkRows = addAllAvailableOutsidePlayers(baseRows);
assert.equal(bulkRows[0].status, 'Suplente', 'A: disponible se convoca');
assert.ok(bulkRows.slice(1).every((row) => row.status === 'Fuera'), 'B-D: lesionado, no disponible y sancionado siguen fuera');
assert.equal(getPlayerAvailabilityPresentation(suspended).label, 'SANCIONADO · 2 partidos');
assert.equal(getPlayerAvailabilityPresentation({ ...suspended, suspensionMatchesRemaining: 1 }).label, 'SANCIONADO · 1 partido');
assert.equal(getPlayerAvailabilityPresentation(injured).label, 'LESIONADO');
assert.equal(getPlayerAvailabilityPresentation(unavailable).label, 'NO DISPONIBLE');

assert.deepEqual(buildAvailabilityRpcInput('i', 'cts-a', 'injured', 9), {
  p_jugador_id: 'i', p_cts_id: 'cts-a', p_availability_status: 'injured',
  p_suspension_matches_remaining: 0, p_confirm_cancel_cycle_id: null,
}, 'F: lesión persistente no lleva contador');
assert.deepEqual(buildAvailabilityRpcInput('i', 'cts-a', 'available', 2, 'cycle-a'), {
  p_jugador_id: 'i', p_cts_id: 'cts-a', p_availability_status: 'available',
  p_suspension_matches_remaining: 0, p_confirm_cancel_cycle_id: 'cycle-a',
}, 'G/I: alta manual limpia contador');
assert.deepEqual(normalizePlayerAvailability({ availabilityStatus: 'suspended', suspensionMatchesRemaining: 0 }), {
  status: 'available', remaining: 0,
}, 'J: contador cero no deja sanción inválida');
assert.equal(isPlayerAvailable({ availabilityStatus: 'available' }), true);

const matches = [
  { id: 'old', date: '2025-01-01', competitionKey: 'league', status: 'Jugado' },
  { id: 'league', date: '2026-08-11', competitionKey: 'league', status: 'Jugado' },
  { id: 'cup', date: '2026-08-12', competitionKey: 'copa_rfef', homeScore: '1', awayScore: '0' },
  { id: 'playoff', date: '2026-08-13', competitionKey: 'playoff', goalsFor: '0', goalsAgainst: '0' },
  { id: 'friendly', date: '2026-08-14', competitionKey: 'friendly', status: 'Jugado' },
  { id: 'postponed', date: '2026-08-15', competitionKey: 'league', status: 'Aplazado', homeScore: '1', awayScore: '0' },
  { id: 'suspended', date: '2026-08-16', competitionKey: 'league', status: 'Suspendido', homeScore: '1', awayScore: '0' },
  { id: 'cancelled', date: '2026-08-17', competitionKey: 'league', status: 'Cancelado', homeScore: '1', awayScore: '0' },
];
assert.deepEqual(
  getEligibleSuspensionMatches(matches, [], new Date(2026, 7, 20)).map(({ id }) => id),
  ['old', 'league', 'cup', 'playoff'],
  'E/M: amistoso y estados especiales nunca llegan a la RPC; las tres claves oficiales sí'
);

const rpcCalls = [];
const mockSupabase = {
  rpc: async (name, payload) => {
    rpcCalls.push({ name, payload });
    return { data: payload.p_partido_id === 'league' ? [{ jugador_id: 's', matches_remaining_before: 2, matches_remaining_after: 1 }] : [], error: null };
  },
};
const consumptions = await consumeSuspensionsForEligibleMatches({ supabase: mockSupabase, matches: matches.slice(1), now: new Date(2026, 7, 20) });
assert.deepEqual(rpcCalls.map((call) => call.payload.p_partido_id), ['league', 'cup', 'playoff']);
assert.ok(rpcCalls.every(({ name }) => name === 'consume_player_suspensions_for_match_v2'));
assert.equal(consumptions[0].partidoId, 'league');

const futureToday = { ...matches[1], time: '19:30' };
assert.deepEqual(getEligibleSuspensionMatches([futureToday], [], new Date(2026, 7, 11, 12)), []);
const morning = { ...matches[1], id: 'morning', time: '9:15' };
const later = { ...matches[1], id: 'later', time: '10:00' };
assert.deepEqual(getEligibleSuspensionMatches([later, morning], [], new Date(2026, 7, 20)), [morning, later]);
const dynamic = { ...matches[1], competitionKey: 'local_cup' };
assert.deepEqual(getEligibleSuspensionMatches([dynamic], [
  { key: 'local_cup', competition_type: 'official' },
], new Date(2026, 7, 20)), [dynamic], 'El filtro UI usa el catálogo; el servidor decide el consumo');

let current = true;
let finishRequest;
const token = { context: { id: 'cts-a' } };
const requests = [];
const args = {
  client: { rpc: (...args) => {
    requests.push(args);
    return new Promise((resolve) => { finishRequest = resolve; });
  } },
  coordinator: { assertWritable: (snapshot) => {
    assert.equal(snapshot, token);
    if (!current) throw new Error('El equipo o temporada ha cambiado.');
  } },
  token, playerId: 's', status: 'available', remaining: 0, confirmedCycleId: 'cycle-a',
};
const save = saveCtsPlayerAvailability(args);
assert.deepEqual(requests[0], ['set_player_availability_v2',
  buildAvailabilityRpcInput('s', 'cts-a', 'available', 0, 'cycle-a')]);
current = false;
finishRequest({ data: [{ jugador_id: 's' }] });
await assert.rejects(save, /ha cambiado/);
await assert.rejects(saveCtsPlayerAvailability(args), /ha cambiado/);
assert.equal(requests.length, 1, 'No hay escritura nueva con un contexto obsoleto');
current = true;
const conflict = saveCtsPlayerAvailability(args);
finishRequest({ error: { code: 'PT409', message: 'La sanción cambió' } });
await assert.rejects(conflict, { code: 'PT409' });
assert.equal(requests.length, 2, 'Un PT409 no se reintenta automáticamente');
const missingRpc = saveCtsPlayerAvailability(args);
finishRequest({ error: { code: 'PGRST202' } });
await assert.rejects(missingRpc, /aún no está habilitado/);
assert.equal(requests.length, 3, 'Una RPC ausente no activa ningún fallback');
const unavailableCalls = [];
assert.deepEqual(await consumeSuspensionsForEligibleMatches({
  supabase: { rpc: async (name) => {
    unavailableCalls.push(name);
    return { error: { code: 'PGRST202' } };
  } },
  matches: matches.slice(1), now: new Date(2026, 7, 20),
}), []);
assert.deepEqual(unavailableCalls, ['consume_player_suspensions_for_match_v2']);

current = true;
const batchCalls = [];
const batch = await consumeSuspensionsForEligibleMatches({
  supabase: { rpc: async (_name, input) => {
    batchCalls.push(input.p_partido_id);
    current = false;
    return { data: [{ jugador_id: 's' }] };
  } },
  matches: matches.slice(1), now: new Date(2026, 7, 20), isCurrent: () => current,
});
assert.deepEqual(batchCalls, ['league']);
assert.deepEqual(batch, []);

const historicalCallup = { player: { ...available, availabilityStatus: 'injured' }, status: 'Titular' };
assert.equal(addAllAvailableOutsidePlayers([historicalCallup])[0].status, 'Titular', 'H: la acción masiva no reinterpreta un titular histórico');

const sanctionStart = '2026-08-10T10:00:00.000Z';
let sanctionedPlayer = transitionPlayerAvailability(
  { id: 's', availabilityStatus: 'available' },
  'suspended',
  2,
  { cycleId: 'cycle-a', now: sanctionStart }
);
const officialA = { id: 'official-a', date: '2026-08-11', time: '18:00', competitionKey: 'league', status: 'Jugado' };
let consumption = consumeSuspensionModel({ player: sanctionedPlayer, match: officialA, now: new Date(2026, 7, 20) });
assert.equal(consumption.player.suspensionMatchesRemaining, 1, 'D: primer oficial descuenta 2→1');
const repeated = consumeSuspensionModel({ player: consumption.player, match: officialA, consumedKeys: consumption.consumedKeys, now: new Date(2026, 7, 20) });
assert.equal(repeated.player.suspensionMatchesRemaining, 1, 'D/N: reabrir o editar no vuelve a descontar');
const officialB = { ...officialA, id: 'official-b', date: '2026-08-12' };
consumption = consumeSuspensionModel({ player: repeated.player, match: officialB, consumedKeys: repeated.consumedKeys, now: new Date(2026, 7, 20) });
assert.equal(consumption.player.availabilityStatus, 'available', 'D: segundo oficial completa y da de alta');
assert.equal(consumption.player.suspensionMatchesRemaining, 0);

sanctionedPlayer = transitionPlayerAvailability(
  consumption.player,
  'suspended',
  1,
  { cycleId: 'cycle-b', now: '2026-08-13T10:00:00.000Z' }
);
assert.equal(sanctionedPlayer.suspensionCycleId, 'cycle-b', 'L: una sanción posterior abre ciclo nuevo');
const oldCycleKeys = new Set(['s:official-b:cycle-a']);
const newCycleMatch = { ...officialA, id: 'official-b', date: '2026-08-14' };
assert.equal(consumeSuspensionModel({ player: sanctionedPlayer, match: newCycleMatch, consumedKeys: oldCycleKeys, now: new Date(2026, 7, 20) }).consumed, true, 'L: auditoría del ciclo anterior no bloquea el nuevo');

const friendlyResult = consumeSuspensionModel({ player: sanctionedPlayer, match: { ...officialA, id: 'friendly-x', competitionKey: 'friendly' }, now: new Date(2026, 7, 20) });
assert.equal(friendlyResult.consumed, false, 'E: friendly no consume');
const historicalResult = consumeSuspensionModel({ player: sanctionedPlayer, match: { ...officialA, id: 'old-x', date: '2025-01-01' }, now: new Date(2026, 7, 20) });
assert.equal(historicalResult.consumed, false, 'K: partido anterior al inicio no consume');
for (const specialStatus of ['Aplazado', 'Suspendido', 'Cancelado']) {
  assert.equal(consumeSuspensionModel({ player: sanctionedPlayer, match: { ...officialA, id: specialStatus, status: specialStatus }, now: new Date(2026, 7, 20) }).consumed, false, `M: ${specialStatus} no consume`);
}
const firstConcurrentAttempt = consumeSuspensionModel({ player: sanctionedPlayer, match: newCycleMatch, consumedKeys: oldCycleKeys, now: new Date(2026, 7, 20) });
const secondConcurrentAttempt = consumeSuspensionModel({ player: firstConcurrentAttempt.player, match: newCycleMatch, consumedKeys: firstConcurrentAttempt.consumedKeys, now: new Date(2026, 7, 20) });
assert.equal(Number(firstConcurrentAttempt.consumed) + Number(secondConcurrentAttempt.consumed), 1, 'O: una clave única solo admite un decremento');

const injuredState = transitionPlayerAvailability({ id: 'i' }, 'injured', 0);
assert.equal(transitionPlayerAvailability(injuredState, 'injured', 0).availabilityStatus, 'injured', 'F: lesión persiste');
assert.equal(transitionPlayerAvailability(injuredState, 'available', 0).availabilityStatus, 'available', 'G: alta desde convocatoria se refleja en la fuente única');
const manualRelease = transitionPlayerAvailability(sanctionedPlayer, 'available', 0);
assert.deepEqual([manualRelease.availabilityStatus, manualRelease.suspensionMatchesRemaining, manualRelease.suspensionCycleId], ['available', 0, null], 'I: alta manual limpia contador y ciclo');
assert.equal(transitionPlayerAvailability(sanctionedPlayer, 'suspended', 0).availabilityStatus, 'available', 'J: sancionado con cero se convierte en disponible');

console.log('playerAvailability tests passed');
