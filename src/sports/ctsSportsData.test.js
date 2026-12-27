import assert from 'node:assert/strict';
import { departRosterPlayer } from '../data/ownPlayerDeletion.js';
import { loadAuthorizedSportsContexts, loadOperationalPreferredContextId,
  SportsContextCoordinator,
  verifySelectableSportsContext } from './authorizedContext.js';
import {
  assertCreatedPlayerInCtsRoster, assertCtsCreate, assertCtsMatchWrite, canWriteOperationalCts,
  createOperationalMatch, createOperationalPlayer, editOperationalMatch,
  editOperationalPlayer, loadCtsMatches, loadCtsRoster,
} from './ctsSportsData.js';

const row = (id, status = 'open') => ({
  club_team_season_id: id, club_id: 'club-a', team_id: 'team-a',
  season_id: id, season_status: status, season_is_active: status === 'open',
});
let authorized = [row('cts-a')];
let delayedRoster;
let delayedMatches;
let crossedMatchResponse = false;
let archiveAllowed = false;
const departedContexts = new Set();
const calls = [];
const client = {
  rpc: async (name, args) => {
    calls.push([name, args]);
    if (name === 'my_access_contexts_v1') return { data: [{
      membership_id: 'm-a', club_id: 'club-a', role: 'staff', is_active: true,
      contexts: authorized,
    }], error: null };
    if (name === 'my_operational_cts_v1') return { data: 'cts-a', error: null };
    if (name === 'get_cts_membership_types_v1') return {data: [], error: null};
    if (name === 'my_cts_jugadores_v1') return delayedRoster || { data: [{ id: 'j-a', global_player_id: 'g-a' }], error: null };
    if (name === 'my_cts_roster_links_v1') return { data: [{ legacy_jugador_id: 'j-a', player_id: 'g-a', legacy_ficha_count: 1, has_departed: departedContexts.has(args.p_club_team_season_id) }], error: null };
    if (name === 'depart_roster_player_v1') {
      departedContexts.add(args.p_cts_id);
      return { data: { status: 'departed', jugador_id: args.p_jugador_id, cts_id: args.p_cts_id } };
    }
    if (name === 'my_cts_matches_v1') return delayedMatches || { data: [
      { id: 'p-a', club_team_season_id: 'cts-a' },
      ...(crossedMatchResponse ? [{ id: 'p-b', club_team_season_id: 'cts-b' }] : []),
    ], error: null };
    if (name === 'can_write_match' || name === 'can_write_club_team_season') {
      return { data: true, error: null };
    }
    if (name === 'can_write_operational_cts_v1') return { data: true, error: null };
    if (name === 'can_open_historical_cts_v1') return { data: archiveAllowed, error: null };
    if (name.startsWith('create_operational_') || name.startsWith('edit_operational_')) {
      return { data: { status: 'saved' }, error: null };
    }
    throw new Error(`Unexpected RPC ${name}`);
  },
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({
    data: { id: 'p-b', club_team_season_id: 'cts-b' }, error: null,
  }) }) }) }),
};
const coordinator = new SportsContextCoordinator();
const [context] = await loadAuthorizedSportsContexts(client);
assert.equal(await loadOperationalPreferredContextId(client, [context]), '');
assert.equal(await loadOperationalPreferredContextId(client,
  [{ ...context, role: 'owner' }]), 'cts-a');
const snapshot = coordinator.change(context);
assert.deepEqual(await loadCtsRoster(client, coordinator, snapshot), [{ id: 'j-a', global_player_id: 'g-a' }]);
// The legacy ficha remains present: canonical departure alone hides the card,
// including a fresh coordinator (reload), without hiding another CTS's roster.
await departRosterPlayer(client, { jugadorId: 'j-a', ctsId: 'cts-a', confirmed: true });
assert.deepEqual(await loadCtsRoster(client, coordinator, snapshot), []);
const reloaded = new SportsContextCoordinator();
assert.deepEqual(await loadCtsRoster(client, reloaded, reloaded.change(context)), []);
authorized = [row('cts-a'), row('cts-b')];
const other = new SportsContextCoordinator();
const otherContext = (await loadAuthorizedSportsContexts(client)).find((entry) => entry.id === 'cts-b');
assert.deepEqual(await loadCtsRoster(client, other, other.change(otherContext)), [{ id: 'j-a', global_player_id: 'g-a' }]);
authorized = [row('cts-a')];
departedContexts.clear();
assert.deepEqual((await loadCtsMatches(client, coordinator, snapshot)).map((match) => match.id), ['p-a']);
crossedMatchResponse = true;
await assert.rejects(loadCtsMatches(client, coordinator, snapshot), /contiene otro equipo/);
crossedMatchResponse = false;
assert.equal((await assertCtsCreate(client, coordinator, snapshot)).id, 'cts-a');
assert.equal(await canWriteOperationalCts(client, coordinator, snapshot), true);
await createOperationalPlayer(client, coordinator, snapshot, 'j-new', { name: 'Ficticio' }, []);
await editOperationalPlayer(client, coordinator, snapshot, 'j-a', { number: 7 });
await createOperationalMatch(client, coordinator, snapshot, { date: '2026-10-23', opponent: 'Ficticio B' });
await editOperationalMatch(client, coordinator, snapshot, 'p-a', { round: '2' });
assert.doesNotThrow(() => assertCreatedPlayerInCtsRoster([
  { id: 'j-new', global_player_id: 'global-new', membership_id: 'stage-new' },
], {
  status: 'created', ownPlayerId: 'j-new',
  globalPlayerId: 'global-new', membershipId: 'stage-new',
}, 'j-new'));
assert.throws(() => assertCreatedPlayerInCtsRoster([], {
  status: 'created', ownPlayerId: 'j-new',
  globalPlayerId: 'global-new', membershipId: 'stage-new',
}, 'j-new'), /no se confirmó su vinculación/);
assert.throws(() => assertCreatedPlayerInCtsRoster([], {
  status: 'created', ownPlayerId: 'j-other',
  globalPlayerId: 'global-new', membershipId: 'stage-new',
}, 'j-new'), /alta completa/);
for (const [name, args] of calls.filter(([name]) =>
  name.startsWith('create_operational_') || name.startsWith('edit_operational_'))) {
  assert.equal(args.p_cts_id, 'cts-a');
}
await assert.rejects(assertCtsMatchWrite(client, coordinator, snapshot, 'p-b'), /no pertenece/);
assert(calls.some(([name, args]) => name === 'my_cts_matches_v1' && args.p_club_team_season_id === 'cts-a'));

authorized = [];
await assert.rejects(loadCtsRoster(client, coordinator, snapshot), /no autorizados/);
await assert.rejects(createOperationalPlayer(client, coordinator, snapshot,
  'j-denied', { name: 'Denegado' }, []), /no autorizados/);
authorized = [row('cts-a')];
let release;
delayedRoster = new Promise((resolve) => { release = resolve; });
const pending = loadCtsRoster(client, coordinator, snapshot);
await new Promise((resolve) => setTimeout(resolve, 0));
coordinator.change(null);
release({ data: [{ id: 'j-a' }], error: null });
await assert.rejects(pending, /ha cambiado/);

let releaseMatches;
delayedMatches = new Promise((resolve) => { releaseMatches = resolve; });
const renewed = coordinator.change(context);
const pendingMatches = loadCtsMatches(client, coordinator, renewed);
await new Promise((resolve) => setTimeout(resolve, 0));
coordinator.change(null);
releaseMatches({ data: [{ id: 'p-a', club_team_season_id: 'cts-a' }], error: null });
await assert.rejects(pendingMatches, /ha cambiado/);
delayedMatches = null;

const [closed] = await loadAuthorizedSportsContexts({ rpc: async () => ({
  data: [{ membership_id: 'm-a', club_id: 'club-a', role: 'staff', is_active: true,
    contexts: [row('cts-closed', 'closed')] }], error: null,
}) });
const closedSnapshot = coordinator.change(closed);
authorized = [row('cts-closed', 'closed')];
await assert.rejects(verifySelectableSportsContext(client, 'cts-closed'), /Archivo pendiente/);
archiveAllowed = true;
assert.equal((await verifySelectableSportsContext(client, 'cts-closed')).id, 'cts-closed');
assert.equal(await canWriteOperationalCts(client, coordinator, closedSnapshot), false);
await assert.rejects(assertCtsCreate(client, coordinator, closedSnapshot), /solo consulta/);
await assert.rejects(createOperationalMatch(client, coordinator, closedSnapshot, {}), /solo consulta/);
console.log('ctsSportsData tests: OK');
