import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transform } from 'esbuild';

const app = readFileSync('src/App.jsx', 'utf8');
const wrapper = readFileSync('src/components/GroupTrainingContext.jsx', 'utf8');
const legacy = app.slice(app.indexOf("const [groupAnalysisTab"), app.indexOf('function CtsWorkspace'));
assert.match(legacy, /groupAnalysisTab === 'training' && <GroupTrainingContext/);
assert.match(legacy, /groupAnalysisTab === 'competition' \? \(\(\) =>/);
assert.match(legacy, /preferredContextId=\{selectedCtsId \|\| ''\}/);
assert.match(app.slice(app.indexOf('function CtsWorkspace')), /<GroupTrainingAnalysis key=\{context.id\}/);
assert.match(wrapper, /loadPlannedContexts\(client, clubId\)/);
assert.match(wrapper, /appcaudal-planned-cts:/);
assert.match(wrapper, /state.scope !== scope/);
assert.match(wrapper, /key=\{selected.id\}/);
// Execute the actual preference resolver after compiling JSX; no backend writes.
const compiled = await transform(wrapper.replace(/^import .*;\r?\n/gm, ''), { loader: 'jsx', format: 'cjs' });
const module = { exports: {} };
new Function('module', 'exports', compiled.code)(module, module.exports);
const choose = module.exports.chooseTrainingContext;
const rows = [{ id: 'closed', status: 'closed' }, { id: 'active', is_active: true }];
assert.equal(choose(rows, 'closed', 'active').id, 'closed');
assert.equal(choose(rows, 'unauthorized', 'closed').id, 'closed');
assert.equal(choose(rows, '', 'revoked').id, 'active');
assert.equal(choose([{ id: 'only' }], '', '').id, 'only');
assert.equal(choose([], 'unknown', ''), null);
console.log('Group training integration: legacy tabs, CTS integration, authorized preferences and fallback passed.');
