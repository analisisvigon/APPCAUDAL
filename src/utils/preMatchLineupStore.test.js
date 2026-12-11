import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { savePreMatchLineup } from './preMatchLineupStore.js';

const makeSlot = ({ playerName }) => ({ jugador_id: playerName ? 'player-id' : null });
const matchId = 'match-id';
const team = ['Titular', '', 'Otro titular'];
let writes = 0;
const client = (receive) => ({
  from(table) {
    assert.equal(table, 'partido_alineacion_slots');
    return { upsert(rows, options) {
      writes += 1;
      assert.deepEqual(options, { onConflict: 'partido_id,scope,slot' });
      assert.equal(rows.length, 11);
      assert.ok(rows.every((row, slot) => row.partido_id === matchId && row.slot === slot));
      return { select: async () => receive(rows) };
    } };
  },
});
const success = client((rows) => {
  assert.deepEqual(rows.slice(0, 3).map((row) => [row.player_name, row.jugador_id]),
    [['Titular', 'player-id'], ['', null], ['Otro titular', 'player-id']]);
  assert.ok(rows.every((row) => row.scope === 'pre_caudal'));
  return { data: [...rows].reverse(), error: null };
});
await savePreMatchLineup(success, matchId, 'pre_caudal', team, makeSlot);
await savePreMatchLineup(client((rows) => {
  assert.ok(rows.every((row) => row.scope === 'pre_rival' && row.player_name === '' && row.jugador_id === null));
  return { data: rows, error: null };
}), matchId, 'pre_rival', [], makeSlot);
const error = Object.assign(new Error('Permiso denegado'), { code: '42501' });
await assert.rejects(savePreMatchLineup(client(() => ({ data: null, error })), matchId, 'pre_rival', team, makeSlot),
  (cause) => cause === error);
await assert.rejects(savePreMatchLineup(client((rows) => ({ data: rows.slice(0, -1), error: null })),
  matchId, 'pre_caudal', team, makeSlot), /no confirmó el once completo/);
assert.equal(writes, 4, 'cada intento realiza una sola mutación, sin borrar previamente');

const app = readFileSync(new URL('../App.jsx', import.meta.url), 'utf8');
const start = app.indexOf('const handleMatchSubmit = async');
const submitHandler = app.slice(start, app.indexOf('const handleMatchDelete', start));
const trace = [];
const messages = [];
let invalid = true;
let response = { error: new TypeError('Failed to fetch') };
const noop = () => {};
const submitContext = {
  isSavingMatch: false, matchSaveLockRef: { current: false }, matchCreationIdRef: { current: null },
  setMatchSubmitError: (message) => messages.push(message), setMatchSubmitSuccess: noop,
  setSaveStatus: noop, setMatchFieldErrors: noop, setIsSavingMatch: noop,
  validateMatchForm: () => invalid ? { opponent: 'Obligatorio' } : {},
  sportsSnapshotRef: { current: null }, editingMatchId: null,
  matchCreateContextLoading: false, matchCreateContextError: '', matchCreateContexts: [{ id: 'cts' }],
  matchCreateCtsId: 'cts', selectedCtsId: 'cts', identity: { membership: { club_id: 'club' } },
  authorizeMatchCreation: async () => ({ id: 'cts' }),
  createPartidoPayload: () => ({ club_team_season_id: 'cts' }),
  matchFormState: { preRivalLineup: ['Titular rival'] }, competitions: [], teams: [],
  crypto: { randomUUID: () => `match-${trace.length + 1}` }, console: { error: noop },
  supabase: { from: () => ({
    insert: (row) => {
      trace.push(['insert', row.id]);
      return { select: () => ({ single: async () => response }) };
    },
    update: () => ({ eq: (_column, id) => {
      trace.push(['update', id]);
      return { select: () => ({ single: async () => response }) };
    } }),
  }) },
  safeArray: (value) => value, makeMatchLineupSlot: makeSlot,
  savePreMatchLineup: async (_client, id) => { trace.push(['lineup', id]); throw new Error('red'); },
  setEditingMatchId: (id) => { submitContext.editingMatchId = id; },
};
const submit = runInNewContext(`${submitHandler}\nhandleMatchSubmit`, submitContext);
await submit({ preventDefault: noop });
assert.equal(submitContext.matchSaveLockRef.current, false, 'un formulario inválido permite corregir y guardar');
assert.deepEqual(trace, []);
invalid = false;
await submit({ preventDefault: noop });
response = { error: { code: '23505', message: 'Identificador en uso' } };
await submit({ preventDefault: noop });
assert.deepEqual(trace, [['insert', 'match-1'], ['insert', 'match-1']]);
assert.match(messages.at(-1), /comprueba si el encuentro ya se guardó/);
response = { data: { id: 'match-1', club_team_season_id: 'cts' } };
await submit({ preventDefault: noop });
await submit({ preventDefault: noop });
assert.deepEqual(trace.slice(2), [['insert', 'match-1'], ['lineup', 'match-1'],
  ['update', 'match-1'], ['lineup', 'match-1']]);
assert.match(messages.at(-1), /alineación está pendiente/);

console.log('pre-match lineup receipt tests passed (mock)');
