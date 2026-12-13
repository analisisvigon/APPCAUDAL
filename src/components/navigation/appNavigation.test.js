import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { STAFF_NAV_GROUPS, STAFF_NAV_TABS, isLocalVideoLabEnvironment } from './appNavigation.js';

assert.equal(isLocalVideoLabEnvironment({ dev: true, hostname: 'localhost' }), true);
assert.equal(isLocalVideoLabEnvironment({ dev: true, hostname: '127.0.0.1' }), true);
assert.equal(isLocalVideoLabEnvironment({ dev: false, hostname: 'localhost' }), false);
assert.equal(isLocalVideoLabEnvironment({ dev: true, hostname: 'nexoclub.example' }), false);

assert.deepEqual(STAFF_NAV_GROUPS.map((group) => [group.title, group.items.map((item) => item.name)]), [
  ['PRINCIPAL', ['Inicio']],
  ['EQUIPO', ['Plantilla']],
  ['PLANIFICACIÓN', ['Calendario', 'Microciclos', 'Sesiones', 'Tareas']],
  ['COMPETICIÓN', ['Equipos', 'Perfiles', 'Partidos', 'Biblioteca']],
  ['ANÁLISIS', ['Rendimiento', 'Análisis Grupal', 'Registro Delegado']],
  ['GESTIÓN', ['Fisio', 'Multas']],
]);
assert.equal(STAFF_NAV_TABS.length, 15);
assert.equal(STAFF_NAV_GROUPS.flatMap(group => group.items).find(item => item.name === 'Biblioteca').label, 'Laboratorio ABP');
assert.equal(new Set(STAFF_NAV_TABS).size, 15);
assert.ok(STAFF_NAV_GROUPS.every((group) => group.items.every((item) => item.icon)));
const app = readFileSync(new URL('../../App.jsx', import.meta.url), 'utf8');
const handler = app.slice(app.indexOf('const goToTab ='), app.indexOf('const splashScreen =', app.indexOf('const goToTab =')));
for (const [tab, dirty] of [['Sesiones', 'plannedSessionsDirty'], ['Microciclos', 'microcyclesDirty'], ['Tareas', 'trainingTasksDirty']]) {
  const actions = [];
  let accept = false;
  const goToTab = runInNewContext(`${handler}\ngoToTab`, {
    activeTab: tab, [dirty]: true,
    window: { confirm: () => { actions.push('confirm'); return accept; } },
    requestMatchPlanNavigation: ({ execute }) => execute(),
    setCalendarSessionTarget: () => {}, setIsMobileSidebarOpen: () => {},
    setActiveTab: (name) => actions.push(name),
  });
  goToTab('Partidos', () => actions.push('Abrir PRE'));
  assert.deepEqual(actions, ['confirm'], `Cancelar conserva el editor de ${tab}`);
  accept = true;
  goToTab('Partidos', () => actions.push('Abrir PRE'));
  assert.deepEqual(actions, ['confirm', 'confirm', 'Partidos', 'Abrir PRE']);
}
assert.match(app, /onOpenSession=\{\(target\) => goToTab\('Sesiones'/);
assert.doesNotMatch(app, /onClick=\{\(\) => setActiveTab\(item\.tab\)\}/);
console.log('appNavigation: OK');
