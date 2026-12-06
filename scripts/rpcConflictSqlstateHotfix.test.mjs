import assert from 'node:assert/strict';
import fs from 'node:fs';

const migration = fs.readFileSync('supabase_rpc_conflict_sqlstate_hotfix_v1.sql', 'utf8');
const verifier = fs.readFileSync('supabase_rpc_conflict_sqlstate_hotfix_v1_verify.sql', 'utf8');
const source = fs.readFileSync('src/utils/revisionConflict.js', 'utf8');

const signatures = [
  'classify_free_activity_v2(uuid,uuid,jsonb,jsonb)', 'confirm_planned_session(uuid,integer)',
  'confirm_planned_session_03c(uuid,integer)', 'depart_roster_player_v1(uuid,uuid,boolean,date)',
  'manage_planned_microcycle_template_2c(uuid,integer,text,text,boolean)', 'planned_session_04b_lock(uuid,integer)',
  'prepare_session_photos_v1(uuid,integer,uuid,uuid)', 'save_planned_microcycle_2b(uuid,date,integer,jsonb,jsonb)',
  'save_planned_session(uuid,integer,date,jsonb,jsonb,integer,uuid[],uuid[])',
  'save_planned_session_03c(uuid,integer,date,jsonb,jsonb,integer,uuid[],uuid[])',
  'save_planned_session_classification_v2(jsonb,boolean)',
  'save_planned_session_free_video_links_v1(uuid,uuid,integer,jsonb)',
  'save_planned_session_library_video_links_v1(uuid,uuid,integer,jsonb)',
  'save_planned_session_library_video_links_v2(uuid,uuid,integer,jsonb)',
  'save_planned_session_library_video_links_v3(uuid,uuid,integer,jsonb)',
  'save_planned_session_material(uuid,integer,jsonb)', 'save_planned_session_mc_v4(uuid,integer,integer)',
  'save_season_memory_match_videos_v1(uuid,uuid,integer,timestamptz,jsonb)',
  'save_session_with_photos_v1(jsonb,uuid[])', 'sync_planned_session_roster_v1(uuid,integer)',
];
for (const signature of signatures) {
  assert.match(migration, new RegExp(signature.replace(/[()\[\]]/g, '\\$&')));
  assert.match(verifier, new RegExp(signature.replace(/[()\[\]]/g, '\\$&')));
}
assert.match(migration, /begin;[\s\S]*commit;/i);
assert.match(migration, /'PT409'/);
assert.match(migration, /planned_session_04b_lock/);
assert.match(migration, /delete_planned_session_v1/);
assert.match(source, /PT409/);
assert.match(source, /40001/);

console.log('rpc conflict SQLSTATE hotfix: inventory, guardrails and frontend compatibility OK');
