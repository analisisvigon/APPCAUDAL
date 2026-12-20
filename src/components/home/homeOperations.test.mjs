import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { loadHomeOperations } from '../../data/homeOperationsStore.js';

const now = new Date(2026, 11, 12, 9);
const row = { id: 'next', session_date: '2026-12-13', starts_at: '10:00:00', session_number: 4, mc_number: 2 };
const context = { id: 'team-season-a', teamId: 'team-a', clubId: 'club', seasonStatus: 'open' };
const calls = [];
function clientFor(scope) {
  return { from(table) {
    const call = { table, filters: [] };
    calls.push(call);
    const query = {
      select(columns, options) { Object.assign(call, { columns, options }); return query; },
      then(resolve) {
        const isCurrent = call.filters.some(([, field, value]) => String(field).endsWith('club_team_season_id') && value === scope.id);
        let response = { data: [], count: null };
        if (table === 'planned_training_sessions' && isCurrent && scope.seasonStatus === 'open') {
          if (call.columns === 'mc_number,session_date') response.data = [{ mc_number: 2, session_date: '2026-12-11' }];
          else if (call.filters.some(([op]) => op === 'or')) response.data = [row];
          else response.data = [{ ...row, created_at: now.toISOString() }];
        } else if (table === 'planned_session_realizations' && isCurrent) {
          if (call.options?.head) response.count = 3;
          else if (call.filters.some(([, field]) => String(field).endsWith('.mc_number'))) {
            response.data = [{ planned_training_sessions: { planned_session_slots: [{ duration_minutes: 50 }, { duration_minutes: 20 }] } }];
          } else response.data = [{ realized_at: now.toISOString(), planned_training_sessions: { ...row, id: 'done' } }];
        } else if (table === 'planned_session_slots') response.data = [{ duration_minutes: 45 }];
        else if (table === 'planned_session_items') response.count = 2;
        else if (table === 'planned_session_player_roster') response.data = [{ player_id: 'p' }, { player_id: 'inactive', is_active_for_session: false }];
        else if (table === 'planned_session_player_availability') response.data = [{ player_id: 'p', status: 'available' }, { player_id: 'inactive', status: 'available' }];
        else if (table === 'training_tasks') response.data = [{ id: 'task', name: 'Rondo', created_at: now.toISOString() }];
        return Promise.resolve(resolve(response));
      },
    };
    for (const method of ['eq', 'is', 'gte', 'lte', 'not', 'or', 'order', 'limit', 'range']) {
      query[method] = (...args) => { call.filters.push([method, ...args]); return query; };
    }
    return query;
  } };
}
const data = await loadHomeOperations(clientFor(context), context, now);
assert.deepEqual(data.next, { ...row, minutes: 45, tasks: 2, available: 1 });
assert.equal(data.realizedCount, 3);
assert.deepEqual(data.cycle, { count: 1, minutes: 70 });
assert.equal(data.microcycleDate, '2026-12-11');
assert.deepEqual(data.events.map(({ type }) => type), ['Sesión planificada', 'Sesión realizada', 'Tarea creada']);
assert.ok(calls.filter(({ table }) => table === 'planned_training_sessions').every(({ filters }) =>
  filters.some(([op, key, value]) => op === 'eq' && key === 'club_team_season_id' && value === context.id)));
assert.ok(calls.find(({ table }) => table === 'training_tasks').filters.some(([, key, value]) => key === 'training_task_library_links.team_id' && value === context.teamId));
calls.length = 0;
const closed = { ...context, id: 'historical', seasonStatus: 'closed' };
const history = await loadHomeOperations(clientFor(closed), closed, now);
assert.equal(history.next, null);
assert.equal(history.realizedCount, 3);
assert.ok(calls.every(({ filters }) => filters.every(([, key, value]) => !String(key).endsWith('club_team_season_id') || value === closed.id)));
assert.ok(calls.every(({ table }) => !['training_tasks', 'planned_session_slots', 'planned_session_player_roster'].includes(table)));

const vite = await createServer({ configFile: false, esbuild: { jsx: 'automatic' }, server: { middlewareMode: true }, appType: 'custom' });
try {
  const { HomeOperationsView, HomeQuickLinks, HomeNextMatchCard, homeMatchCountdown, homeTeamCategory } = await vite.ssrLoadModule('/src/components/home/HomeOperations.jsx');
  assert.equal(homeTeamCategory('Deportivo Norte', 'DEPORTIVO NORTE SUB-23'), 'SUB-23');
  assert.equal(homeTeamCategory('A.C. Norte', 'A.C. Norte - Juvenil'), 'Juvenil');
  assert.equal(homeTeamCategory('Norte', 'Norteño B'), 'Norteño B');
  assert.equal(homeMatchCountdown('2026-12-12', now), 'Hoy');
  assert.equal(homeMatchCountdown('2026-12-13', now), 'Mañana');
  assert.equal(homeMatchCountdown('2026-12-15', now), 'En 3 días');
  assert.equal(homeMatchCountdown('2026-12-11', now), '');
  assert.equal(homeMatchCountdown('', now), '');
  const noop = () => {};
  const match = { opponent: 'Rival Norte', opponentCrest: '/rival.png', date: '2026-12-15', time: '18:30:00', round: '12', stadium: 'Campo Norte' };
  const preview = (isHome, fields = match) => renderToStaticMarkup(React.createElement(HomeNextMatchCard, {
    match: { ...fields, isHome }, ownName: 'Club propio', ownCrest: '/own.png', competition: fields === match ? 'Liga' : '',
    Logo: ({ src, teamName }) => React.createElement('span', { 'data-crest': src }, teamName), onOpen: noop,
  }));
  const local = preview(true), away = preview(false);
  assert.ok(local.indexOf('Club propio') < local.indexOf('VS') && local.indexOf('VS') < local.indexOf('Rival Norte'));
  assert.ok(away.indexOf('Rival Norte') < away.indexOf('VS') && away.indexOf('VS') < away.indexOf('Club propio'));
  for (const label of ['Próximo partido', 'Jornada 12', 'Campo Norte', '18:30', 'Liga', 'Abrir PRE', '/own.png', '/rival.png']) assert.ok(local.includes(label), label);
  assert.match(away, /Nuestro equipo · Visitante/);
  assert.doesNotMatch(preview(true, { opponent: 'Rival' }), /Jornada|Campo Norte|18:30|Invalid Date/);
  const render = (props) => renderToStaticMarkup(React.createElement(HomeOperationsView, {
    seasonStatus: 'open', matches: [], current: { data }, onSession: noop,
    quickLinks: React.createElement('span', null, 'Accesos rápidos'), ...props,
  }));
  const training = render({});
  assert.match(training, /Preparar entrenamiento/);
  assert.match(training, /Disponibles registrados<\/dt><dd[^>]*>1<\/dd>/);
  assert.match(render({ current: { data: { ...data, next: { ...data.next, available: 0 } } } }), /Disponibles registrados<\/dt><dd[^>]*>0<\/dd>/);
  assert.match(render({ onMicrocycle: noop }), /Ver semana del MC 2/);
  assert.doesNotMatch(training, /Próxima sesión/);
  const shortcuts = renderToStaticMarkup(React.createElement(HomeQuickLinks, { onNavigate: noop }));
  assert.deepEqual([...shortcuts.matchAll(/<strong[^>]*>([^<]+)<\/strong>/g)].map(([, title]) => title),
    ['Plantilla', 'Calendario', 'Sesiones', 'Competición', 'Rendimiento', 'Análisis Grupal']);
  assert.ok(training.indexOf('Accesos rápidos') < training.indexOf('Actividad reciente'));
  assert.doesNotMatch(training, /No hay ningún partido/);
  assert.doesNotMatch(render({ matchCard: 'Partido previsto' }), /Preparar entrenamiento/);
  assert.match(render({ matchCard: 'Partido previsto' }), /Seguimiento de entrenamientos/);
  assert.doesNotMatch(render({ leagueCard: 'Resultados de Liga' }), /Seguimiento de entrenamientos/);
  const empty = { data: { events: [], realizedCount: 0 } };
  assert.match(render({ current: empty, onCreateSession: noop, onCreateMatch: noop }), /Crear sesión/);
  assert.doesNotMatch(render({ current: { data: history }, seasonStatus: 'closed', onCreateSession: noop,
    onCreateMatch: noop }), /Crear sesión|Programar partido/);
  const missing = render({ current: { data: { ...data, next: { ...row, available: null, tasks: null, minutes: null } } } });
  assert.match(missing, /Pendiente de registrar/);
  assert.doesNotMatch(missing, /min previstos|Disponibles registrados<\/dt><dd[^>]*>0<\/dd>/);
} finally {
  await vite.close();
}
console.log('Inicio: consultas CTS, métricas y escenarios de render correctos');
