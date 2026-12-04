import assert from 'node:assert/strict';
import { formatPlannedGroupDuration, groupPlannedSessions } from './plannedSessionGroups.js';

const groups = groupPlannedSessions([
  { id: 'old', session_date: '2026-11-01', starts_at: '10:00', mc_number: 1, total_minutes: 60 },
  { id: 'new', session_date: '2026-11-08', starts_at: '09:00', mc_number: 1, total_minutes: 45 },
  { id: 'other', session_date: '2026-11-07', starts_at: '18:00', mc_number: 2, total_minutes: 30 },
  { id: 'none', session_date: '2026-11-09', starts_at: '08:00', total_minutes: 15 },
]);
assert.deepEqual(groups.map((group) => group.key), ['none', 'mc:1', 'mc:2'],
  'los grupos se ordenan por la fecha más reciente');
assert.deepEqual(groups.find((group) => group.key === 'mc:1').sessions.map((row) => row.id), ['new', 'old']);
assert.equal(groups.find((group) => group.key === 'mc:1').totalMinutes, 105);
assert.equal(formatPlannedGroupDuration(125), '2 h 5 min');
assert.equal(formatPlannedGroupDuration(0), '0 min');
console.log('planned session groups tests passed');

