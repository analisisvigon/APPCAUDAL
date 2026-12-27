import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getMatchIncidents, parseIncidentMinute, validateMatchIncidents, getMatchDismissals } from './matchIncidents.js';
import { projectSubstitutionMinutes } from './matchSubstitutions.js';
import { buildKnownOnFieldPlayers } from './tacticalDispositionEditor.js';
import { buildTacticalMatchHistory } from './tacticalSnapshots.js';

assert.deepEqual(getMatchIncidents({ yellowCount: 2, red: true, injured: true }), { yellow1: null, yellow2: null, injury: null });
assert.deepEqual(getMatchIncidents({ red: true }), { red: null });
assert.deepEqual(getMatchIncidents({ incidentMinutes: {}, red: true }), {});
assert.equal(parseIncidentMinute('45+2').period, 1);
assert.equal(parseIncidentMinute('90+4').minute, 90);
assert.equal(parseIncidentMinute('105+1', 120).period, 3);
assert.equal(parseIncidentMinute('35+4', 70).period, 1);
assert.equal(parseIncidentMinute('45+0'), null);
assert.equal(parseIncidentMinute('46+1'), null);
assert.equal(parseIncidentMinute('91'), null);
assert.equal(parseIncidentMinute('45+2').order < parseIncidentMinute('46').order, true);
assert.ok(validateMatchIncidents({ yellow2: '65' }, 90));
assert.ok(validateMatchIncidents({ yellow1: '70', yellow2: '65' }, 90));
assert.ok(validateMatchIncidents({ yellow1: '15', yellow2: '65', red: '70' }, 90));
assert.equal(validateMatchIncidents({ yellow1: null, yellow2: '65', injury: '80' }, 90), '');
assert.equal(validateMatchIncidents({ injury: '45+2' }, 90), '');

const initialPlayers = Array.from({ length: 11 }, (_, i) => ({ playerId: 'p' + i, playerName: 'Player ' + i }));
const initialSlots = initialPlayers.map((p, slot) => ({ ...p, slot }));
const stats = {
  'Player 0': { jugadorId: 'p0', incidentMinutes: { yellow1: '20', yellow2: '65' } },
  Bench: { jugadorId: 'bench', incidentMinutes: { red: '40' } },
  Injured: { jugadorId: 'p1', incidentMinutes: { injury: '45+2' } },
};
const dismissals = getMatchDismissals(stats);
assert.equal(dismissals.length, 2);
const projection = projectSubstitutionMinutes({ initialPlayers, dismissals });
assert.equal(projection.valid, true);
assert.equal(projection.minutesByPlayer.p0, 65);
assert.equal(projection.minutesByPlayer.p1, 90);
assert.equal(projection.onFieldPlayerIds.length, 10);
assert.ok(projection.unavailablePlayerIds.includes('bench'));
const event = { id: 'change', minute: 70, eventOrder: 0, outgoingPlayerId: 'p0', incomingPlayerId: 'reserve' };
assert.equal(projectSubstitutionMinutes({ initialPlayers, events: [event], dismissals }).valid, false);
assert.equal(projectSubstitutionMinutes({ initialPlayers, events: [{ ...event, outgoingPlayerId: 'p1', incomingPlayerId: 'bench' }], dismissals }).valid, false);
const alreadySubstituted = projectSubstitutionMinutes({ initialPlayers, events: [{ ...event, minute: 60 }], dismissals });
assert.equal(alreadySubstituted.valid, true);
assert.equal(alreadySubstituted.minutesByPlayer.p0, 60);
assert.equal(alreadySubstituted.onFieldPlayerIds.length, 11);
const known = buildKnownOnFieldPlayers({ initialSlots, playerStats: stats, atMinute: 65 });
assert.equal(known.valid, true);
assert.equal(known.players.length, 10);
assert.ok(!known.players.some(p => p.playerId === 'p0'));
const history = buildTacticalMatchHistory({ initialSystem: '4-4-2', initialSlots, playerStats: stats });
assert.ok(history.intervals.some(interval => interval.fromMinute === 65 && !interval.isComplete));

// Exercise the actual timeline builder, including legacy records and the
// existing match event branches, with synthetic match data.
const app = readFileSync(new URL('../App.jsx', import.meta.url), 'utf8');
const part = (start, end) => app.slice(app.indexOf(start), app.indexOf(end, app.indexOf(start)));
const timeline = new Function(
  'MATCH_INCIDENT_TYPES', 'getMatchIncidents', 'parseIncidentMinute',
  `
  const selectedMatch={id:'match',isHome:true,systemEvents:[{id:'sys',minute:'45+3',period:'1ª parte',toSystem:'4-3-3'}],statsPlayerData:{
    A:{jugadorId:'p0',yellowCount:2,red:true,incidentMinutes:{yellow1:'45+2',yellow2:'65',injury:'90+4'}}, B:{jugadorId:'p1',red:true}
  }};
  const teams=[],findTeamByDisplayName=()=>null,dedupeRivalPlayers=()=>[],safeArray=value=>Array.isArray(value)?value:[],normalizePlayerIdentityName=value=>value;
  const getMatchCalendarGoalVideoUrl=()=>'',detectMatchVideoProvider=()=>null;
  const getMatchDurationMinutes=()=>90;
  const displayPlayerName=p=>p.name;
  const getStoredPlayerDisplayName=name=>name;
  const getStatsGoalEvents=()=>[{id:'g',minute:'45+1',half:'1ª parte',type:'Gol a favor'}];
  const getStatsSubstitutionEvents=()=>[{id:'sub',source:'canonical',minute:65,eventOrder:0,outPlayer:'C',inPlayer:'D'}];
  const sortSystemEventsChronologically=events=>events;
  const getSystemBeforeEvent=()=> '4-4-2';
  const getInitialMatchSystem=()=> '4-4-2';
  const getGoalOwnGoalLabel=()=> '';
  const getGoalScorerDisplayName=()=> 'C';
  const getReferencedPlayerDisplayName=(_,name)=>name;
  const formatGoalContextLine=()=> '';
  const getMatchEventMeta=key=>({label:key,category:key,tone:'',icon:'',badgeIcon:''});
  ${part('const parseMatchEventMinute =', 'const normalizeSupabaseSystemEvent =')}
  ${part('  const sortMatchEventsChronologically =', '  const formatGoalContextLine =')}
  ${part('  const attachScoreAfterGoalEvents =', '  const getEventsByPlayerName =')}
  return getStatsMatchEvents();
  `
)(
  (await import('./matchIncidents.js')).MATCH_INCIDENT_TYPES, getMatchIncidents, parseIncidentMinute
);
assert.deepEqual(timeline.map(event => event.id), [
  'goal-g', 'incident-p0-yellow1', 'system-sys', 'sub-sub', 'incident-p0-yellow2', 'incident-p0-injury', 'incident-p1-red',
]);
assert.equal(timeline.at(-1).minuteLabel, 'Sin minuto registrado');
assert.equal(timeline.filter(event=>event.playerId==='p0'&&event.key==='red_card').length,0);
console.log('Match incidents: legacy, stoppage time, chronology, dismissal, bench, injury, substitutions and tactical boundaries OK');
