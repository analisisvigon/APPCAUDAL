import assert from 'node:assert/strict';
import { createInitialSquad, editInitialSquad, initialSquadRows, initialSquadSnapshot, initialSquadVersion, validateInitialSquadSubstitutionContinuity } from './initialMatchSquad.js';
import { calculateStatsCallupCounts } from './statsCallup.js';
import { applyMatchSquadSnapshotModel } from './statsSquadSnapshot.js';
import { getOfficialPlayedMatches, buildOfficialPlayerTotals } from './competitivePanel.js';
import { buildCompletedStatsMinutesUpdates } from './statsWorkingMinutes.js';
import { readFileSync } from 'node:fs';

const players = Array.from({length: 25}, (_, i) => ({
  id: `00000000-0000-4000-8000-${String(i+1).padStart(12,'0')}`,
  name: i === 1 ? 'Madi' : `Jugador ${i+1}`, number:i+1,
}));
const match = {
  id:'demo', statsLineup: players.slice(0,11).map(p=>p.name),
  lineupSlots:{stats:players.slice(0,11).map((p,slot)=>({slot,jugadorId:p.id,playerName:p.name}))},
  statsCalledPlayers:players.slice(0,21).map(p=>p.name),
  statsCalledPlayerIds:Object.fromEntries(players.slice(0,21).map(p=>[p.name,p.id])),
  statsPlayerData:{Madi:{role:'Suplente',minutes:''}},
};
let state = createInitialSquad({match,players});
const counts = () => calculateStatsCallupCounts(initialSquadRows(state));
const role = p => initialSquadRows(state).find(row=>row.player.id===p.id).status;
const invariant = () => {
  const keys=state.lineup.filter(Boolean).map(p=>p.playerId);
  assert.equal(keys.length,new Set(keys).size);
  assert.equal(initialSquadRows(state).length,25);
  assert.equal(counts().starters,keys.length);
  assert.equal(counts().called,counts().starters+counts().substitutes);
};
assert.deepEqual(counts(),{called:21,starters:11,substitutes:10,outside:4,total:25});
assert.equal(role(players[1]),'Titular','el rol persistido de suplente no contradice el slot real');
state=editInitialSquad(state,players[1],'Suplente');invariant();
assert.equal(state.lineup[1],null);assert.equal(role(players[1]),'Suplente');
assert.throws(()=>initialSquadSnapshot(state,match.id,'4-4-2'),/11 titulares/);
state=editInitialSquad(state,players[11],'Titular',1);invariant();
state=editInitialSquad(state,players[12],'Titular',2);invariant();
assert.equal(role(players[2]),'Suplente');
state=editInitialSquad(state,players[0],'Titular',3);invariant();
assert.equal(state.lineup[0].playerId,players[3].id);
state=editInitialSquad(state,players[0],'Titular',4);invariant();
state=editInitialSquad(state,players[2],'Fuera');invariant();
state=editInitialSquad(state,players[23],'Suplente');invariant();
assert.deepEqual(counts(),{called:21,starters:11,substitutes:10,outside:4,total:25});
const snapshot=initialSquadSnapshot(state,match.id,'4-3-3');
assert.equal(snapshot.p_stats_system,'4-3-3');
assert.equal(snapshot.p_slots.length,11);
assert.ok(snapshot.p_slots.every(p=>p.jugador_id));
assert.ok(snapshot.p_squad.every(p=>!('minutes'in p)&&!('goals'in p)&&!('assists'in p)));
const qaState=createInitialSquad({
  players,
  lineup:players.slice(0,11).map((player,slot)=>({...player,slot})),
  called:players.slice(0,20),
});
assert.deepEqual(calculateStatsCallupCounts(initialSquadRows(qaState)),{called:20,starters:11,substitutes:9,outside:5,total:25});
const qaEvent={
  id:'qa-sub-65',minute:65,eventOrder:0,
  outgoingPlayer:{playerId:players[0].id,playerName:players[0].name},
  incomingPlayer:{playerId:players[11].id,playerName:players[11].name},
};
assert.equal(validateInitialSquadSubstitutionContinuity({state:qaState,events:[qaEvent],duration:90}).valid,true,
  'el once propuesto conserva la validez del cambio de un titular por un suplente');
const incompatibleInitial=editInitialSquad(qaState,players[11],'Titular',0);
assert.equal(validateInitialSquadSubstitutionContinuity({state:incompatibleInitial,events:[qaEvent],duration:90}).valid,false,
  'corregir el XI no puede dejar un cambio posterior sin jugador saliente en el campo');
assert.equal(initialSquadSnapshot(qaState,match.id,'4-2-3-1').p_stats_system,'4-2-3-1');
assert.equal(initialSquadSnapshot(qaState,match.id,'4-4-2').p_stats_system,'4-4-2',
  'cambiar el sistema inicial conserva el mismo modelo de 11 titulares y 9 suplentes');
const saved=applyMatchSquadSnapshotModel({slots:[],callups:[],stats:[],events:[]},snapshot);
assert.equal(saved.stats.every(row=>!Number(row.minutes||0)),true);
assert.deepEqual(saved.events,[]);
const plannedMatch = { ...match, date:'2027-01-03', status:'Previa', competitionKey:'league',
  statsLineup:snapshot.p_slots.map(slot=>slot.player_name) };
const totals=buildOfficialPlayerTotals(getOfficialPlayedMatches([plannedMatch],[],new Date('2026-12-23T12:00:00')),players);
assert.ok(totals.rows.every(row=>row.starts===0&&row.minutes===0&&row.goals===0&&row.assists===0));
assert.deepEqual(buildCompletedStatsMinutesUpdates({match:plannedMatch,lineup:plannedMatch.statsLineup,matchCompleted:false}),[]);
const restored=createInitialSquad({players,match:{
  lineupSlots:{stats:snapshot.p_slots},statsCalledPlayers:saved.callups.map(p=>p.player_name),
  statsCalledPlayerIds:Object.fromEntries(saved.callups.map(p=>[p.player_name,p.jugador_id])),
}});
assert.equal(initialSquadVersion(restored),initialSquadVersion(state));
const duplicated=createInitialSquad({players,match:{...match,lineupSlots:{stats:[...match.lineupSlots.stats,{slot:10,jugadorId:players[1].id,playerName:'Madi antiguo'}]}}});
assert.ok(duplicated.warnings.length);
assert.equal(duplicated.lineup.filter(Boolean).length,11);
assert.equal(match.lineupSlots.stats.length,11,'no se reescriben los datos de entrada');
const renamed=createInitialSquad({players,match:{...match,lineupSlots:{stats:match.lineupSlots.stats.map(s=>s.slot===1?{...s,playerName:'Madi antiguo'}:s)},statsCalledPlayers:[...match.statsCalledPlayers,'Madi antiguo'],statsCalledPlayerIds:{...match.statsCalledPlayerIds,'Madi antiguo':players[1].id}}});
assert.deepEqual(calculateStatsCallupCounts(initialSquadRows(renamed)),{called:21,starters:11,substitutes:10,outside:4,total:25});
const app=readFileSync(new URL('../App.jsx',import.meta.url),'utf8');
assert.match(app,/isPreparingInitialSquad\(selectedMatch\).*renderCompleteStatsView\(true\)/);
assert.match(app,/initialSquadRows\(tacticalDispositionEditor.initialSquad\)/);
assert.match(app,/saveStatsPlayerRole\(player, event.target.value\)/);
const save=app.slice(app.indexOf('const saveTacticalDispositionEditor'));
assert.match(save,/save_match_squad_lineup_atomic/);
assert.match(save,/save_match_tactical_snapshot/);
assert.match(save,/validateInitialSquadSubstitutionContinuity/);
assert.doesNotMatch(app,/postSubstitutionMatchId|Abre POST para registrar sustituciones/);
console.log('XI inicial: 11+9, identidades, roles exclusivos, continuidad de sustituciones y persistencia simulada OK.');
