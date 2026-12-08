import assert from 'node:assert/strict';
import fs from 'node:fs';

const sql = fs.readFileSync(new URL('../supabase_player_availability.sql', import.meta.url), 'utf8');

for (const column of ['availability_status', 'suspension_matches_remaining', 'suspension_cycle_id', 'suspension_started_at']) {
  assert.ok(sql.includes(column), `migración incluye ${column}`);
}
assert.match(sql, /availability_status in \('available', 'injured', 'suspended', 'unavailable'\)/);
assert.match(sql, /suspension_matches_remaining >= 0/);
assert.match(sql, /unique \(jugador_id, partido_id, suspension_cycle_id\)/i, 'D/N/O: idempotencia por jugador, partido y ciclo');
assert.match(sql, /on conflict on constraint jugador_suspension_consumptions_unique_cycle_match do nothing/i, 'N/O: la carrera concurrente solo inserta una vez');
assert.match(sql, /for update/i, 'O: serializa las filas que modifica');
assert.match(sql, /gen_random_uuid\(\)/, 'L: cada sanción nueva genera ciclo');
assert.match(sql, /v_match_start > j\.suspension_started_at/, 'K: un partido anterior al inicio no descuenta');
assert.match(sql, /not in \('league', 'copa_rfef', 'playoff'\)/, 'E: whitelist oficial excluye friendly');
assert.match(sql, /'aplazado'.*'postponed'.*'suspendido'.*'suspended'/s, 'M: aplazado/suspendido excluido');
assert.match(sql, /'cancelado'.*'cancelled'.*'canceled'/s, 'M: cancelado excluido');
assert.match(sql, /when v_player\.suspension_matches_remaining - 1 = 0 then 'available'/, 'D: último partido da alta');
assert.match(sql, /revoke insert, update, delete.*authenticated, anon/i, 'auditoría no admite escritura directa');
assert.ok(!/alter table public\.jugadores\s+drop column/i.test(sql), 'migración no elimina columnas');
assert.ok(!/active_in_squad|partido_estadisticas_jugador\.injured/.test(sql), 'no reinterpreta pertenencia ni lesiones históricas');

const hardening = fs.readFileSync(new URL('../supabase_security_hardening_2a4.sql', import.meta.url), 'utf8');
const verifier = fs.readFileSync(new URL('../supabase_security_hardening_2a4_verify.sql', import.meta.url), 'utf8');
const auth = hardening.slice(hardening.indexOf('create function public.lock_availability_cts_2a4'),
  hardening.indexOf('create function public.lock_availability_roster_2a4'));
assert.match(auth, /auth\.uid\(\) is null or public\.can_write_club_team_season\(p_cts_id\) is not true/);
assert.match(auth, /v_season\.status is distinct from 'open'/);
assert.match(auth, /m\.user_id = auth\.uid\(\) and m\.is_active\s+and m\.role in \('owner', 'admin', 'staff'\)/);
assert.match(auth, /for share of s[\s\S]+for share of m[\s\S]+p\.club_team_season_id = p_cts_id for share of p/);
assert.match(auth, /v_actor\.role = 'staff'[\s\S]+if not found then[\s\S]+errcode = '42501'/);
const roster = hardening.slice(hardening.indexOf('create function public.lock_availability_roster_2a4'),
  hardening.indexOf('create function public.set_player_availability_v2'));
assert.match(roster, /j\.global_player_id = r\.player_id/);
assert.match(roster, /r\.club_team_season_id = p_cts_id\s+and r\.voided_at is null/);
assert.match(roster, /proof\.cts_id = c\.id and proof\.roster_id = r\.id and proof\.stage_id = stage\.id/);
assert.match(roster, /r\.joined_on is null and r\.left_on is null and not r\.has_departed/);
assert.match(roster, /r\.left_on > p_on or \(r\.left_on is null and not r\.has_departed\)/);
assert.match(roster, /other\.club_team_season_player_id = v_roster_id\s+and other\.jugador_id <> p_jugador_id/);
assert.match(hardening, /p_confirm_cancel_cycle_id is distinct from v_player\.suspension_cycle_id[\s\S]+errcode = 'PT409'/);
assert.match(hardening, /set_player_availability_v2\(\s*p_jugador_id, v_cts_id, p_availability_status/);
const consume = hardening.slice(hardening.indexOf('create or replace function public.consume_player_suspensions_for_match'),
  hardening.indexOf('create function public.guard_availability_columns_2a4'));
assert.match(consume, /can_write_match\(p_partido_id\) is not true[\s\S]+lock_availability_cts_2a4\(v_cts_id\)[\s\S]+for update of p/);
assert.match(consume, /r\.club_team_season_id = v_cts_id and r\.player_id = j\.global_player_id/);
assert.match(consume, /lock_availability_roster_2a4\(v_player\.id, v_cts_id, v_match\.date, true\) is null/);
assert.match(consume, /if v_player\.suspension_matches_remaining = 1 then\s+delete from public\.suspension_cycle_context_2a4/);
assert.match(hardening, /if v_player\.suspension_cycle_id is null then\s+insert into public\.suspension_cycle_context_2a4/);
assert.match(hardening, /create trigger invalidate_suspension_link_2a4 after update or delete/);
assert.match(hardening, /k\.convalidated and not k\.condeferrable/);
assert.match(consume, /v_match_start >= v_now/);
assert.match(consume, /lower\(btrim\(c\.competition_type\)\) = 'official'/);
assert.match(consume, /v_match_start > j\.suspension_started_at/);
assert.match(consume, /previous\.club_team_season_id is distinct from v_cts_id/);
assert.match(consume, /on conflict on constraint jugador_suspension_consumptions_unique_cycle_match do nothing/);
assert.match(consume, /if v_inserted_id is null then continue; end if/);
assert.match(consume, /when v_player\.suspension_matches_remaining = 1 then 'available'/);
assert.match(hardening, /as restrictive for select to public using \(public\.can_read_match\(partido_id\)\)/);
assert.match(hardening, /create trigger guard_availability_columns_2a4 after insert or update on public\.jugadores/);
assert.doesNotMatch(hardening, /errcode\s*=\s*'40001'/);
assert.match(hardening, /inventario distinto del auditado/);
assert.match(verifier, /begin read only;/i);
assert.match(verifier, /rolname|pg_get_userbyid/);
assert.match(verifier, /historial_solo_lectura/);

console.log('playerAvailability SQL audit passed');
