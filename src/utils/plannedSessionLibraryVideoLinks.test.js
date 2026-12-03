import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildPlannedSavePayload, getPlannedLibraryVideoUrl, hydratePlannedEditor,
  plannedLibraryVideoLinkChanges,
} from './plannedSessions.js';
import { getPlannedSessionPrintLinks } from './plannedSessionPrintLinks.js';
import {
  checkPlannedLibraryVideoLinksReady, savePlannedLibraryVideoLinks,
} from '../data/plannedSessionsStore.js';

const snapshot = { snapshot_version: 1, source_task_id: 'source', source: { name: 'Original' }, working: {}, media: [
  { kind: 'video', source: 'url', original_url: 'https://youtu.be/original001' },
  { kind: 'video', source: 'url', original_url: 'https://video.example.test/secondary' },
  { kind: 'link', source: 'url', original_url: 'https://example.test/resource' },
] };
const session = { id: 'session', revision: 4, session_date: '2026-12-03', planning_state: 'draft' };
const slot = { id: 'slot', session_id: 'session', phase: 'main', duration_minutes: 20, sort_order: 0 };
const row = { id: 'item', session_id: 'session', slot_id: 'slot', sort_order: 0, kind: 'library_task',
  source_task_uuid_snapshot: 'source', task_snapshot: structuredClone(snapshot), activity_minutes: 20 };
const baseline = hydratePlannedEditor(session, [slot], [row]);
assert.equal(getPlannedLibraryVideoUrl(baseline.slots[0].items[0]), 'https://youtu.be/original001');

const edited = structuredClone(baseline);
edited.slots[0].items[0].working.video_url = 'https://youtu.be/local000001';
assert.equal(snapshot.working.video_url, undefined, 'la tarea original permanece intacta');
assert.deepEqual(plannedLibraryVideoLinkChanges(edited, baseline), [{ item_id: 'item',
  expected_urls: ['https://youtu.be/original001', 'https://video.example.test/secondary'],
  urls: ['https://youtu.be/local000001'], expected_present: true,
  expected_value: 'https://youtu.be/original001', value: 'https://youtu.be/local000001' }]);
assert.equal(buildPlannedSavePayload(edited, baseline).p_slots[0].items[0].working, undefined,
  'la RPC general no recibe una clave que su contrato histórico desconoce');
assert.deepEqual(getPlannedSessionPrintLinks(edited.slots[0].items[0]).map((entry) => entry.url), [
  'https://youtu.be/local000001', 'https://video.example.test/secondary', 'https://example.test/resource',
]);

const persistedRow = structuredClone(row);
persistedRow.library_video_edits = [{ video_url: 'https://youtu.be/local000001' }];
const reloaded = hydratePlannedEditor(session, [slot], [persistedRow]);
assert.equal(getPlannedLibraryVideoUrl(reloaded.slots[0].items[0]), 'https://youtu.be/local000001');
const removed = structuredClone(reloaded);
removed.slots[0].items[0].working.video_url = null;
removed.slots[0].items[0].working.video_urls = [];
assert.deepEqual(plannedLibraryVideoLinkChanges(removed, reloaded)[0], {
  item_id: 'item', expected_urls: ['https://youtu.be/local000001', 'https://video.example.test/secondary'], urls: [],
  expected_present: true, expected_value: 'https://youtu.be/local000001', value: null,
});
assert.deepEqual(getPlannedSessionPrintLinks(removed.slots[0].items[0]).map((entry) => entry.url), [
  'https://example.test/resource',
]);

const calls = [];
const client = { rpc: async (name, args) => { calls.push([name, args]); return { data: name.includes('ready') ? true : null }; } };
assert.equal(await checkPlannedLibraryVideoLinksReady(client), true);
await savePlannedLibraryVideoLinks(client, 'cts', 'session', 4, plannedLibraryVideoLinkChanges(edited, baseline));
assert.equal(calls[1][0], 'save_planned_session_library_video_links_v3');
assert.deepEqual(calls[1][1].p_changes[0].urls, ['https://youtu.be/local000001']);

const documentSource = readFileSync('src/components/training/PlannedSessionDocument.jsx', 'utf8');
assert.match(documentSource, /Vídeos HTTPS[\s\S]*getPlannedLibraryVideoUrls\(task\)/);
const migration = readFileSync('supabase_planned_session_library_video_links_v1.sql', 'utf8');
assert.match(migration, /for update of s/);
assert.match(migration, /planned_session_realizations/);
assert.match(migration, /club_team_season_permissions/);
assert.match(migration, /jsonb_set\(v_working,'\{video_url\}'/);
assert.ok(!/disable.*trigger|disable.*row level/i.test(migration));
assert.deepEqual(reloaded.slots[0].items[0].snapshot, snapshot);
persistedRow.library_video_edits.push({video_url:null});
const cleared = hydratePlannedEditor(session,[slot],[persistedRow]).slots[0].items[0];
assert.deepEqual(getPlannedSessionPrintLinks(cleared).map((entry) => entry.url), [
  'https://video.example.test/secondary', 'https://example.test/resource',
]);
const v2 = readFileSync('supabase_planned_session_library_video_links_v2.sql','utf8');
assert.doesNotMatch(v2, /set task_snapshot|Una sesión realizada conserva/);
assert.match(v2, /set library_video_edits/);
const v3 = readFileSync('supabase_planned_session_video_links_v3.sql', 'utf8');
assert.match(v3, /save_planned_session_library_video_links_v3/);
assert.match(v3, /planned_session_free_video_links/);
console.log('planned session Library video links tests passed');
