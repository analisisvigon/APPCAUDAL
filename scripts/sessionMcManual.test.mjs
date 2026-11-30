import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { savePlannedSessionMcV4 } from '../src/data/plannedSessionsStore.js';
import { assignedMicrocycles } from '../src/utils/microcycleIdentity.js';
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const frontend = read('src/components/training/PlannedSessionsSection.jsx');
assert.doesNotMatch(frontend, /mcWeekIssue|movingAssignedWeek|MC de la nueva semana/);
const calendar = read('src/components/calendar/TeamCalendarSection.jsx');
assert.doesNotMatch(calendar, /event\.mcNumber === currentMicrocycle\.number/);
const migration = read('supabase_sessions_mc_manual_v5.sql');
const installedBody = migration.split('returns trigger language plpgsql security definer set search_path=pg_catalog as $fn$')[1].split('$fn$')[0];
assert.match(installedBody, /mc_number<1 or new.mc_number>9999/);
assert.doesNotMatch(installedBody, /date_trunc|v_monday|planned_training_sessions/);
assert.doesNotMatch(migration, /disable trigger|disable row level|drop trigger|cascade/i);
assert.match(migration, /is distinct from \$rpc\$/);
assert.match(migration, /b\.assignments is distinct from/);

const stored = [
  { id: 'historical', club_team_season_id: 'cts', session_date: '2026-11-26', mc_number: 1 },
  { id: 'sunday', club_team_season_id: 'cts', session_date: '2026-11-29', mc_number: null },
  { id: 'monday', club_team_season_id: 'cts', session_date: '2026-11-30', mc_number: null },
  { id: 'december', club_team_season_id: 'cts', session_date: '2026-12-01', mc_number: null },
];
const before = JSON.stringify(stored[0]);
const client = { async rpc(name, args) {
  assert.equal(name, 'save_planned_session_mc_v4');
  assert.equal(args.p_expected_revision, 3);
  stored.find(row => row.id === args.p_session_id).mc_number = args.p_mc_number;
  return { data: 4, error: null };
} };
await savePlannedSessionMcV4(client, 'sunday', 3, 1);
await savePlannedSessionMcV4(client, 'monday', 3, 1);
await savePlannedSessionMcV4(client, 'december', 3, 2);
const weeks = assignedMicrocycles(stored, 'cts', { starts_on: '2026-07-01', ends_on: '2027-06-30' });
assert.deepEqual(weeks.map(week => week.numbers), [[1], [1,2]]);
await savePlannedSessionMcV4(client, 'monday', 3, null);
assert.equal(stored[2].mc_number, null);
assert.equal(JSON.stringify(stored[0]), before);
await assert.rejects(savePlannedSessionMcV4(client, 'sunday', 3, -1));
for (const code of ['42501','40001']) {
  await assert.rejects(savePlannedSessionMcV4({ rpc: async () => ({ error: { code } }) }, 'sunday', 3, 1),
    error => error.code === code);
}
console.log('manual MC regression passed (simulated RPC, SQL not executed)');
