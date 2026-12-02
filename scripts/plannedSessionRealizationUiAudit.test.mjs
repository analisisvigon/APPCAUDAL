import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const editor = await readFile(path.join(root, 'src/components/training/PlannedSessionsSection.jsx'), 'utf8');
const app = await readFile(path.join(root, 'src/App.jsx'), 'utf8');
const summary = await readFile(path.join(root, 'src/components/player/PlayerRealizedTrainingSummary.jsx'), 'utf8');
const availabilitySummary = await readFile(path.join(root, 'src/components/player/PlayerSessionAvailabilitySummary.jsx'), 'utf8');

assert.match(editor, /Confirmar sesión realizada/);
assert.match(editor, /¿Confirmas que el entrenamiento se celebró y que revisaste la lista completa\?/);
assert.match(editor, /Disponibles? por defecto/);
assert.match(editor, /selected\.status !== 'open'/);
assert.match(editor, /editor\.session_date > localToday/);
assert.match(editor, /editor\.cancelled_at \|\| editor\.retired_at/);
assert.match(editor, /estructura de ciclo de vida/);
assert.match(editor, /savePlannedAvailability\(client, editor\.id, editor\.revision, changes\)/);
assert.match(editor, /Disponibilidad guardada y recargada desde el servidor\.[\s\S]{0,120}planned-session-data-changed/,
  'corregir un estado invalida el resumen del jugador');
assert.match(editor, /Sesión marcada como realizada\.[\s\S]{0,250}planned-session-data-changed/,
  'realizar una sesión invalida el resumen del jugador');
assert.match(editor, /reactivada y verificada en el servidor\.[\s\S]{0,100}planned-session-data-changed/,
  'reactivar una sesión vuelve a cargar los resúmenes');
assert.match(editor, /Reintentar lectura/);
assert.match(editor, /confirmAndLoadPlannedSessionRealization/);
assert.match(editor, /summarizeSessionRealizedPlayers\(currentRealization\.players\)/);
assert.doesNotMatch(editor, /summarizePlayerRealizedTraining\(currentRealization\.players/);
assert.match(app, /PlannedSessionsErrorBoundary/);
assert.match(app, /Volver a cargar Sesiones/);

assert.doesNotMatch(app, /PlayerSessionAvailabilitySummary|loadPlayerSessionAvailability|playerSessionAvailability(?:Refresh|Loading|Error)/,
  'la ficha individual no renderiza ni consulta el bloque de disponibilidad planificada');
assert.match(app, /PlayerRealizedTrainingSummary/);
assert.match(app, /addEventListener\('planned-session-data-changed', refreshRealizedTraining\)/,
  'confirmar, corregir o cambiar el ciclo de vida invalida las estadísticas de realización');
assert.match(app, /getLocalSessionDateKey\(\)/,
  'el resumen de realización usa una clave de fecha local, sin conversión UTC');
assert.match(app, /loadPlayerRealizedTrainingStats/);
assert.match(app, /rosterAccess\.context\?\.id/);
assert.match(app, /resolvePlannedSessionPlayerId\(selectedPlayerProfile\)/);
assert.match(app, /loadPlayerRealizedTrainingStats\([\s\S]*selectedPlannedSessionPlayerId/);
assert.doesNotMatch(app, /loadPlayerRealizedTrainingStats\([\s\S]{0,120}selectedPlayerProfile\.id/);
assert.match(app, /no tiene una identidad global válida para consultar sus entrenamientos realizados/);
assert.match(summary, /Participación en entrenamientos/);
assert.match(summary, /Balance de la temporada seleccionada · Sesiones realizadas y registradas/);
assert.match(summary, /Sesiones registradas/);
assert.match(summary, /Sesiones participadas/);
assert.match(summary, /Entrenamiento normal/);
assert.match(summary, /estructura de ciclo de vida/);
assert.match(summary, /Trabajo adaptado/);
assert.match(summary, /Convocado con el primer equipo/);
assert.match(summary, /Participación/);
assert.match(summary, /summary\.completed/);
assert.match(summary, /states\.map\(\(state\) =>/);
assert.match(summary, /La participación incluye el entrenamiento normal y el trabajo adaptado\./);
assert.match(availabilitySummary, /Disponibilidad planificada en sesiones confirmadas hasta hoy/);
assert.match(availabilitySummary, /no confirma que la sesión se haya realizado ni la asistencia efectiva/);

console.log('planned session realization UI audit passed');
