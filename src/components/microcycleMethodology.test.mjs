import assert from 'node:assert/strict';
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
} finally {await server.close();}
console.log('Perfil metodológico: render y selección inicial correctos');
