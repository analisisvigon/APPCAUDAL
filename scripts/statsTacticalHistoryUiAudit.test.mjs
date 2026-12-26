import assert from 'node:assert/strict';
import fs from 'node:fs';

const appSource = fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const editorSource = fs.readFileSync(new URL('../src/utils/tacticalDispositionEditor.js', import.meta.url), 'utf8');
const tacticalSnapshotsImport = appSource.match(/import\s*\{([\s\S]*?)\}\s*from '\.\/utils\/tacticalSnapshots';/)?.[1] || '';
const groupSystemUsageSource = appSource.slice(
  appSource.indexOf('const buildSystemUsageRows ='),
  appSource.indexOf('const buildTacticalSlotMinutes ='),
);

assert.match(tacticalSnapshotsImport, /\bparseTacticalMinute\b/, 'Análisis Grupal importa la utilidad temporal que ejecuta');
assert.match(groupSystemUsageSource, /parseTacticalMinute\(goal\.minute\)/, 'la atribución de goles por sistema usa el parser táctico compartido');

assert.match(appSource, /from\("partido_snapshots_tacticos"\)[\s\S]*?eq\("partido_id", partidoId\)/, 'Estadísticas carga los snapshots del partido');
assert.match(appSource, /from\("partido_snapshot_tactico_slots"\)[\s\S]*?in\("snapshot_id"/, 'Estadísticas carga los slots de los snapshots');
assert.match(appSource, /const getMatchTacticalHistory = \(match = \{\}\) =>/, 'existe una única construcción compartida del historial');
assert.match(appSource, /const getMatchInitialTacticalSlots = \(match = \{\}\) =>[\s\S]*?match\.lineupSlots\?\.stats/, 'el snapshot inicial parte de los slots reales guardados en Estadísticas');
assert.match(appSource, /buildGroupSystemSequence[\s\S]*?getMatchTacticalHistory/, 'Sistemas utilizados consume el historial compartido');
assert.match(appSource, /const tacticalHistory = getMatchTacticalHistory\(selectedMatch\)/, 'el campo consume el historial compartido');
assert.match(appSource, /data-testid="tactical-system-history"/, 'el selector principal está encima del mismo campo');
assert.match(appSource, /Tramos de sistema/);
assert.match(appSource, /segment\.fromMinute.*segment\.toMinute/s, 'cada opción muestra el intervalo');
assert.match(appSource, /segment\.system/, 'cada opción muestra el sistema');
assert.match(appSource, /selectedSegment\?\.intervals\.length > 1/, 'los snapshots internos usan un control secundario');
assert.match(appSource, /getTacticalSnapshotFormationSlots\(activeSystem\)/, 'el campo traduce system + slot mediante el catálogo táctico canónico');
assert.match(appSource, /const storedSlot = getTacticalSnapshotFormationSlots\(system\)\[slotIndex\]/, 'Análisis Grupal usa el mismo catálogo canónico para los slots persistidos');
assert.match(appSource, /Disposición no registrada para este tramo/, 'los tramos incompletos no inventan jugadores');
assert.match(appSource, /No se reconstruyen posiciones/, 'la UI explica explícitamente la ausencia');
assert.match(appSource, /Editar disposición/);
assert.match(appSource, /Completar disposición/);
assert.match(appSource, /Pendientes de colocar/, 'un caso no inferible mantiene visibles los jugadores pendientes');
assert.match(appSource, /buildAutomaticSubstitutionSnapshot/, 'las sustituciones nuevas construyen un snapshot desde el historial común');
assert.match(appSource, /persistAutomaticSubstitutionSnapshot/, 'el guardado de estadísticas enlaza la sustitución con su snapshot');
assert.match(appSource, /rpc\('get_match_substitution_events', \{ p_partido_id: partidoId \}\)/, 'Estadísticas carga la secuencia canónica por partido');
assert.match(appSource, /rpc\('mutate_match_substitution_atomic'/, 'crear, editar y borrar usan la mutación canónica atómica');
assert.match(appSource, /const getStatsSubstitutionSequence = \(match = selectedMatch\)/, 'timeline, minutos y editor consumen una secuencia normalizada común');
assert.match(appSource, /isStatsMatchCompleted\(selectedMatch\)/, 'minutos de eventos solo se proyectan tras evidencia de cierre');
assert.match(appSource, /const activeOnPitch = getStatsActiveSubstitutionPlayerIds\(\)\.has\(playerId\)/, 'la acción de cambio depende de estar actualmente en campo, no del rol');
assert.doesNotMatch(appSource, /canReplace = stats\.role === 'Titular'/, 'un suplente activo no queda bloqueado por role');
assert.match(appSource, /outgoingOptions: participants\.filter\(\(participant\) => onField\.has\(participant\.playerId\)\)/, 'el campo Sale solo ofrece jugadores activos por ID');
assert.match(appSource, /incomingOptions: participants\.filter\(\(participant\) => !onField\.has\(participant\.playerId\)/, 'el campo Entra excluye jugadores dentro y a quienes ya salieron');
assert.match(appSource, /disabled=\{safeArray\(selectedMatch\.substitutionEvents\)\.length > 0\s*\|\|\s*getMatchDismissals/, 'los minutos se bloquean cuando son proyección de cambios o expulsiones');
assert.match(appSource, /substitutionEvents: safeArray\(match\.substitutionEvents\)/, 'la secuencia canónica llega al historial táctico');
assert.match(appSource, /rebuildTacticalSnapshotAfterSubstitutionRemoval/, 'editar tarde o eliminar un cambio reconcilia su frontera táctica');
assert.match(appSource, /eventOrderDiff/, 'eventos del mismo minuto mantienen el orden de timeline');
assert.match(appSource, /substitutionSource: event\.source,[\s\S]*?outPlayerId: event\.outPlayerId,[\s\S]*?inPlayerId: event\.inPlayerId,[\s\S]*?reason: event\.reason/, 'el timeline conserva IDs, motivo y orden para editar el evento existente');
assert.match(appSource, /save_match_system_change_with_snapshot/, 'un cambio de sistema crea una única foto incompleta vinculada en la misma operación');
assert.match(appSource, /title="Editar cambio de sistema"/, 'cada evento de sistema ofrece edición en el timeline');
assert.match(appSource, /p_event_id: editingSystemEventId \|\| null/, 'editar envía el ID existente a la RPC y no crea otro evento');
assert.match(appSource, /max=\{getMatchDurationMinutes\(selectedMatch\)\}/, 'el minuto queda limitado por la duración real del partido');
assert.match(appSource, /Ya existe otro cambio de sistema en el minuto/, 'la UI bloquea dos cambios de sistema en el mismo minuto');
assert.match(appSource, /Has cambiado el sistema\. Se conservará la disposición guardada/, 'cambiar la formación avisa que debe revisarse la disposición conservada');
assert.match(appSource, />\s*Cancelar\s*</, 'el modal permite cancelar sin persistir el borrador');
assert.match(appSource, /gameSystems\.map\(\(system\)/, 'el selector reutiliza el catálogo de sistemas existente');
assert.match(appSource, /if \(!isEditing \|\| systemChanged\) openTacticalDispositionEditor/, 'un cambio de formación conduce a revisar la disposición');
assert.match(appSource, /save_match_tactical_snapshot/, 'el guardado utiliza la RPC atómica de snapshots');
assert.match(appSource, /reload: \(\) => loadMatchStatsData\(editor\.matchId\)/, 'después de guardar se relee el partido');
assert.match(appSource, /saveTacticalDispositionWithReload/, 'la relectura verifica partido, minuto, sistema, slots y coherencia temporal');
assert.match(appSource, /onPointerDown=\{editingDisposition \? \(event\) => beginTacticalDispositionPointerDrag\(event, participant\) : undefined\}/, 'todos los jugadores activos reciben Pointer Events al editar el snapshot');
assert.match(appSource, /draggable=\{!editingDisposition && Boolean\(getTacticalParticipantKey\(participant, tacticalPlayerIdentityIndex\)\)/, 'role y drag nativo no bloquean fichas activas durante la edición');
assert.match(appSource, /p_minute: editor\.minute,[\s\S]*?p_slots: persistedSlots/, 'la posición persiste en el minuto del snapshot editado');
assert.doesNotMatch(appSource, /from\(["']partido_snapshots_tacticos["']\)\.(insert|update|upsert|delete)/, 'la UI no hace escrituras parciales de snapshots');
assert.doesNotMatch(editorSource, /specificPosition|\.position\b|auto.?place/i, 'la reconstrucción no usa posiciones de plantilla ni autocolocación');
assert.match(appSource, /tacticalHistory\.invariant\.overlap/, 'la UI consume el informe de intervalos sin solapamiento');
assert.match(appSource, /data-testid="tactical-coverage-indicator"/, 'Estadísticas muestra cobertura compacta del partido');
assert.match(appSource, /data-testid="season-tactical-coverage-audit"/, 'Análisis Grupal muestra la auditoría compacta de temporada');
assert.doesNotMatch(appSource, /const buildSystemSequence =/, 'no queda una segunda secuencia táctica paralela');
assert.doesNotMatch(appSource, /const getSystemAtMinute =/, 'la atribución temporal de sistemas reutiliza el historial compartido');

console.log('stats tactical history UI audit passed');
