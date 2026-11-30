import assert from 'node:assert/strict';
import { createPlannedLibraryItem, buildPlannedSavePayload, hydratePlannedEditor } from '../src/utils/plannedSessions.js';
import { savePlannedSession, loadPlannedSession } from '../src/data/plannedSessionsStore.js';

// Client integration against a simulated 03C server. This does not execute SQL.
for (const author of ['owner', 'staff']) {
  for (const resource of ['board', 'url', 'preview', 'attachment', 'upload']) {
    const task = { id: 'shared-task', name: 'Ejercicio', author_user_id: author,
      description: 'Contenido original', editor_payload: resource === 'board' ? { schemaVersion: 1 } : {},
      preview_path: resource === 'preview' ? 'club/task/photo.png' : null,
      attachment_path: resource === 'attachment' ? 'club/task/file.pdf' : null };
    const media = resource === 'upload' ? [{ source: 'upload', storage_path: 'club/task/file.png' }]
      : resource === 'url' ? [{ source: 'url', original_url: 'https://example.org/video' }] : [];
    const baseline = { id: 'existing-draft', revision: 7, session_date: '2026-11-30',
      planning_state: 'draft', header: {}, slots: [] };
    const editor = { ...baseline, slots: [{ id: 'slot', phase: 'main', duration: '15',
      items: [createPlannedLibraryItem('item', task)] }] };
    const payload = buildPlannedSavePayload(editor, baseline);
    assert.equal(payload.p_slots[0].items[0].source_task_id, task.id);
    assert.equal(payload.p_slots[0].items[0].task_snapshot, undefined);
    let saved = null;
    const client = {
      async rpc(name, args) {
        assert.equal(name, 'save_planned_session_03c');
        assert.equal(args.p_session_id, baseline.id);
        assert.equal(args.p_expected_revision, 7);
        if (task.preview_path !== null || task.attachment_path !== null ||
          media.some(row => row.source !== 'url' || row.storage_path != null)) {
          return { error: { code: '0A000', message: '03C: los archivos subidos requieren copia histórica verificada' } };
        }
        saved = { ...baseline, revision: 8 };
        this.snapshot = structuredClone({ snapshot_version: 1, source_task_id: task.id,
          source: task, working: {}, media });
        return { data: 8 };
      },
      from(table) {
        const rows = table === 'planned_training_sessions' ? [saved || baseline]
          : table === 'planned_session_slots' ? (saved ? [{ id: 'slot', session_id: baseline.id, phase: 'main', duration_minutes: 15 }] : [])
          : saved ? [{ id: 'item', session_id: baseline.id, slot_id: 'slot', kind: 'library_task',
            source_task_uuid_snapshot: task.id, task_snapshot: this.snapshot, activity_minutes: 15 }] : [];
        return { select() { return this; }, eq() { return this; },
          single: async () => ({ data: rows[0] }), then(resolve) { resolve({ data: rows }); } };
      },
    };
    if (['preview','attachment','upload'].includes(resource)) {
      await assert.rejects(savePlannedSession(client, payload, true), error => error.code === '0A000');
      assert.equal(saved, null);
      assert.equal(editor.slots[0].items[0].preview.description, 'Contenido original');
      assert.equal(baseline.revision, 7);
    } else {
      await savePlannedSession(client, payload, true);
      task.description = 'Origen modificado';
      const data = await loadPlannedSession(client, baseline.id, 'cts');
      const reopened = hydratePlannedEditor(data.session, data.slots, data.items);
      assert.equal(reopened.slots[0].items[0].snapshot.source.description, 'Contenido original');
      assert.deepEqual(reopened.slots[0].items[0].snapshot.media, media);
    }
  }
}
console.log('library → 03C → reload regression passed (simulated backend, uploads remain blocked)');
