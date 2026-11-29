import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase_sessions_roster_distribution_fix_v1.sql', import.meta.url), 'utf8');
const verifier = readFileSync(new URL('../supabase_sessions_roster_distribution_fix_v1_verify.sql', import.meta.url), 'utf8');
const diagnostic = readFileSync(new URL('../supabase_sessions_roster_distribution_fix_v1_diagnostic.sql', import.meta.url), 'utf8');

for (const marker of [
  'planned_session_04b_lock(p_session_id,p_expected_revision)',
  'roster_row.is_active_for_session',
  'roster_row.specific_position_key_snapshot',
  'Jugador inactivo, ajeno o duplicado',
  'save_distributions_05_active_roster',
  'public.planned_session_delete_contract_v1() is not true',
  "notify pgrst,'reload schema'",
]) assert.ok(migration.includes(marker), `falta el control SQL: ${marker}`);

assert.match(migration, /jsonb_array_length\(p_player_layout\)<>v_roster_count/);
assert.match(migration, /where roster_row\.session_id=p_session_id[\s\S]*and roster_row\.is_active_for_session/);
assert.match(migration, /revoke all on function public\.save_planned_session_distributions_05[\s\S]*grant execute[\s\S]*to authenticated/);
assert.doesNotMatch(migration, /delete from public\.planned_session_player_(?:roster|availability)/,
  'la corrección no borra roster, disponibilidades ni notas');
assert.doesNotMatch(migration, /alter table public\.planned_session_player_roster/,
  'la corrección no cambia el esquema ya instalado');
assert.match(verifier, /layout_coincide_con_activos/);
assert.match(verifier, /eliminacion_sesiones_compatible/);
assert.match(diagnostic, /ACTIVO_FALTA_LAYOUT/);
assert.match(diagnostic, /INACTIVO_EN_LAYOUT/);
assert.doesNotMatch(diagnostic, /\b(?:insert|update|delete|alter|drop|truncate|create)\b/i,
  'el diagnóstico debe ser estrictamente de solo lectura');

console.log('planned session roster/distribution SQL audit passed');
