# NEXO CLUB · Agenda deportiva

## Alcance

Calendario mensual por defecto, semanal por días y agenda con intervalo configurable. Las tres vistas comparten filtros, resumen del periodo, selección de contexto, leyenda, acceso al detalle e impresión.

La agenda combina las sesiones oficiales de `planned_training_sessions`, la realización explícita de `planned_session_realizations`, los encuentros de Competición y los ocho tipos de eventos adicionales guardados en `team_calendar_events`. La carga de agenda es de solo lectura y no llama a la reconciliación de numeración. Las sesiones externas utilizan su almacenamiento independiente.

El MC manual se lee de `mc_number`. El intervalo visible corresponde a la primera y última fecha registrada de las sesiones asignadas al mismo MC. El esquema actual no contiene fechas independientes de inicio y fin del MC. Se representa ese intervalo, incluido el paso entre semanas, y se muestran los MD guardados en la sesión. La navegación a Microciclos utiliza una fecha asignada del MC.

En el flujo clásico se utiliza la navegación existente a PRE o POST. En el espacio CTS, la agenda y Microciclos están disponibles dentro del contexto global autorizado. El alta de partidos y el acceso al encuentro utilizan el editor/listado CTS existentes. La interfaz CTS todavía no dispone de las fichas PRE/POST completas del flujo clásico. El cambio entre espacios CTS sigue el selector global y sus comprobaciones de archivo.

## Instalación manual de Supabase

1. Ejecutar `supabase_team_calendar_events_v1_preflight_READONLY.sql` y revisar las definiciones instaladas de `can_read_club_team_season(uuid)` y `can_write_club_team_season(uuid)`, sus privilegios y las políticas de los contextos. Comprobar que la tabla nueva no existe. Si la definición instalada difiere de los contratos CTS de la aplicación, resolverlo antes de instalar.
2. Ensayar `supabase_team_calendar_events_v1_MANUAL.sql` en la base de pruebas con los contratos vigentes. Es una transacción completa. Añade la tabla, índice, RLS de lectura, dos RPC de mutación y un helper privado de bloqueo.
3. Ejecutar `supabase_team_calendar_events_v1_verify_READONLY.sql` y comprobar que la consulta tiene RLS, que `authenticated` carece de DML directo y que `anon` carece de privilegios. El helper privado tampoco debe ser ejecutable por `authenticated`.
4. Ejecutar `supabase_team_calendar_events_v1_permissions_TEST_LOCAL.sql` mediante psql con los UUID de un OWNER, ADMIN, STAFF con permiso explícito, usuario sin acceso, CTS abierto y CTS cerrado de una base desechable local. El script revierte los datos de prueba y la revocación al terminar. El CTS abierto debe cumplir el contrato operativo instalado.
5. Una vez revisadas las evidencias del backend, autorizar la instalación manual y repetir el verificador. Después, publicar el frontend por el procedimiento habitual cuando corresponda.

La migración usa el contexto CTS como perímetro, mantiene las identidades de autor y último editor, fechas y revisión, y bloquea la autorización durante las mutaciones. El cliente envía el identificador de creación y la revisión esperada. Los conflictos concurrentes devuelven `PT409`. Los registros simultáneos se permiten. Los eventos en temporadas no escribibles se consultan conforme al helper de lectura. El portal PLAYER y sus políticas quedan bajo sus contratos actuales.

### Reversión

Ejecutar `supabase_team_calendar_events_v1_rollback_MANUAL.sql` si se necesita desactivar el módulo. Revoca la lectura y las RPC del nuevo almacenamiento conservando los eventos. Revertir el frontend al paquete anterior por el procedimiento habitual. Para reactivar la misma tabla, revisar los contratos y restaurar únicamente los grants finales de la migración (`SELECT` con RLS y `EXECUTE` de las dos RPC públicas), seguido del verificador. La reversión conserva las filas para evitar pérdida de planificación.

## Archivos

| Archivo | Función |
|---|---|
| `src/components/calendar/TeamAgendaSection.jsx`, `teamAgenda.css` | Vistas, filtros, navegación, diálogo y acciones |
| `src/utils/teamAgenda.js` | Proyección de fuentes, tipos, rangos, MC y resumen |
| `src/data/teamAgendaStore.js` | Lecturas CTS paginadas, realización y mutaciones con revisión |
| `src/utils/teamAgendaPrint.js` | Plantilla independiente de impresión y PDF |
| `src/App.jsx` | Entradas de calendario clásico/CTS y flujos canónicos |
| `src/components/training/PlannedSessionsSection.jsx` | Fecha inicial al abrir la creación de sesión |
| `src/components/calendar/TeamCalendarSection.jsx` | Apertura de MC con contexto fijo cuando procede |
| `supabase_team_calendar_events_v1_*.sql` | Diagnóstico, migración, verificación, matriz local y reversión |
| `scripts/teamAgenda.test.mjs`, `scripts/teamAgendaVisual.test.mjs` | Pruebas focalizadas y navegador, con datos sintéticos |
| `artifacts/team-agenda/` | Capturas públicas de demostración y los tres PDF de ejemplo |

## Pruebas

```powershell
node scripts/teamAgenda.test.mjs
node scripts/teamAgendaVisual.test.mjs
node src/utils/teamCalendar.test.js
node src/utils/teamCalendarContext.test.js
node src/utils/microcycleIdentity.test.js
node src/sports/matchCreationContext.test.js
node src/utils/matchCalendarCard.test.js
npm run build
git diff --check
```

La prueba de navegador utiliza una persistencia simulada aislada, recorre las tres vistas, crea un viaje sin hora y de varios días, vuelve a montar el calendario, edita, duplica y elimina el evento. Verifica los controles de solo lectura y el desbordamiento de las tres vistas a 390 px. Genera tres PDF con datos de demostración, mensual y semanal en A4 horizontal y agenda paginada en A4 vertical. El diálogo de impresión permite guardar como PDF desde el navegador.

La instalación y las pruebas efectivas de RLS con usuarios de Supabase quedan pendientes de la base local de pruebas. Los scripts SQL no se han ejecutado remotamente. Si el almacenamiento adicional aún no está instalado, la agenda comunica la indisponibilidad y conserva las lecturas deportivas que hayan podido cargarse.

La prueba anterior `scripts/teamCalendarCards.test.mjs` falla en la expectativa de que un render inicial sin contexto muestre «Plan de la semana». El módulo de Microciclos actual muestra «Todavía no hay un MC asignado» durante ese render. La prueba nueva cubre la ruta Agenda y las tres vistas solicitadas.
