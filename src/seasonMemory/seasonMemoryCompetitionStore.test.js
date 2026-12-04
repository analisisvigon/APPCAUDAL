import assert from 'node:assert/strict';
import { isHttps, loadSeasonMemoryVideoSelections, normalizeVideoRows, saveSeasonMemoryVideoSelection } from './seasonMemoryCompetitionStore.js';

assert.equal(isHttps('https://www.youtube.com/watch?v=abc'), true);
assert.equal(isHttps('https://example.com/video?X-Amz-Signature=abc'), false);
assert.equal(isHttps('https://example.com/video?X-Amz-Signature'), false);
assert.equal(isHttps('https://example.com/video?X-Goog-Signature=abc'), false);
assert.equal(isHttps('https://user:pass@example.com/video'), false);
assert.equal(isHttps('https://storage.example.com/storage/v1/object/sign/private/a'), false);
assert.equal(isHttps('https://example.com/video\n'), false);
assert.throws(() => normalizeVideoRows([{ reference_url: 'https://example.com/a' }, { reference_url: 'https://example.com/a' }]), /duplicadas/);
assert.deepEqual(normalizeVideoRows([
  { reference_url: 'https://example.com/a', title: 'A', included: false },
  { reference_url: 'https://example.com/b', title: 'B' },
]), [
  { reference_url: 'https://example.com/a', title: 'A', source_kind: 'manual', included: false, sort_order: 0 },
  { reference_url: 'https://example.com/b', title: 'B', source_kind: 'manual', included: true, sort_order: 1 },
]);

const calls = [];
const client = {
  rpc: async (name, payload) => { calls.push({ name, payload }); return { data: { rows: payload.p_rows.map((row, index) => ({ ...row, id: `00000000-0000-4000-8000-00000000000${index + 1}`, updated_at: '2026-12-01T10:00:00+00:00' })), count: payload.p_rows.length, updated_at: '2026-12-01T10:00:00+00:00' }, error: null }; },
};
const saved = await saveSeasonMemoryVideoSelection(client, {
  context: { id: 'cts-1' }, matchId: 'match-1', expectedCount: 1,
  expectedUpdatedAt: '2026-12-01T09:00:00+00:00',
  values: [{ id: '00000000-0000-4000-8000-000000000001', reference_url: 'https://example.com/a', title: 'A', included: false }],
});
assert.equal(calls[0].name, 'save_season_memory_match_videos_v1');
assert.equal(calls[0].payload.p_expected_count, 1);
assert.equal(saved.rows[0].included, false);

const readClient = { from: () => ({ select: () => ({ eq: () => ({ in: () => ({ order: async () => ({ data: null, error: { code: '42501' } }) }) }) }) }) };
const denied = await loadSeasonMemoryVideoSelections(readClient, { id: 'cts-1' }, ['match-1']);
assert.equal(denied.status, 'forbidden');

console.log('seasonMemoryCompetitionStore: URL, atomic RPC payloads, exclusions and read errors OK');
