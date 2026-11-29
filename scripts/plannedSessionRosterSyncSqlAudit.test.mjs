import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase_sessions_roster_sync_v1.sql', import.meta.url), 'utf8');
const verifier = readFileSync(new URL('../supabase_sessions_roster_sync_v1_verify.sql', import.meta.url), 'utf8');

for (const marker of [
  'sync_planned_session_roster_v1',
  'planned_session_roster_sync_authorized_v1',
  'planned_session_delete_authorized_v1',
  'public.can_write_club_team_season(v_cts)',
  "v_status<>'open'",
  'v_session_date<current_date',
  'planned_session_realizations',
  'is_active_for_session',
  'player_shirt_name_snapshot',
  'specific_position_key_snapshot',
  'planned_session_realized_guest_snapshots_v1',
  'public.planned_session_delete_contract_v1() is not true',
]) assert.ok(migration.includes(marker), `falta la protección SQL: ${marker}`);

assert.match(migration, /revoke all on table public\.planned_session_roster_sync_authorizations_v1[\s\S]*authenticated,service_role/);
assert.match(migration, /revoke all on function public\.sync_planned_session_roster_v1\(uuid,integer\)[\s\S]*grant execute[\s\S]*to authenticated/);
assert.match(migration, /update public\.planned_session_player_roster roster[\s\S]*source_membership_id=coalesce[\s\S]*is_active_for_session=exists/,
  'una reincorporación reutiliza player_id y enlaza la pertenencia CTS activa sin duplicar');
assert.doesNotMatch(migration, /delete from public\.planned_session_player_(?:roster|availability)/,
  'la sincronización nunca borra snapshots, estados ni notas');
assert.ok((migration.match(/where r\.session_id=p_session_id and r\.is_active_for_session/g) || []).length >= 2,
  'la realización congela exclusivamente la plantilla activa revisada');
assert.match(verifier, /autorizaciones_transitorias_pendientes/);
assert.match(verifier, /filas_historicas_inactivas/);

console.log('planned session roster sync SQL audit passed');
