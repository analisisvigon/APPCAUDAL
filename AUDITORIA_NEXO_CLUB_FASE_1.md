# Auditoría integral de NEXO CLUB — Fase 1

Fecha de la auditoría: 07/12/2026  
Ámbito: repositorio local, lectura estática y trazabilidad de pruebas/migraciones.  
Commit revisado: `e39c91124effb49cb81e2ecc9031065878efaf5b`.  
Rama: `main`; `origin/main` apunta al mismo commit.

> Esta fase es exclusivamente diagnóstica. No se han modificado archivos funcionales, no se ha ejecutado SQL remoto, no se han modificado datos ni se ha hecho commit, push o despliegue. Este archivo es el único artefacto añadido por la auditoría.

## A. Resumen ejecutivo

NEXO CLUB es una aplicación React/Vite con Supabase como backend, orientada a un ámbito club–equipo–temporada (CTS) y con un modo multi-CTS en evolución. El producto cubre ya Plantilla, jugadores, Biblioteca de Tareas, Sesiones, realización y disponibilidad, Competiciones/partidos, Análisis Grupal, Memoria de temporada, rendimiento, fisioterapia, multas, táctica y un laboratorio de vídeo.

La base técnica es funcional y contiene controles de seguridad importantes: el navegador usa únicamente la clave pública `VITE_SUPABASE_ANON_KEY` (`src/lib/supabase.js`), las operaciones sensibles de Sesiones pasan por RPC `SECURITY DEFINER`, existe CAS por `revision`, hay snapshots de Biblioteca y guards de inmutabilidad, y se conservan pruebas de SQL, UI y modelos. No se ha encontrado en el cliente una clave `service_role`.

Los riesgos de mayor prioridad no son una vulnerabilidad demostrada en este repositorio, sino puntos de fallo estructurales:

1. **Guardado de Sesiones distribuido en varias RPC**: `PlannedSessionsSection.jsx` ejecuta datos generales/ejercicios, enlaces, roster, disponibilidad, invitados, dimensiones, distribución, valor, microciclo y material en pasos sucesivos. Cada paso actualiza la revisión y los fallos posteriores pueden dejar un estado parcialmente guardado. El código ya contiene reconciliación para algunos fallos, pero no existe una transacción de negocio única para todo el formulario.
2. **Superficie y acoplamiento del frontend**: `src/App.jsx` tiene 2.273.598 bytes y 38.760 líneas y contiene tanto `LegacyApp` como `CtsWorkspace`. La misma aplicación mantiene rutas de integración distintas (por ejemplo, Análisis Grupal y Videoanálisis), lo que aumenta el riesgo de que una corrección se integre en un shell y no en el otro.
3. **Deriva entre contratos SQL y cliente**: el repositorio contiene 355 archivos SQL entre migraciones, verificadores, inventarios y reparaciones manuales. La presencia local de un contrato no prueba que sea el instalado en Supabase ni que sus políticas efectivas sean idénticas.
4. **PWA y caché**: existe `registerType: 'autoUpdate'`, `skipWaiting`, `clientsClaim`, `updateViaCache: 'none'` y un gestor de actualización con protección de cambios sin guardar. Es una arquitectura razonable, pero la validez final depende del Service Worker realmente desplegado y de los clientes que aún conserven chunks antiguos.
5. **Exportaciones documentales**: existen rutas separadas para PDF, impresión, PowerPoint y Memoria. Hay pruebas de layout y paginación, pero la verificación visual real de imágenes, enlaces y múltiples páginas no puede inferirse de una prueba Node aislada.

No se confirma ningún P0 (pérdida masiva de datos, exposición inequívoca o bloqueo total) únicamente con el código local. Sí se clasifican como P1 los riesgos de consistencia del guardado de Sesiones, la deriva de contratos/producción y el mantenimiento de los dos shells; como P2, la validación visual y el tamaño del bundle; y como P3, la deuda de organización, codificación y documentación.

## B. Inventario funcional y estado

| Área | Entradas/componentes principales | Datos/servicios | Estado observable | Limitaciones o notas |
|---|---|---|---|---|
| Autenticación y shell | `src/main.jsx`, `src/AppAuthShell.jsx`, `src/auth/resolveAppIdentity.js`, `src/sports/authorizedContext.js` | `supabase.auth`, `current_membership`, contextos CTS autorizados | Implementado; resuelve sesión, identidad, membresía y contexto antes de montar Staff/Player | La resolución de acceso real/RLS debe probarse con identidades reales; el shell depende de flags `VITE_MULTICLUB_*`. |
| Navegación Staff/Owner | `src/App.jsx` → `LegacyApp`; `src/App.jsx` → `CtsWorkspace`; `AppSidebar` | Estado React local y contexto CTS | Dos rutas coexistentes | `LegacyApp` sigue conteniendo la navegación completa; `CtsWorkspace` tiene una superficie menor. Cada funcionalidad debe comprobar ambos recorridos. |
| Plantilla y jugadores | `src/components/players/*`, `src/components/player/*`, `src/sports/ctsPlayerLink.js`, `src/data/ownPlayerDeletion.js` | `players_database`, `jugadores`, `club_team_season_players`, `player_team_memberships`, posiciones y RPC de incorporación/baja | Implementado con identidad global, pertenencia CTS y bajas diferenciadas | Las relaciones legacy y las etapas históricas requieren consultas por CTS; no debe inferirse pertenencia solo por identidad global. |
| Biblioteca de Tareas | `src/components/library/LibrarySection.jsx`, `src/components/training/TrainingTasksSection.jsx`, utilidades `trainingTask*` | `training_tasks`, media, shares, feedback, Storage y RPC/RLS de biblioteca | Implementada; constructor, pizarras, distribución estructurada, multimedia, PDF y PowerPoint | El SQL histórico contiene contratos 03C y controles de media; la compatibilidad de cada instalación debe verificarse en Supabase. |
| Sesiones/calendario | `src/components/training/PlannedSessionsSection.jsx`, `PlannedSessionDocument.jsx`, `src/data/plannedSessionsStore.js`, `src/utils/plannedSessions.js`, calendario | `planned_training_sessions`, slots/items, roster, disponibilidad, invitados, boards, realizaciones y numerosas RPC | Implementado; borradores, confirmación, MC manual, snapshots, sincronización CTS, impresión y eliminación | Guardado compuesto por muchos pasos; CAS protege cada paso, pero no hay una unidad de negocio única para el formulario completo. |
| Realización/estadísticas | `src/data/playerRealizedTrainingStore.js`, `src/utils/playerRealizedTrainingStats.js`, componentes de jugador/sesión | `planned_session_realizations`, `planned_session_realized_player_statuses` | Implementado y con pruebas de estados | Debe conservarse separación entre estado planificado y estado final realizado; el alcance CTS debe verificarse con datos reales. |
| Análisis Grupal | `src/components/GroupTrainingAnalysis.jsx`, `src/components/GroupTrainingContext.jsx`, utilidades `groupTraining*` y `groupAnalysis*` | Sesiones realizadas, snapshots y clasificaciones V2 | Implementado en Legacy y en `CtsWorkspace` mediante integraciones distintas | La existencia de ambos puntos de montaje obliga a mantener regresiones de integración. |
| Competiciones/partidos | `src/components/matches/*`, `MatchPrintTab`, módulos `src/seasonMemory/realMatch*`, stores de competición | `partidos`, alineaciones, eventos, standings, vídeos y snapshots | Implementado con calendario, táctica, impresión y Memoria | La procedencia de datos de partido y sus políticas no queda completamente demostrada por lectura estática. |
| Memoria de temporada | `src/seasonMemory/SeasonMemoryPanel.jsx`, `seasonMemoryComposer.js`, modelos `real*`, PDF y capítulos JSX | Contexto CTS, plantilla acreditada, sesiones realizadas, partidos, análisis y Storage de recursos | Implementada con exportación completa/selectiva y capítulos 01–05/07 | Exportación larga y captura visual requieren pruebas de navegador; la carga real de Storage/RLS no se valida localmente. |
| Análisis de vídeo | `src/videoLab/*`, `src/components/video/*`, `docs/videoAnalysisPhase0.md` | Modelo local/JSON y referencias a `partidos.pre_ai_analysis`; auditorías SQL de fase 0 | Experimental/aislamiento local; el documento de fase 0 bloquea migraciones canónicas hasta completar inventario y piloto | No debe considerarse equivalente a un módulo productivo persistido hasta probar RLS, CAS y referencias en un entorno controlado. |
| Rendimiento, fisioterapia y multas | `src/components/performance/*`, `src/components/physio/*`, `src/components/fines/*`, `src/data/*` | RPC y tablas específicas con pruebas de SQL/UI | Implementado por áreas | Cada área tiene contratos propios; la auditoría global no sustituye sus pruebas de identidad. |
| PWA | `src/pwa/registerPwa.js`, `pwaUpdateManager.js`, `PwaUpdateBanner.jsx`, `vite.config.js` | Service Worker, Cache Storage, sesión y fuentes de cambios sin guardar | Implementado | El estado del SW instalado en un navegador concreto sigue siendo una comprobación de entorno. |
| Exportaciones | `src/utils/*Print*`, `src/components/print/*`, `src/seasonMemory/*Pdf*`, PowerPoint | jsPDF, html2canvas/captura, PptxGenJS, recursos locales/Storage | Implementado con suites de layout/paginación | Una prueba de modelo no certifica que un PDF visual concreto no tenga recortes. |

## C. Mapa de dependencias y recorridos críticos

```text
AppAuthShell
  ├─ resolveAppIdentity ── membresía/rol/CTS autorizado
  ├─ PlayerApp (PLAYER)
  └─ StaffApp (App.jsx)
       ├─ LegacyApp ── Inicio / Plantilla / Biblioteca / Sesiones / Partidos / Memoria / Análisis
       └─ CtsWorkspace ── CTS seleccionado / Tareas / Partidos / Videoanálisis / Análisis Grupal

Plantilla CTS
  └─ club_team_season_players + jugadores + players_database + posiciones
       └─ Sesiones (roster/snapshot/disponibilidad)

Biblioteca
  └─ training_tasks + media + editor_payload + shares
       └─ incorporación a Sesión
            └─ planned_library_snapshot() / task_snapshot
                 └─ item library_task in planned_session_items

Sesión
  ├─ datos generales/slots/items (save_planned_session_classification_v2 → 03C)
  ├─ enlaces vídeo, roster, disponibilidad, invitados, boards, MC, material (RPC separadas)
  ├─ confirmación → planned_session_realizations + estados finales
  ├─ impresión/PDF/PowerPoint
  └─ Memoria (solo sesiones realizadas y snapshots)

Partidos ──> Análisis Grupal / Memoria / estadísticas individuales
Videoanálisis ──> pre_ai_analysis / laboratorio local (fase experimental)
```

### Recorridos que deben mantenerse en regresión

1. **Plantilla → Sesiones**: el roster actual alimenta sesiones nuevas; las sesiones realizadas conservan su snapshot histórico.
2. **Biblioteca → Sesiones**: la tarea se valida, se crea `task_snapshot` de servidor y después se aplican cambios `working`; el `source` es inmutable.
3. **Sesión → Realización → estadísticas**: solo una confirmación de realización debe crear el registro de realización y sus estados finales; no se deben mezclar con la disponibilidad planificada.
4. **Calendario → microciclo manual → sesión**: `mc_number` se asigna manualmente; la semana natural no debe reconstruirlo.
5. **Sesiones/Partidos → Memoria**: los modelos de Memoria deben filtrar por el CTS seleccionado y no consultar la Biblioteca actual para reconstruir históricos.

## D. Arquitectura y calidad del código

### D.1 Hallazgos estructurales

- `src/App.jsx` concentra 2.273.598 bytes/38.760 líneas. Contiene imports de casi todos los dominios, estado global de navegación y render de LegacyApp. Es el principal punto de acoplamiento y de riesgo de regresión.
- `src/AppAuthShell.jsx` monta de forma perezosa `./App` y decide entre `PlayerApp` y Staff/CTS. `src/App.jsx` conserva además `LegacyApp` y `CtsWorkspace`; esto explica por qué una característica puede estar implementada en un shell y no ser visible en el otro.
- La separación de `src/data`, `src/utils`, `src/components`, `src/seasonMemory`, `src/sports` y `src/pwa` es positiva, pero el flujo de Sesiones vuelve a concentrar coordinación de dominio en `PlannedSessionsSection.jsx` (149.522 bytes/2.348 líneas).
- Hay 352 archivos de prueba `*.test.*` en `src` y `scripts`, más scripts de auditoría SQL/UI. La cobertura por contrato es amplia; la cobertura de navegador real y de dos usuarios concurrentes es menor.

### D.2 Duplicación/legacy

- `LegacyApp` y `CtsWorkspace` son duplicación funcional deliberada, no necesariamente código muerto. Deben tratarse como dos entradas activas mientras `App.jsx` las monte.
- `src/videoLab` y `src/components/video` tienen responsabilidades diferentes: laboratorio local/experimental frente a componentes de vídeo. No se debe fusionarlos sin un inventario de persistencia.
- La coexistencia de `planned_session_*_v1/v2/v3/v4/v11/v12` y archivos `*_verify.sql`, `*_READONLY.sql`, `*_MANUAL.sql` refleja evolución y reparación histórica. No permite asumir que una migración antigua pueda volver a ejecutarse.
- No se ha realizado un análisis de grafo completo ni se ha demostrado una dependencia circular. El riesgo se mantiene como deuda de mantenimiento, no como bug confirmado.

## E. Seguridad y autorización

### Evidencia local

- `src/lib/supabase.js` crea el cliente con `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`; no aparece `service_role` en `src`.
- `AppAuthShell` obtiene sesión mediante `supabase.auth.getSession()`/`onAuthStateChange`, resuelve membresía y contextos autorizados y no monta el StaffApp sin identidad resuelta.
- `src/data/plannedSessionsStore.js` usa RPC para guardar, confirmar, borrar, roster, disponibilidad, distribución, material y microciclo; no expone en el cliente funciones SQL SECURITY DEFINER como escrituras directas.
- `supabase_sessions_03c.sql` revoca ejecución pública y concede la RPC 03C a `authenticated`; los guards comprueban `auth.uid()`, `can_write_club_team_season`, temporada abierta, CTS y revisión. `planned_library_snapshot` exige autorización de Biblioteca, valida el payload y comprueba la coherencia de media.
- `vite.config.js` incluye PWA con `cleanupOutdatedCaches`, `clientsClaim`, `skipWaiting`, caché de chunks y tamaño máximo de precache; los recursos privados de Supabase no se precachean por esta configuración.

### Lo que no puede afirmarse solo con el repositorio

- Las políticas RLS efectivas instaladas, su combinación PERMISSIVE/RESTRICTIVE y sus expresiones ejecutadas bajo cada `auth.uid()`.
- Que todas las funciones SECURITY DEFINER instaladas tengan exactamente el `search_path`, propietario y grants del SQL local.
- Que Storage tenga únicamente las políticas esperadas y no existan buckets o objetos fuera del inventario.
- Que OWNER, ADMIN, STAFF asignado, STAFF revocado y PLAYER observen exactamente el perímetro previsto en producción.

La verificación debe hacerse con consultas de solo lectura y sesiones autenticadas reales; el SQL ejecutado como postgres/service role no reproduce `auth.uid()`.

## F. Integridad, concurrencia y guardado

### Guardado de Sesiones

En `PlannedSessionsSection.jsx:1072–1384` el flujo principal:

1. Construye el payload y determina si es creación o edición.
2. Llama a `savePlannedSession` (`src/data/plannedSessionsStore.js:524–613`), que usa `save_planned_session_classification_v2` y, para nuevas tareas con dosificación personalizada, hace un primer bootstrap con la dosificación original y un segundo PATCH con `working` y la revisión retornada.
3. Guarda enlaces de Biblioteca y de actividades libres, actualizando la revisión.
4. Recarga y valida con `assertPlanned03cReload` (`src/utils/plannedSessions.js:220–244`).
5. En pasos siguientes guarda roster, disponibilidad, invitados, dimensiones, distribución, valor, MC y material (`PlannedSessionsSection.jsx:1168–1285`).
6. Ante fallo, conserva el editor y comunica si hay `partialRevision`, conflicto o estado incierto (`:1302–1350`).

La defensa es mejor que un guardado ciego, pero el conjunto no es una transacción única: un fallo después del paso 2 puede dejar la sesión con snapshot creado y con otras secciones pendientes. La revisión evita sobrescribir cambios concurrentes, pero el usuario debe reintentar después de reconciliar el estado. Esta es una limitación de consistencia de negocio, no una razón para relajar el CAS.

### Inmutabilidad de Biblioteca

`supabase_sessions_03c.sql` define:

- `planned_library_snapshot(uuid)`: comprueba `training_task_authorized`, valida `editor_payload`, revisa `training_task_media`, rechaza rutas/uploads no permitidos y emite `task_snapshot` limitado.
- `guard_planned_session_child()`: impide cambiar `kind`, `source_task_uuid_snapshot` o `task_snapshot.source` en un item de Biblioteca; valida la forma del snapshot y que `activity_minutes` no exceda la franja.
- `save_planned_session_03c`: crea snapshots cuando procede y acepta el `working` de una copia ya existente.

El cliente sí contiene una rama de compatibilidad antigua después de `return unwrap(response)` en `plannedSessionsStore.js` (aprox. `:599–606`), por lo que actualmente es código inalcanzable. No se ha modificado en esta auditoría; debe revisarse en una fase de higiene para evitar que vuelva a activarse una ruta de importación de archivos incompatible.

### Borrado y registros históricos

Hay un store dedicado (`src/data/plannedSessionDeletionStore.js`) y SQL de contrato/borrado. La seguridad efectiva del borrado, sus FKs y triggers solo puede confirmarse comparando el inventario instalado; el repositorio contiene varias revisiones y verificadores.

## G. Rendimiento y coste

### Evidencia local

- Vite separa `jspdf` en `pdf-generator`; PowerPoint y otros módulos se cargan por rutas de exportación. La PWA excluye los chunks `App-*.js/css` del precache y los sirve mediante `CacheFirst` con límite de 12 entradas y 30 días.
- Las cargas de Memoria usan lecturas paginadas (`realData.js`, `realRosterData.js`, `realIndividualData.js`) y limitan datos por CTS/temporada en la mayoría de rutas revisadas.
- El compositor de Memoria y los exportadores procesan imágenes, capturas y anotaciones en el navegador; el coste crece con número de sesiones, fotos y páginas.
- El repositorio contiene pruebas sintéticas de memoria, PDF, paginación, imágenes y PowerPoint, pero no una medición de producción de 50/100/200 sesiones en esta auditoría.

### Riesgos

- El bundle inicial sigue condicionado por el tamaño de `App.jsx`; la carga perezosa de algunos módulos no elimina el coste de imports estáticos.
- Exportar una Memoria extensa puede mantener en memoria imágenes, canvases, objetos jsPDF y nodos temporales simultáneamente.
- La estrategia `CacheFirst` de chunks de la app necesita invalidación correcta de nombres/versiones; si una publicación deja un SW waiting o un chunk antiguo, el usuario puede ejecutar código obsoleto.

No se recomienda optimizar sin medir: primero registrar tiempo de modelo, tiempo de PDF, páginas, bytes, memoria y cancelación en escenarios sintéticos separados de la medición del navegador.

## H. Pruebas, documentación y operaciones

El `package.json` define suites específicas para:

- `test:season-memory`, `test:group-training`, `test:session-appearance`, `test:session-realization`, `test:rpc-conflict`, `test:pwa`, `test:training-tasks` y `test:training-task-pdf`.
- Roster/CTS, incorporaciones y bajas (`test:roster-cts`, `test:global-players`, `test:own-player-identity`).
- SQL de club core, sesiones, tareas, vídeo, clasificación, impresión y seguridad.

La cobertura positiva es amplia en modelos y contratos. Quedan menos cubiertos:

- Pruebas de dos usuarios autenticados concurrentes contra el mismo CTS.
- Prueba visual automatizada estable fuera de las limitaciones de OneDrive/Chromium.
- Prueba de recuperación tras fallo entre cada una de las RPC de un guardado completo.
- Matriz de políticas Storage/RLS con todas las identidades y temporadas cerradas.
- Verificación de que el commit desplegado en Vercel coincide con el local y con la migración instalada.

La documentación existente es abundante (`docs/`, `AUDITORIA_SESIONES.md` y numerosos SQL README/verify), pero la mezcla de archivos de diagnóstico, propuestas manuales y migraciones ejecutables aumenta el riesgo operativo. Cada SQL debe marcar claramente si es migración, verificador de solo lectura, reparación puntual ya aplicada o propuesta no ejecutada.

## I. Hallazgos priorizados

### P1-01 — Guardado de Sesiones no atómico a nivel de formulario

- **Tipo:** riesgo de integridad/consistencia; parte del comportamiento está deliberadamente protegido por CAS.
- **Evidencia:** `PlannedSessionsSection.jsx:1072–1285`; `plannedSessionsStore.js:524–613`.
- **Impacto:** snapshot o algunas secciones pueden persistir antes de que falle otra RPC; el usuario puede ver cambios pendientes o necesitar reconciliación. Un reintento sin revisión fresca podría producir PT409.
- **Certeza:** confirmada por lectura del flujo; no se ha ejecutado una prueba concurrente en esta auditoría.
- **Corrección recomendada:** diseñar un comando transaccional de alto nivel o un protocolo de guardado por etapas con contrato explícito de idempotencia, `partialRevision` y recuperación. No desactivar CAS ni convertir errores en reintentos automáticos.
- **Esfuerzo/riesgo:** alto; requiere SQL/RPC y pruebas concurrentes, por lo que no se debe aplicar como parche local.

### P1-02 — Doble shell LegacyApp/CtsWorkspace

- **Tipo:** deuda arquitectónica con riesgo funcional.
- **Evidencia:** `src/App.jsx:5359` define `LegacyApp`, `:38537` define `CtsWorkspace`, `:38757` selecciona el shell según `selectedCtsId`; Análisis Grupal se renderiza en ambos recorridos (`:33935–33942` y `:38745`).
- **Impacto:** una función puede existir en un shell y no en el otro; se duplican permisos, navegación y condiciones de carga.
- **Certeza:** confirmada.
- **Corrección recomendada:** mantener una matriz de integración por shell; a medio plazo extraer navegación y contexto a componentes compartidos. No eliminar `LegacyApp` sin pruebas de regresión.

### P1-03 — Deriva entre SQL local, SQL instalado y verificadores

- **Tipo:** riesgo operativo de seguridad/integridad.
- **Evidencia:** 355 SQL; múltiples familias `sessions_*`, `multiclub_*`, `training_*`, `season_memory_*`, `hotfix_*`, `*_MANUAL.sql`, `*_READONLY.sql` y `*_verify.sql`; los contratos SQL revocan/grantan firmas concretas.
- **Impacto:** ejecutar una migración anterior o suponer que el contrato local es el de producción puede romper RPC, FKs, RLS o guards.
- **Certeza:** confirmada como riesgo de repositorio; no prueba un desvío de producción.
- **Corrección recomendada:** inventario firmado de producción (funciones, grants, policies, triggers, FKs y columnas), migraciones con preflight/rollback y un manifiesto de estado instalado.

### P1-04 — Versionado PWA y ejecución de chunks antiguos

- **Tipo:** riesgo de despliegue/experiencia, no vulnerabilidad demostrada.
- **Evidencia:** `vite.config.js` (`registerType: autoUpdate`, `skipWaiting`, `clientsClaim`, `cleanupOutdatedCaches`, `CacheFirst` de chunks); `src/pwa/registerPwa.js`; `src/pwa/pwaUpdateManager.js`; `src/components/pwa/PwaUpdateBanner.jsx`.
- **Impacto:** un SW waiting o un chunk CacheFirst antiguo puede producir errores de RPC/exports hasta actualizar.
- **Certeza:** mecanismo confirmado; estado de cada navegador no verificable.
- **Corrección recomendada:** mantener comprobaciones periódicas/foco, banner y guardia de cambios sin guardar; añadir telemetría de versión y una prueba de dos pestañas antes de modificar caché.

### P2-01 — Cobertura visual y de navegador insuficiente para afirmar ausencia de recortes

- **Tipo:** deuda de validación.
- **Evidencia:** hay `plannedSessionPaginationVisual.test.mjs`, scripts de preview y suites PDF; la mayoría de pruebas son Node/fixtures. Las capturas reales requieren navegador, Storage y fuentes/imagenes disponibles.
- **Impacto:** un build verde puede coexistir con solapamientos, enlaces mal posicionados o páginas extra.
- **Certeza:** confirmada como limitación metodológica.
- **Corrección recomendada:** fixtures deterministas, Chromium en copia fuera de OneDrive, captura por página y comprobación de bounding boxes/enlaces.

### P2-02 — Bundle y componente raíz muy grandes

- **Tipo:** rendimiento/mantenibilidad.
- **Evidencia:** `App.jsx` 2.273.598 bytes; `PlannedSessionsSection.jsx` 149.522 bytes; `VideoAnalysisLab.jsx` 61.539 bytes. `vite.config.js` solo separa explícitamente `jspdf`.
- **Impacto:** tiempos de parseo, HMR, errores de integración y mayor probabilidad de regresión.
- **Corrección recomendada:** medir primero; extraer por dominio y usar lazy-loading por pestaña donde no afecte a la experiencia.

### P2-03 — Superficie SQL y archivos administrativos mezclados

- **Tipo:** deuda operativa.
- **Evidencia:** 355 SQL y scripts con sufijos `MANUAL`, `READONLY`, `diagnose`, `repair`, `hotfix`, `verify`.
- **Impacto:** riesgo de ejecutar una reparación puntual como migración, o de no saber qué contrato está instalado.
- **Corrección recomendada:** separar `migrations/`, `verify/`, `diagnostics/` y `historical-repairs/`, conservar hashes y marcar estado de instalación.

### P2-04 — Laboratorio de Videoanálisis aún experimental

- **Tipo:** alcance/arquitectura.
- **Evidencia:** `docs/videoAnalysisPhase0.md` indica inventario, piloto aislado y bloqueo de migración canónica; `src/videoLab` tiene stores/modelos/pruebas locales.
- **Impacto:** no debe tratarse como módulo productivo equivalente al resto ni compartir escrituras sin CAS y RLS verificadas.
- **Corrección recomendada:** completar inventario de producción y piloto en proyecto aislado antes de canonizar datos.

### P3-01 — Codificación y textos mal decodificados

- **Tipo:** calidad/UX.
- **Evidencia:** aparecen cadenas `anÃ¡lisis`, `sesiÃ³n`, `vÃdeo` en `vite.config.js`, `AppAuthShell.jsx`, `pwaUpdateManager.js` y SQL.
- **Impacto:** mensajes y manifest ilegibles; no altera por sí solo la autorización.
- **Corrección recomendada:** normalizar archivos a UTF-8 y añadir `test:encoding` al control de cambios.

### P3-02 — Código inalcanzable y compatibilidad histórica en stores

- **Tipo:** deuda de mantenimiento.
- **Evidencia:** `savePlannedSession` retorna antes de una rama antigua de importación de fotografías (`plannedSessionsStore.js` después del retorno de la respuesta). Hay funciones readiness para contratos opcionales y fallbacks legacy.
- **Impacto:** puede confundir futuras correcciones y reactivar accidentalmente rutas no desplegadas.
- **Corrección recomendada:** documentar y eliminar solo tras verificar producción y tests; no hacerlo durante una incidencia funcional.

## J. Qué funciona según el repositorio

- Cliente Supabase limitado a clave pública; no hay `service_role` en `src`.
- Shell de autenticación con invalidación de generaciones y control de cambios de sesión.
- Contextos CTS seleccionables y comprobación de pertenencia en los flujos principales.
- RPC 03C, guards, snapshots e inmutabilidad de origen de Biblioteca.
- Revisiones CAS propagadas por la mayoría de pasos de Sesiones y validación posterior `assertPlanned03cReload`.
- Protección de cambios sin guardar durante la actualización PWA.
- Pruebas específicas para Memoria, sesiones, realización, PWA, conflictos, tareas, roster y contratos SQL.
- Separación de snapshots históricos respecto de la Biblioteca actual en los modelos de Memoria revisados.

Estas conclusiones son de código y SQL versionado; no sustituyen la comprobación de producción.

## K. Aspectos no verificables en esta fase

1. Estado real de RLS, Storage, triggers, FKs, funciones y grants instalados en Supabase.
2. Correspondencia entre `HEAD`, `origin/main`, Vercel Production y el Service Worker de cada navegador.
3. Datos reales anómalos: pertenencias legacy, snapshots incompletos, archivos huérfanos, revisiones divergentes o sesiones históricas.
4. Rendimiento real con 50/100/200 sesiones, imágenes grandes, móvil y PWA instalada.
5. Render visual final de todos los PDFs/PowerPoints y posición de anotaciones HTTPS.
6. Concurrencia real entre OWNER/STAFF, revocación de permisos y cierre de temporada.

## L. Consultas de solo lectura recomendadas para la siguiente fase

No se ejecutan aquí. Deben realizarse en Supabase SQL Editor y guardar el resultado, sin `service_role` para inferir permisos de usuario:

```sql
-- 1) Inventario de funciones, propietario, seguridad y grants.
select n.nspname as schema_name, p.oid::regprocedure as signature,
       p.prosecdef as security_definer, r.rolname as owner,
       pg_get_functiondef(p.oid) as definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
join pg_roles r on r.oid = p.proowner
where n.nspname = 'public'
  and (p.proname like 'save_planned_%'
       or p.proname like 'planned_%'
       or p.proname like 'can_%'
       or p.proname like 'guard_%')
order by 2;

-- 2) RLS, políticas y triggers de las tablas críticas.
select c.relname, c.relrowsecurity, c.relforcerowsecurity,
       pol.polname, pol.polpermissive, pol.polcmd,
       pg_get_expr(pol.polqual, pol.polrelid) as using_expr,
       pg_get_expr(pol.polwithcheck, pol.polrelid) as check_expr
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_policy pol on pol.polrelid = c.oid
where n.nspname = 'public'
  and c.relname in ('planned_training_sessions','planned_session_slots',
    'planned_session_items','planned_session_player_roster',
    'planned_session_player_availability','training_tasks',
    'training_task_media','club_team_season_players')
order by c.relname, pol.polname;

-- 3) FKs y acciones de borrado.
select conrelid::regclass as child_table, conname,
       confrelid::regclass as parent_table,
       pg_get_constraintdef(oid) as definition
from pg_constraint
where contype = 'f'
  and (conrelid::regclass::text like 'planned_%'
       or confrelid::regclass::text like 'planned_%')
order by child_table, conname;
```

Después deben repetirse las lecturas con casos reales de OWNER, STAFF autorizado, STAFF revocado, PLAYER y temporada cerrada. La cuenta administrativa no demuestra el resultado de `auth.uid()`.

## M. Plan priorizado

### P0 — Antes de nuevas funcionalidades

No hay un P0 confirmado localmente. Si producción muestra exposición o pérdida de datos, congelar publicaciones y ejecutar el inventario de la sección L.

### P1 — Estabilización

1. Crear una matriz de contrato instalada para Sesiones: firmas, grants, RLS, triggers, FKs, versión de validadores y RPC PT409.
2. Especificar el protocolo de guardado parcial: revisión inicial, `partialRevision`, secciones completadas, idempotencia y recuperación. Probar dos usuarios y fallo de cada fase.
3. Mantener pruebas de integración para ambos shells (`LegacyApp`/`CtsWorkspace`) y cada ruta de Análisis Grupal/Memoria.
4. Añadir un identificador de versión de frontend/SW visible en diagnóstico y probar actualización en dos pestañas con cambios sin guardar.

### P2 — Rendimiento y calidad

5. Medir Memoria/PDF con fixtures de 50, 100 y 200 sesiones y límites de imágenes; no optimizar sin datos.
6. Automatizar captura visual de páginas y enlaces con navegador en una ruta temporal fuera de OneDrive.
7. Separar módulos de `App.jsx` y `PlannedSessionsSection.jsx` gradualmente, conservando contratos y pruebas.
8. Ordenar SQL por tipo y registrar migraciones ya instaladas frente a diagnósticos y reparaciones aplicadas.

### P3 — Higiene

9. Normalizar UTF-8 y mantener `test:encoding` obligatorio.
10. Eliminar ramas inalcanzables solo después de comprobar que ningún despliegue depende de ellas.
11. Completar la fase de Videoanálisis en un entorno aislado antes de persistir un modelo canónico.

## N. Conclusión

NEXO CLUB puede considerarse funcionalmente avanzado y preparado para seguir operando en un CTS, pero no debe declararse “estabilizado integralmente” sin cerrar el contrato de guardado compuesto de Sesiones, verificar el esquema/RLS instalado y ejecutar pruebas visuales y de concurrencia en un entorno controlado. La recomendación es congelar nuevas ampliaciones estructurales, realizar primero el inventario de producción y abordar los P1 en el orden indicado.

### Estado final de Git de esta auditoría

- Rama: `main`.
- `HEAD`: `e39c91124effb49cb81e2ecc9031065878efaf5b`.
- `origin/main`: mismo commit.
- Antes de crear este informe, el árbol estaba limpio.
- No se modificaron archivos funcionales ni SQL; queda únicamente este informe nuevo pendiente de registrar en el árbol de trabajo.
