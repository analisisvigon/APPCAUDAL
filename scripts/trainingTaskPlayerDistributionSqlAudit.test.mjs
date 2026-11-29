import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase_training_task_player_distribution_v1.sql', import.meta.url), 'utf8');
const verify = await readFile(new URL('../supabase_training_task_player_distribution_v1_verify.sql', import.meta.url), 'utf8');
for (const token of ['begin;', 'commit;', 'player_distribution jsonb', 'training_task_player_distribution_valid',
  'create_shared_training_task_v1', 'training_task_library_links', 'can_write_club_team_season',
  'training_tasks_player_distribution_check']) assert.match(migration, new RegExp(token.replace(/[()]/g, '\\$&'), 'i'));
assert.match(migration, /revoke all on function public\.create_shared_training_task_v1[\s\S]*from public, anon/i);
assert.match(migration, /grant execute on function public\.create_shared_training_task_v1[\s\S]*to authenticated/i);
assert.doesNotMatch(migration, /disable\s+row\s+level\s+security|service_role|cascade/i);
assert.match(verify, /invalid_structured_tasks/);
assert.match(verify, /rejects_unknown_key/);
console.log('training task player distribution SQL static audit passed (not PostgreSQL execution)');
