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
  const {default:Component,currentMethodologyCycle,predominantContent}=await server.ssrLoadModule('/src/components/MicrocycleMethodology.jsx');
  const render = (snapshot, rows=assignments) => renderToStaticMarkup(React.createElement(Component,{stats:snapshot,assignments:rows,catalog:{},ctsId:'cts'}));
  const html=render(stats);
  assert.match(html, /role="tab" aria-selected="true"[^>]*>Resumen general<\/button>/);
  assert.equal((html.match(/aria-label="Análisis metodológico"/g)||[]).length,1);
  for(const label of ['Tipologías','Fases','Momentos','Familias de objetivos','Objetivos específicos']) assert.equal((html.match(new RegExp('aria-label="Distribución: '+label+'"','g'))||[]).length,1,label);
  assert.equal((html.match(/Ver y corregir actividades/g)||[]).length,1);
  assert.match(html,/Mantenimientos/); assert.match(html,/Juegos posicionales/);
  assert.doesNotMatch(html,/NaN|undefined|Alcance de los gráficos/);
  const filtered=aggregateGroupTraining({sessions,slots,items,realizations:sessions.map(s=>({session_id:s.id}))},'cts',{from:'2026-12-02'});
  assert.doesNotMatch(render(filtered),/Mantenimientos/);
  assert.match(render(filtered),/Juegos posicionales/);
  assert.match(render(stats,{rows:new Map(assignments.rows).set('a0',{effective_selection:[],correction:[]})}), /0 clasificados/);
  assert.equal(currentMethodologyCycle([{date:'2026-12-21',mc:3}],'open','2026-12-22'),'3');
  assert.equal(currentMethodologyCycle([{date:'2026-12-21',mc:3}],'closed','2026-12-22'),null);
  assert.equal(currentMethodologyCycle([{date:'2026-12-21',mc:3},{date:'2026-12-22',mc:4}],'open','2026-12-22'),null);
  assert.equal(predominantContent([{count:2,label:'Coberturas'},{count:2,label:'Presión'},{count:1,label:'Apoyos'}]),'Coberturas · Presión');
  const parent=readFileSync(new URL('./GroupTrainingAnalysis.jsx',import.meta.url),'utf8');
  assert.equal((parent.match(/<MicrocycleMethodology\b/g)||[]).length,1);
  assert.doesNotMatch(parent,/<TaskTypesPanel|<DistributionDonut|<TrainingObjectivesAnalysis/);
} finally {await server.close();}
console.log('Panel metodológico: resumen inicial, filtros, correcciones, empates y render único correctos');
