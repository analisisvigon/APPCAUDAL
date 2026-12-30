import assert from 'node:assert/strict';
import {
  buildAutomaticBarrierCompositions, buildBarrierPlayerRows, createEmptyBarrierConfiguration,
  normalizeBarrierConfiguration,
} from './barrierPrintModel.js';
import { readFileSync } from 'node:fs';

const config = createEmptyBarrierConfiguration();
config.general.priorities = ['a', 'b', 'c', 'd', 'e'];
config.general.compositions = buildAutomaticBarrierCompositions(config.general.priorities);
const normalized = normalizeBarrierConfiguration(config);
assert.deepEqual(normalized.general.compositions[3].playerIds, ['a', 'b', 'c']);
assert.equal(buildBarrierPlayerRows(normalized.general, new Map([['a', { id: 'a' }], ['b', { id: 'b' }], ['c', { id: 'c' }]])).length, 5);
const deduped = normalizeBarrierConfiguration({ general: { priorities: ['a', 'a', 'b'], compositions: { 2: { playerIds: ['a', 'a', 'b'] } } } });
assert.deepEqual(deduped.general.priorities, ['a', 'b']);
assert.deepEqual(deduped.general.compositions[2].playerIds, ['a', 'b']);
assert.match(readFileSync(new URL('../../supabase/match_barrier_configuration.sql', import.meta.url), 'utf8'), /barrier_configuration jsonb/);
assert.match(readFileSync(new URL('./printDossierPagination.js', import.meta.url), 'utf8'), /pageId === 'barrier'/);
console.log('barrier print model tests passed');
