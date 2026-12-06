import assert from 'node:assert/strict';
import { REVISION_CONFLICT_CODES, isRevisionConflictError } from './revisionConflict.js';

assert.deepEqual(REVISION_CONFLICT_CODES, ['PT409', '40001']);
assert.equal(isRevisionConflictError({ code: 'PT409' }), true);
assert.equal(isRevisionConflictError({ code: '40001' }), true);
assert.equal(isRevisionConflictError({ cause: { code: 'PT409' } }), true);
assert.equal(isRevisionConflictError({ code: '23514' }), false);
assert.equal(isRevisionConflictError({ code: 'PT4090' }), false);

console.log('revision conflict: PT409 and legacy 40001 compatibility OK');
