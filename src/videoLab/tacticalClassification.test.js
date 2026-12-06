import assert from 'node:assert/strict';
import { appendLocalTacticalPlay, buildLocalTacticalPlay, buildTacticalClassificationContext, normalizeClipClassification, playsForClassification, updateClipClassification } from './tacticalClassification.js';

const match = {
  preCaudalSystem: '4-3-3', preRivalSystem: '4-4-2',
  preAiAnalysis: {
    defensivePhaseV1: { plays: [{ id: 'def-1', name: 'Bloque medio', defensiveSituation: 'mid_block', rivalSystem: '4-4-2', description: 'Cerrar dentro.' }] },
    offensivePhaseV1: { plays: [{ id: 'off-1', name: 'Inicio', offensiveSituation: 'build_up', caudalSystem: '4-3-3', description: 'Salir con apoyo.' }] },
  },
};
const context = buildTacticalClassificationContext(match);
assert.deepEqual(context.phases.map((item) => item.value), ['defensive', 'offensive', 'transition', 'set_piece']);
assert.equal(context.plays.find((play) => play.id === 'def-1').description, 'Cerrar dentro.');
assert.ok(context.systemsOwn.includes('4-3-3'));
assert.equal(playsForClassification(context, { phase: 'defensive' }).length, 1);
assert.deepEqual(normalizeClipClassification({ playId: 'def-1', unknown: 'discarded' }).playId, 'def-1');
const clip = { id: 'clip-1', sourceId: 'source', in: 1, out: 3, annotations: [{ id: 'a' }] };
const updated = updateClipClassification(clip, { playId: 'def-1' });
assert.equal(updated.tacticalLink.playId, 'def-1');
assert.deepEqual(updated.annotations, clip.annotations);
assert.equal(updated.in, 1);
const localPlay = buildLocalTacticalPlay({ id: 'local-1', name: 'Salida', phase: 'offensive' });
assert.equal(appendLocalTacticalPlay({ localTacticalPlays: [] }, localPlay).localTacticalPlays[0].id, 'local-1');
console.log('tacticalClassification.test.js: ok');
