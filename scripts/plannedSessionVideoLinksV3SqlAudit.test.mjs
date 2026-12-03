import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync('supabase_planned_session_video_links_v3.sql', 'utf8');
const verify = readFileSync('supabase_planned_session_video_links_v3_verify.sql', 'utf8');
assert.match(migration, /create table if not exists public\.planned_session_free_video_links/);
assert.match(migration, /save_planned_session_library_video_links_v3/);
assert.match(migration, /save_planned_session_free_video_links_v1/);
assert.match(migration, /for update of s/);
assert.match(migration, /club_team_season_permissions/);
assert.match(migration, /revoke all on public\.planned_session_free_video_links/);
assert.match(verify, /has_function_privilege/);
assert.match(verify, /relrowsecurity/);
console.log('planned session video links V3 SQL audit passed');
