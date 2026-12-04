import assert from 'node:assert/strict';
import fs from 'node:fs';

const migration = fs.readFileSync('supabase_season_memory_competitions_v1.sql', 'utf8');
const verifier = fs.readFileSync('supabase_season_memory_competitions_v1_verify.sql', 'utf8');

assert.match(migration, /save_season_memory_match_videos_v1/);
assert.match(migration, /p_expected_count integer/);
assert.match(migration, /p_expected_updated_at timestamptz/);
assert.match(migration, /from public\.partidos p[\s\S]*for update/);
assert.match(migration, /season_memory_match_videos_storage|season_memory_match_videos/);
assert.match(migration, /revoke insert, update, delete on public\.season_memory_match_videos/);
assert.match(migration, /reference_url !~\* '.*x-amz-/);
assert.match(migration, /reference_url !~\* '.*x-goog-/);
assert.doesNotMatch(migration, /create policy season_memory_match_videos_(?:write|insert|update|delete)[\s\S]*for all/);
assert.match(verifier, /save_season_memory_match_videos_v1/);
assert.match(verifier, /direct_video_insert_blocked/);
assert.match(verifier, /orphan|huÃ©rfan|huérfan|objetos sin referencia|referencias sin objeto/i);

console.log('seasonMemoryCompetitions SQL audit: RPC, CAS, URL, direct-write and verifier contracts OK');
