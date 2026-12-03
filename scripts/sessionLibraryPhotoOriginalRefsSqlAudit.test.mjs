import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync('supabase_session_library_photos_original_refs_v2.sql', 'utf8');
const verify = readFileSync('supabase_session_library_photos_original_refs_v2_verify.sql', 'utf8');

assert.match(migration, /create or replace function public\.planned_library_snapshot\(p_task_id uuid\)/);
assert.match(migration, /planned_photo_import_v1/);
assert.match(migration, /planned_library_snapshot_before_photos_v1/);
assert.match(migration, /planned_editor_payload_snapshot_safe/);
assert.match(migration, /training_task_media_path_matches/);
assert.match(migration, /training_task_path_matches/);
assert.match(migration, /storage_path/);
assert.match(migration, /image\/jpeg.*image\/png.*image\/webp/s);
assert.match(migration, /storage\.objects/);
assert.match(migration, /source='upload'/);
assert.match(migration, /source='url'/);
assert.doesNotMatch(migration, /import-session-photos/);
assert.match(migration, /revoke all on function public\.planned_library_snapshot/);
assert.match(verify, /snapshot_not_client_callable/);
assert.match(verify, /object_exists/);
assert.match(verify, /url_with_storage_path/);
assert.doesNotMatch(verify, /\b(insert|update|delete|alter|create)\s+/i);

console.log('session library original photo refs SQL audit passed');
