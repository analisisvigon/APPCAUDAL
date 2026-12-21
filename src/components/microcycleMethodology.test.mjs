import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { aggregateGroupTraining } from '../utils/groupTrainingAnalysis.js';

const sessions = [1,2].map(mc => ({ id:`s${mc}`,club_team_season_id:'cts',session_date:`2026-12-0${mc}`,mc_number:mc }));
const slots = sessions.map(s => ({ id:`slot-${s.id}`, session_id:s.id, duration_minutes:20 }));
const items = slots.map((slot,i) => ({id:`a${i}`,slot_id:slot.id,session_id:slot.session_id,kind:'free',free_title:'Tarea observada',activity_minutes:20,statistical_classification:{task_type:i?'positional_games':'possession_games',game_phase:'offensive',game_moment:'build_up'}}));
const stats=aggregateGroupTraining({sessions,slots,items,realizations:sessions.map(s=>({session_id:s.id}))},'cts');
const assignments={rows:new Map([['a0',{effective_selection:[{id:'o',name:'Coberturas',family_id:'f',family_name:'Defensa'}]}],['a1',{effective_selection:[],correction:[]}]])};
const server=await createServer({configFile:false,esbuild:{jsx:'automatic'},server:{middlewareMode:true,hmr:false},appType:'custom'});
try {
  const {default:Component}=await server.ssrLoadModule('/src/components/MicrocycleMethodology.jsx');
  const html=renderToStaticMarkup(React.createElement(Component,{stats,assignments,catalog:{},ctsId:'cts'}));
  assert.match(html,/<option value="2" selected="">MC 2<\/option>/);
  for(const label of ['Perfil metodológico','Juegos posicionales','Mantenimientos','Tipologías','Fases y momentos','Objetivos y familias','Comparativa entre microciclos','0 clasificadas']) assert.ok(html.includes(label),label);
  assert.doesNotMatch(html,/NaN|undefined/);
  const sections = ['Perfil metodológico por microciclo', 'Tipologías', 'Fases y momentos', 'Objetivos y familias', 'Comparativa entre microciclos'];
  const assertSingle = markup => {
    assert.equal((markup.match(/aria-label="Análisis metodológico por microciclo"/g) || []).length, 1);
    for (const section of sections) assert.equal((markup.match(new RegExp('<summary[^>]*>' + section + '</summary>', 'g')) || []).length, 1, section);
  };
  assertSingle(html);
  const periodSlots = { periodTypes: React.createElement('span', null, 'Resumen tipos periodo'), periodPhases: React.createElement('span', null, 'Resumen fases periodo'), periodObjectives: React.createElement('span', null, 'Resumen objetivos periodo') };
  const render = (snapshot, scope, rows = assignments) => renderToStaticMarkup(React.createElement(Component, {stats:snapshot, assignments:rows, catalog:{}, ctsId:'cts', scope, ...periodSlots}));
  const period = render(stats, 'period');
  assertSingle(period);
  for (const label of ['Resumen tipos periodo', 'Resumen fases periodo', 'Resumen objetivos periodo']) {
    assert.equal(period.split(label).length - 1, 1);
    assert.doesNotMatch(render(stats, 'microcycle'), new RegExp(label));
  }
  const filtered = aggregateGroupTraining({sessions,slots:[],items:[],realizations:sessions.map(s=>({session_id:s.id}))},'cts',{mc:'1'});
  assertSingle(render(filtered, 'microcycle'));
  const empty = aggregateGroupTraining({sessions,slots,items,realizations:[]},'cts');
  assertSingle(render(empty, 'microcycle'));
  const corrected = aggregateGroupTraining({sessions,slots,items:items.map(item => item.id === 'a1' ? { ...item, classificationCorrection:{correction:{task_type:'attack_defense',game_phase:'defensive',game_moment:'high_block'}} } : item),realizations:sessions.map(s=>({session_id:s.id}))},'cts');
  assertSingle(render(corrected, 'microcycle'));
  assert.match(render(corrected, 'microcycle'), /Ataque-defensa/);
  assertSingle(render(stats, 'microcycle', {rows:new Map(assignments.rows).set('a0',{effective_selection:[],correction:[]})}));
  const parent = readFileSync(new URL('./GroupTrainingAnalysis.jsx', import.meta.url), 'utf8');
  assert.equal((parent.match(/<MicrocycleMethodology\b/g) || []).length, 1);
  assert.match(parent, /<MicrocycleMethodology[\s\S]*?periodTypes=\{<TaskTypesPanel[\s\S]*?periodObjectives=\{<TrainingObjectivesAnalysis[\s\S]*?periodPhases=\{/);
} finally {await server.close();}
console.log('Perfil metodológico: render y selección inicial correctos');
