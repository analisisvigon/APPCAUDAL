import assert from 'node:assert/strict';
import { authorizeMatchCreation, chooseMatchCreateCtsId } from './matchCreationContext.js';
import { preparePreMatches } from '../videoLab/matchAssociations.js';

const open = { id: 'cts-a', clubId: 'club-a', seasonStatus: 'open' };
const other = { id: 'cts-b', clubId: 'club-a', seasonStatus: 'open' };
assert.equal(chooseMatchCreateCtsId([open], '', '', ''), 'cts-a');
assert.equal(chooseMatchCreateCtsId([open, other], '', '', ''), '');
assert.equal(chooseMatchCreateCtsId([open, other], '', 'cts-b', ''), 'cts-b');
assert.equal(chooseMatchCreateCtsId([open], '', 'closed-cts', ''), '');
assert.equal(chooseMatchCreateCtsId([open, other], 'cts-a', 'cts-b', 'cts-b'), 'cts-a');
assert.equal(chooseMatchCreateCtsId([open], 'revoked-cts', '', ''), '');

let allowed = true;
let contexts = [{
  club_team_season_id: 'cts-a', club_id: 'club-a', team_id: 'team-a',
  season_id: 'season-a', season_status: 'open', season_is_active: true,
}];
const calls = [];
const client = { rpc: async (name, args) => {
  calls.push([name, args]);
  if (name === 'my_access_contexts_v1') return { data: [{
    membership_id: 'membership-a', club_id: 'club-a', role: 'owner',
    is_active: true, contexts,
  }], error: null };
  if (name === 'can_write_club_team_season') return { data: allowed, error: null };
  if (name === 'can_open_historical_cts_v1') return { data: true, error: null };
  throw new Error(`Unexpected RPC: ${name}`);
} };

const context = await authorizeMatchCreation(client, 'cts-a', 'club-a');
assert.equal(context.id, 'cts-a');
assert(calls.some(([name, args]) => name === 'can_write_club_team_season' &&
  args.target_club_team_season_id === 'cts-a'));
const createdFriendly = { id: 'friendly', club_team_season_id: context.id,
  opponent: 'Sporting Atlético', date: '2026-11-08', type: 'Amistoso', status: 'Programado', pre_ai_analysis: null };
const createdOfficial = { id: 'official', club_team_season_id: context.id,
  opponent: 'Rival Liga', date: '2026-11-09', type: 'Liga', status: 'Programado', pre_ai_analysis: null };
assert.deepEqual(preparePreMatches([createdFriendly, createdOfficial], context)
  .map((match) => match.id), ['friendly', 'official']);
assert.deepEqual(preparePreMatches([{ ...createdFriendly, club_team_season_id: 'cts-b' }], context), []);

await assert.rejects(authorizeMatchCreation(client, '', 'club-a'), /Selecciona un equipo/);
await assert.rejects(authorizeMatchCreation(client, 'cts-a', 'club-b'), /ya no permite/);
await assert.rejects(authorizeMatchCreation(client, 'cts-a', 'club-a', 'cts-b'), /Selecciona un equipo/);
allowed = false;
await assert.rejects(authorizeMatchCreation(client, 'cts-a', 'club-a'), /No hay permiso/);
allowed = true;
contexts = [{ ...contexts[0], season_status: 'closed', season_is_active: false }];
await assert.rejects(authorizeMatchCreation(client, 'cts-a', 'club-a'), /ya no permite/);
contexts = [];
await assert.rejects(authorizeMatchCreation(client, 'cts-a', 'club-a'), /no autorizados/);
console.log('match creation context: OK');
