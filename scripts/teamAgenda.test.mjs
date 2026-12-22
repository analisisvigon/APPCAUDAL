import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { agendaDays, agendaEventsOn, agendaMicrocycles, agendaSummary, agendaTime,
  buildAgendaEvents, normalizeAgendaDraft } from '../src/utils/teamAgenda.js';
import { agendaPrintHtml } from '../src/utils/teamAgendaPrint.js';
import { saveAgendaEvent, deleteAgendaEvent, loadAgendaSessions, loadAgendaExtras, checkAgendaWrite } from '../src/data/teamAgendaStore.js';
import { scopeCalendarMatches } from '../src/utils/teamCalendarContext.js';
import { agendaDatedWeeks, microcycleSegments } from '../src/utils/teamAgendaPresentation.js';

const context = { id: 'cts', starts_on: '2026-07-01', ends_on: '2027-06-30', team_name: 'Equipo demo', label: '2026/27' };
const payload = normalizeAgendaDraft({ type: 'travel', start_date: '2026-12-19', end_date: '2026-12-21' }, context);
assert.equal(payload.title, 'Viaje');
assert.equal(payload.start_time, null);
assert.equal(payload.end_time, null);
assert.throws(() => normalizeAgendaDraft({ ...payload, end_date: '2027-07-01' }, context), /intervalo/);
assert.throws(() => normalizeAgendaDraft({ ...payload, end_date: payload.start_date, start_time: '18:00', end_time: '16:00' }, context), /hora/);
assert.equal(normalizeAgendaDraft({ ...payload, all_day: true, start_time: '10:00' }, context).start_time, null);
const sessions = [
  { id: 's1', club_team_season_id: 'cts', session_date: '2026-12-19', starts_at: '10:00', planning_state: 'confirmed', session_number: 1, mc_number: 9, realized_at: '2026-12-19T13:00:00Z' },
  { id: 's2', club_team_season_id: 'cts', session_date: '2026-12-21', starts_at: '10:00', planning_state: 'confirmed', session_number: 2, mc_number: 9, morphology_pattern: 'MD-1' },
  { id: 's3', club_team_season_id: 'cts', session_date: '2026-12-21', planning_state: 'draft', mc_number: 9 },
];
const matches = [{ id: 'm1', club_team_season_id: 'cts', date: '2026-12-21', time: '10:00', opponent: 'Rival', competitionKey: 'league' },
  { id: 'm2', club_team_season_id: 'other', date: '2026-12-21', opponent: 'Otro CTS' }];
const extra = [{ ...payload, id: 'event-1' }, { ...payload, id: 'event-2', type: 'rest', start_date: '2026-12-20', end_date: '2026-12-20' }];
const events = buildAgendaEvents(sessions, scopeCalendarMatches(matches, context.id), [], [], extra);
const mc = agendaMicrocycles(sessions, context.id);
assert.deepEqual(mc.map(({ number, start, end }) => [number, start, end]), [[9, '2026-12-19', '2026-12-21']]);
assert.equal(agendaEventsOn(events, '2026-12-21').length, 4);
assert.equal(agendaEventsOn(events, '2026-12-18').length, 0);
assert.deepEqual(events.filter(e => e.source === 'training').map(e => e.type), ['realized', 'confirmed', 'draft']);
assert.equal(agendaTime(events.find(e => e.id === 'event-1'), '2026-12-20'), 'En curso');
assert.deepEqual(agendaSummary(events, mc, '2026-12-18', '2026-12-21').map(row => row[1]), [3, 1, 0, 1, 1]);
assert.equal(agendaDays('2026-12-31', '2027-01-02').length, 3);
const crossing = [{ number: 10, start: '2026-12-30', end: '2027-01-05', dates: ['2026-12-30','2027-01-05'] },
  { number: 11, start: '2027-01-06', end: '2027-01-08', dates: ['2027-01-06','2027-01-08'] }];
const weeks = agendaDatedWeeks(agendaDays('2026-12-30','2027-01-08'));
assert.deepEqual(weeks.map(week => microcycleSegments(week,crossing).map(s => [s.mc.number,s.first,s.last,s.tone,s.date])),
  [[[10,2,6,0,'2026-12-30']],[[10,0,1,0,'2027-01-05'],[11,2,4,1,'2027-01-06']]]);
assert.equal(microcycleSegments(weeks[1], [...crossing, { number: 12, start:'2027-01-05', end:'2027-01-07', dates:['2027-01-05'] }]).at(-1).lane,1);
for (const view of ['month', 'week', 'agenda']) {
  const html = agendaPrintHtml({ view, days: agendaDays('2026-12-18', '2026-12-21'), events, microcycles: mc, context, period: 'Prueba' });
  assert.match(html, /Equipo demo/);
  assert.match(html, /Hora pendiente/);
  assert.match(html, /MC 9/);
  assert.doesNotMatch(html, /<button|<input/);
  assert.match(html, view === 'agenda' ? /A4 portrait/ : /A4 landscape/);
}
const rpc = [];
const client = { rpc: async (name, args) => { rpc.push({ name, args }); return { data: { id: args.p_id } }; } };
await saveAgendaEvent(client, context, { ...payload, creationId: 'new-id' });
await saveAgendaEvent(client, context, { ...payload, id: 'new-id', revision: 1 });
await deleteAgendaEvent(client, context, { id: 'new-id', revision: 2 });
assert.deepEqual(rpc.map(r => [r.args.p_cts_id, r.args.p_id, r.args.p_expected_revision]), [['cts', 'new-id', 0], ['cts', 'new-id', 1], ['cts', 'new-id', 2]]);
const readCalls = [];
const readClient = {
  rpc: async (name, args) => {
    readCalls.push([name, args]);
    return { data: true };
  },
  from(table) {
    const query = {
      select() { return query; },
      eq(field,value) { assert.equal(field,'club_team_season_id'); assert.equal(value,context.id); return query; },
      order() { return query; },
      limit() { return Promise.resolve({ data: [] }); },
      range() { return Promise.resolve({ data: table === 'planned_training_sessions' ? sessions : extra }); },
      in(field,ids) { assert.equal(field,'session_id'); assert.equal(ids.length,3); return Promise.resolve({ data: [{ session_id:'s1',realized_at:'2026-12-19T13:00:00Z' }] }); },
    };
    readCalls.push([table]);
    return query;
  },
};
const loaded = await loadAgendaSessions(readClient, context.id);
assert.equal(loaded.realizationVerified,true);
assert.equal(loaded.sessions[0].realized_at,'2026-12-19T13:00:00Z');
assert.equal(loaded.sessions[1].realized_at,undefined);
assert.equal((await loadAgendaExtras(readClient,context.id)).length,2);
assert.equal(await checkAgendaWrite(readClient,{ ...context,status:'closed' }),false);
assert.equal(await checkAgendaWrite(readClient,{ ...context,status:'open' }),true);
assert.ok(!readCalls.some(([name])=>name.includes('reconcile')||name.includes('external')));
const sql = readFileSync(new URL('../supabase_team_calendar_events_v1_MANUAL.sql', import.meta.url), 'utf8');
assert.match(sql, /enable row level security/i);
assert.match(sql, /can_read_club_team_season\(club_team_season_id\)/);
assert.match(sql, /can_write_club_team_season\(p_cts_id\)/);
assert.match(sql, /e\.revision=p_expected_revision/);
assert.doesNotMatch(sql, /grant (insert|update|delete|all) on public\.team_calendar_events/i);
assert.doesNotMatch(sql, /grant .* to (public|anon);/i);
console.log('Agenda: tipos, intervalo, concurrencia, MC, resumen, impresión y contrato SQL OK.');
