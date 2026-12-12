import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { loadTrainingObjectives, objectiveNameKey, saveTrainingObjective, seedTrainingObjectives,
  trainingObjectiveError, updateObjectiveSelection } from '../../data/trainingObjectivesStore.js';

const empty = { objectiveIds: [], primaryObjectiveId: null };
const family = { id: 'family', name: 'Ataque organizado' };
const row = { id: 'objective', family_id: family.id, name: 'Presión inmediata', revision: 1 };
const second = { id: 'second', family_id: family.id, name: 'Cambios de orientación', revision: 1 };
const archived = { id: 'archived', family_id: family.id, name: 'Apoyos anteriores', archived_at: '2026-12-01' };
assert.equal(objectiveNameKey('  PRESIÓN\t tras   PÉRDIDA  '), 'presion tras perdida');
assert.equal(objectiveNameKey('Posicio\u0301n'), 'posicion');
const selected = updateObjectiveSelection(updateObjectiveSelection(empty, row.id, 'add'), second.id, 'add');
const primary = updateObjectiveSelection(selected, second.id, 'primary');
assert.deepEqual(primary, { objectiveIds: [row.id, second.id], primaryObjectiveId: second.id });
assert.deepEqual(updateObjectiveSelection(updateObjectiveSelection(primary, second.id, 'remove'), row.id, 'remove'), empty);
assert.equal(updateObjectiveSelection(primary, row.id, 'add'), primary);
assert.equal(updateObjectiveSelection(primary, archived.id, 'primary'), primary);

const storage = [];
const client = {
  async rpc(name, payload) {
    if (name === 'seed_training_objectives_v1') return { data: payload.p_cts_id === 'open' };
    if (name === 'can_read_training_objectives_v1') return { data: payload.p_team_id === 'team' };
    assert.equal(name, 'save_training_objective_v1');
    assert.equal(payload.p_cts_id, 'open');
    assert.equal(payload.p_family_id, family.id);
    assert.equal(payload.p_expected_revision, payload.p_id ? 1 : null);
    assert.equal(payload.p_sort_order, 1000);
    assert.deepEqual(Object.keys(payload).sort(), ['p_archived','p_cts_id','p_description','p_expected_revision',
      'p_family_id','p_id','p_kind','p_name','p_sort_order']);
    if (payload.p_id) storage[0] = { ...storage[0], archived_at: payload.p_archived ? '2026-12-12' : null, revision: 2 };
    else storage.push(row);
    return { data: storage[0] };
  },
  from(table) {
    return { select() { return this; }, eq(field, id) { assert.equal(field, 'team_id'); assert.equal(id, 'team'); return this; },
      order() { return this; }, async range() { return { data: table === 'training_objectives' ? storage : [family] }; } };
  },
};
await seedTrainingObjectives(client, 'open');
await assert.rejects(seedTrainingObjectives(client, 'closed'), /confirmar/);
assert.deepEqual(await saveTrainingObjective(client, 'open', 'objective', { name: row.name, family_id: family.id }), row);
assert.equal((await loadTrainingObjectives(client, 'team')).objectives[0].id, row.id);
const saved = await saveTrainingObjective(client, 'open', 'objective', { ...row, archived_at: true });
assert.equal(saved.id, row.id);
assert.ok(saved.archived_at);
await assert.rejects(loadTrainingObjectives(client, 'other-team'), /No tienes acceso/);
assert.match(trainingObjectiveError({ code: '23505' }), /nombre equivalente/);

// Ejercita el manejador real de creación sin simular cálculos de selección.
const selectorUrl = new URL('./TrainingObjectiveSelector.jsx', import.meta.url);
const source = readFileSync(selectorUrl, 'utf8');
const start = source.indexOf('  async function create()');
const handler = source.slice(start, source.indexOf('  return <fieldset', start));
const updates = [];
const noop = () => {};
const create = runInNewContext(`${handler}\ncreate`, {
  disabled: false, busy: { current: false }, key: 'presion inmediata', activeIds: new Set([family.id]), familyId: family.id,
  query: row.name, selection: empty, updateObjectiveSelection, trainingObjectiveError,
  onCreate: async ({ name, family_id }) => { assert.equal(name, row.name); assert.equal(family_id, family.id); return row; },
  onChange: (selection) => updates.push(selection), setCreating: noop, setError: noop, setQuery: noop,
});
await Promise.all([create(), create()]);
assert.equal(updates.length, 1);
assert.equal(updates[0].objectiveIds[0], row.id);

const sql = readFileSync(new URL('../../../supabase_training_objectives_v1.sql', import.meta.url), 'utf8');
const seed = sql.slice(sql.indexOf('for v_family in select'), sql.indexOf(') as seed(key'));
const families = [...seed.matchAll(/\('([^']+)', \d+, '([^']+)', array\[(.*?)\]\)/g)];
const labels = families.flatMap(([, , , list]) => [...list.matchAll(/'([^']+)'/g)].map(([, name]) => name));
assert.equal(families.length, 11);
assert.equal(new Set(labels.map(objectiveNameKey)).size, 121);
assert.equal(labels.length, 121);
assert.ok(labels.includes('Presión tras pérdida') && labels.includes('Coordinación colectiva'));
assert.equal([...sql.matchAll(/on conflict do nothing/g)].length, 2, 'repetir el catálogo no escribe sobre filas existentes');
assert.match(sql, /unique \(team_id, name_key\), unique \(team_id, seed_key\)/);
assert.match(sql, /foreign key \(family_id, team_id\) references public\.training_objective_families\(id, team_id\) on delete restrict/);
assert.match(sql, /lock_training_objective_scope_v1\(p_cts_id, p_id is not null\)/, 'solo OWNER puede editar');
assert.match(sql, /m\.role = 'owner' or \(not p_owner_only and m\.role = 'staff'\)/);
assert.match(sql, /m\.role in \('owner', 'staff'\)/);
assert.match(sql, /s\.status = 'open' and s\.is_active and t\.is_active/);
assert.match(sql, /from public\.club_team_season_permissions p[\s\S]+?for share;/);
assert.doesNotMatch(sql, /grant\s+(?:insert|update|delete)|\b(?:update|insert into|delete from) public\.(?:training_tasks|planned_)/i);

const vite = await createServer({ configFile: false, esbuild: { jsx: 'automatic' }, server: { middlewareMode: true }, appType: 'custom' });
try {
  const { default: Selector } = await vite.ssrLoadModule('/src/components/training/TrainingObjectiveSelector.jsx');
  const render = (selection) => renderToStaticMarkup(React.createElement(Selector, {
    options: [row, second, archived], families: [family], selection, onChange: noop,
  }));
  assert.match(render(empty), /Buscar un objetivo/);
  assert.doesNotMatch(render(empty), /Apoyos anteriores/);
  assert.match(render(primary), /aria-pressed="true"[^>]*>Principal/);
  assert.match(render(primary), /Quitar Cambios de orientación/);
  assert.match(render({ objectiveIds: [archived.id], primaryObjectiveId: null }), /Apoyos anteriores · Archivado/);
} finally {
  await vite.close();
}
console.log('Objetivos: selector, store con mocks y contrato SQL estático correctos');
