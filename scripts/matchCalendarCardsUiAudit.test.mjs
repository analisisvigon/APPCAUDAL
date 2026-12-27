import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const calendarStart = app.indexOf('Calendario general');
const calendarEnd = app.indexOf(') : selectedMatch ? (', calendarStart);
const calendar = app.slice(calendarStart, calendarEnd);

assert.ok(calendarStart >= 0 && calendarEnd > calendarStart, 'localiza el calendario general');
assert.match(calendar, /className="grid items-start gap-4 xl:grid-cols-2"/, 'el grid no estira las tarjetas a la altura de la fila');
assert.match(calendar, /className={`relative self-start overflow-hidden/, 'cada tarjeta conserva su altura intrínseca');
assert.match(calendar, /played \? 'max-w-\[620px\]' : 'max-w-\[540px\]'/, 'el partido programado acerca los equipos al centro sin reducir escudos');
assert.match(calendar, /const scoreDisplay = getMatchScoreDisplay\(match\)/, 'el calendario usa el helper canónico y no confunde cero con marcador ausente');
assert.match(app, /getMatchScoreDisplay\(selectedMatch\)/, 'el detalle usa el mismo contrato de marcador que el calendario');
assert.doesNotMatch(calendar, /statusPresentation\.status === 'scheduled'[\s\S]*?\? 'VS'/, 'el calendario no convierte los futuros sin marcador en VS');
assert.match(app, /home_score: normalizeMatchScoreForStorage\(matchFormState\.homeScore\)/, 'el payload preserva el cero local');
assert.match(app, /away_score: normalizeMatchScoreForStorage\(matchFormState\.awayScore\)/, 'el payload preserva el cero visitante');
assert.match(app, /<legend[^>]*>Marcador oficial<\/legend>/, 'el formulario permite registrar un 0-0 oficial sin inventar eventos');
assert.match(calendar, />\s*Finalizado\s*</, 'el partido con marcador muestra el estado FINALIZADO');
assert.match(calendar, /formatMatchCalendarRound\(match\.round\)/, 'la jornada/ronda se presenta con etiqueta comprensible');
assert.match(calendar, /getMatchMdLabel\(\)[\s\S]*?rounded-full|rounded-full[\s\S]*?getMatchMdLabel\(\)/, 'MD se presenta como badge secundario');
assert.match(calendar, /match-card-\$\{match\.id\}/, 'cada tarjeta dispone de menú contextual propio');
assert.match(calendar, /<FloatingActionMenu[\s\S]*?>[\s\S]*?>Editar<[\s\S]*?>Eliminar</, 'el menú contextual conserva editar y eliminar');
assert.match(app, /createPortal\([\s\S]*?document\.body/, 'el menú se porta al body y no queda recortado por overflow');
assert.match(calendar, /max-h-72 overflow-y-auto overscroll-contain/, 'un timeline largo queda limitado verticalmente');
assert.match(calendar, /timelineExpanded \? 'Ver menos'/, 'el timeline puede expandirse y volver a contraerse');
assert.match(calendar, /\['PRE', 'ESTADÍSTICAS', 'POST', 'IMPRESIÓN'\]/, 'la navegación inferior permanece intacta');
assert.match(calendar, /grid-cols-\[54px_28px_minmax\(0,1fr\)\]/, 'el timeline mantiene ancho seguro en móvil');
assert.equal(calendar.includes('overflow-x-auto'), false, 'las tarjetas no introducen scroll horizontal');
assert.match(calendar, /getStatsMatchEvents\(match\)/, 'la tarjeta reutiliza la cronología de Estadísticas para su partido');
assert.match(app, /videoUrl: getMatchCalendarGoalVideoUrl\(event, detectMatchVideoProvider\)/, 'el constructor compartido conserva el clip validado');
assert.match(calendar, /Sin minuto registrado/);
assert.match(calendar, /Entra \{event.secondaryPlayerName\}/);
const loader = app.slice(app.indexOf('const loadPartidos ='), app.indexOf('const loadCompetitivePanelEvidence ='));
for (const table of ['partido_estadisticas_jugador', 'partido_alineacion_slots', 'partido_eventos_sustitucion', 'partido_snapshots_tacticos']) {
  assert.ok(loader.includes(`readMatchChildren("${table}"`), `El listado carga ${table}`);
}
assert.match(loader, /incidentMinutes: row.incident_minutes/);
assert.match(loader, /calendarTimelineLoaded: true/);
const readSource = loader.slice(loader.indexOf('const readMatchChildren ='), loader.indexOf('    const [goalsResponse'));
const calls = [];
const supabase = { from(table) {
  return {
    select() { return this; },
    in(column, ids) { assert.equal(column, 'partido_id'); this.ids = ids; return this; },
    order(column) { assert.equal(column, 'id'); return this; },
    async range(from, to) {
      calls.push({ table, ids: this.ids, from, to });
      return { data: Array.from({ length: 1001 }, (_, id) => ({ id })).slice(from, to + 1), error: null };
    },
  };
} };
const readEvidence = new Function('matchIds', 'supabase', readSource + '\nreturn readMatchChildren;')(['partido-autorizado'], supabase);
assert.equal((await readEvidence('partido_estadisticas_jugador')).data.length, 1001);
assert.deepEqual(calls.map(call => call.from), [0, 500, 1000]);
assert.ok(calls.every(call => call.ids[0] === 'partido-autorizado'));
assert.match(calendar, /title="Ver vídeo del gol"/, 'el acceso al vídeo tiene título accesible');
assert.match(calendar, /aria-label="Ver vídeo del gol"/, 'el acceso al vídeo tiene nombre accesible');
assert.match(calendar, /target="_blank"/, 'el vídeo se abre en otra pestaña');
assert.match(calendar, /rel="noopener noreferrer"/, 'el enlace externo aísla la nueva pestaña');
assert.doesNotMatch(calendar, /postVideoLink[\s\S]*?Ver vídeo del gol/, 'el timeline no confunde el vídeo general del partido con un clip de gol');

console.log('match calendar cards UI audit passed');
