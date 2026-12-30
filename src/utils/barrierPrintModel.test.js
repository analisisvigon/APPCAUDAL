import assert from 'node:assert/strict';
import {
  buildAutomaticBarrierCompositions, buildBarrierPlayerRows, createEmptyBarrierConfiguration,
  normalizeBarrierConfiguration, createDefaultBarrierDiagram,
} from './barrierPrintModel.js';
import { readFileSync } from 'node:fs';

const config = createEmptyBarrierConfiguration();
assert.equal(createDefaultBarrierDiagram('center').elements.filter((element) => element.type === 'player').length, 11, 'la pizarra inicial representa toda la organización propia');
assert.equal(normalizeBarrierConfiguration({}).custom.left.diagram.elements.length > 0, true, 'cada escenario conserva una pizarra editable');
const frontal = createDefaultBarrierDiagram('general').elements;
assert.ok(frontal.find((element) => element.id === 'barrier-gk').y < frontal.find((element) => element.id === 'barrier-wall-1').y, 'el portero queda entre la portería y la barrera');
assert.ok(frontal.find((element) => element.id === 'barrier-ball').y < frontal.find((element) => element.id === 'barrier-rival').y, 'el balón queda delante del lanzador rival');
assert.ok(frontal.find((element) => element.id === 'barrier-shot-arrow').y2 < frontal.find((element) => element.id === 'barrier-shot-arrow').y1, 'el lanzamiento se dirige hacia la portería');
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
