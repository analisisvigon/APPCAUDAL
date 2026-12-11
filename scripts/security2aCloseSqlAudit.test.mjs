import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const sql = read('supabase_security_hardening_2a_close.sql');
const prior = read('supabase_security_hardening_2a_close_preflight.sql');
const after = read('supabase_security_hardening_2a_close_verify.sql');
const rehearsal = read('supabase_security_hardening_2a_close_rehearsal.sql').replace(/\r\n/g, '\n');
const app = read('src/App.jsx');
const loadStore = read('src/utils/performanceLoadStore.js');
const forms = read('google_forms_supabase_apps_script.js');

const migrationBody = sql.replace(/\r\n/g, '\n').replace(/^begin;\n/m, '').replace(/^commit;\s*$/m, '');
const verifyBody = after.replace(/\r\n/g, '\n').replace(/^begin;\n/m, '').trimEnd();
assert.ok(rehearsal.endsWith(`${migrationBody}\n${verifyBody}\n`), 'el ensayo usa los mismos SQL del paquete');
assert.equal((rehearsal.match(/^begin(?: isolation level read committed)?;/gim) || []).length, 1);
assert.doesNotMatch(rehearsal, /^\s*commit\s*;/im);
assert.match(rehearsal, /set local appcaudal\.security_2a_isolated = 'no';/);
assert.match(rehearsal, /rollback;\s*$/i);

assert.match(app, /createAndConfirmCtsPlayer\(supabase,[\s\S]+createOwnPlayerProfileAtomic\(supabase/);
assert.match(app, /\.from\('jugadores'\)\s+\.update\(\{ google_forms_name:/);
assert.match(app, /saveAuthorizedCtsDailyTeamLoad\(supabase, context, draft, existing\)/);
assert.match(loadStore, /client\.rpc\('save_cts_daily_training_load_4b'/);
for (const legacy of ['renderLegacyPerformanceSection', 'saveTrainingSession', 'saveRpeEntry', 'resolvePendingRpe']) {
  assert.equal(app.split(legacy).length, 2, `${legacy} no tiene consumidores activos`);
}
assert.match(forms, /upsertSupabase\('wellness_entries', payload, 'jugador_id,entry_date'\)/);
assert.match(forms, /upsertSupabase\('rpe_entries', payload, getDailyRpeConflictTarget\(payload\)\)/);

assert.match(sql, /begin;[\s\S]*commit;/i);
assert.doesNotMatch(sql, /create (?:or replace )?function public\.(?:is_app_staff|has_authorized_staff_scope)\s*\(/i);
assert.doesNotMatch(sql, /alter role|alter default privileges|disable row level security/i);
assert.doesNotMatch(sql, /grant (?:execute|all)[^;]+to (?:anon|public)/i);
assert.match(prior, /begin read only;/i);
assert.match(prior, /pg_get_functiondef\(p\.oid\) as ddl_instalado/);
assert.match(after, /pg_get_functiondef\(p\.oid\) as ddl_instalado/);
assert.match(after, /create temporary table security_2a_results/);
assert.match(after, /rollback;\s*$/i);

for (const table of ['jugadores', 'players_database', 'wellness_entries', 'rpe_entries',
  'training_sessions', 'training_session_load_metrics', 'equipos_rivales', 'training_library', 'physio_treatments']) {
  assert.ok(sql.includes(`'${table}'`), table);
  assert.ok(after.includes(`'${table}'`), `Verificación de ${table}`);
}
assert.match(sql, /as restrictive for update[^;]+using \(%s\) with check \(%s\)/);
assert.match(sql, /('wellness_entries').+recovery_access\(club_team_season_id,jugador_id,entry_date,null,false\).+current_jugador_id\(\)/);
assert.match(sql, /('rpe_entries').+recovery_access\(club_team_season_id,jugador_id,entry_date,session_id,false\).+current_jugador_id\(\)/);
assert.match(sql, /p_session_id is null or exists/);
assert.match(sql, /_attribute_cts_4d'/);
assert.match(sql, /new\.club_team_season_id\) is distinct from/);
assert.match(sql, /s\.status = 'open' for share of s/);
assert.match(after, /temporada sintética cerrada/);
assert.match(after, /delete from public\.club_team_season_permissions p where p\.membership_id = scope\.staff_membership_id/);
assert.match(after, /permission_before is not distinct from permission_after/);
assert.match(after, /public\.create_own_player_atomic_v2\(scope\.cts_id,sample_player/);
assert.match(after, /save_cts_daily_training_load_4b\(scope\.cts_id,sample_day/);
assert.match(after, /count_before = 0 then 'OMITIDO/);
assert.match(sql, /microcycle_physical_session_links l[\s\S]+l\.club_team_season_id = public\.security_2a_player_cts/);
assert.match(sql, /('physio_treatments').+security_2a_physio_access\(club_id,player_id,treatment_date,true\)/);
assert.match(sql, /and not exists \(select 1 from public\.clubs other where other\.id <> c\.id\)/);
assert.doesNotMatch(sql, /alter (?:table|policy)[^;]+public\.training_tasks/i);
assert.match(sql, /k\.confrelid in \('public\.partidos'::regclass/);
assert.match(sql, /public\.can_write_match\(partido_id\)/);
assert.match(sql, /public\.legacy_jugador_in_match_cts_v1\(jugador_id,partido_id\)/);
assert.match(sql, /get_match_substitution_events\(uuid\) security invoker/);
assert.match(sql, /rename to mutate_match_substitution_atomic_internal_2a;\s+revoke all[\s\S]+from public, anon, authenticated, service_role;/i);
const mutation = sql.slice(sql.indexOf('create function public.mutate_match_substitution_atomic('));
assert.match(mutation, /can_write_match\(p_partido_id\)[\s\S]+lock_availability_cts_2a4\(scope_id\)[\s\S]+for update of p[\s\S]+return public\.mutate_match_substitution_atomic_internal_2a/);
assert.match(sql, /get_physio_player_summary\(\)[\s\S]+language sql stable security invoker[\s\S]+from public\.physio_treatments/);
assert.match(sql, /security_2a_legacy_assets on storage\.objects as restrictive/);
assert.doesNotMatch(sql, /update storage\.buckets/i);
assert.match(sql, /has_function_privilege\('authenticated', to_regprocedure\('public\.get_my_team_load_evolution\(date,date\)'\), 'execute'\)/);
assert.doesNotMatch(sql, /grant execute on function public\.get_my_team_load_evolution/i);
for (const view of ['global_player_coverage_by_team','own_player_migration_audit','player_possible_duplicates']) {
  assert.match(sql, new RegExp(`alter view public\\.${view} set \\(security_invoker = true\\)`, 'i'));
}
console.log('Cierre 2A · auditoría estática SQL superada');
