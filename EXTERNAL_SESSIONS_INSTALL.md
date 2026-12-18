# Sesiones externas · instalación y comprobación

## Alcance

En Sesiones aparecen dos pestañas. El archivo externo pertenece a la cuenta autenticada y se consulta por autor, independientemente de los CTS y temporadas. Contiene metadatos de búsqueda, una revisión para el control de concurrencia y un documento JSON con ejercicios, actividades, objetivos, pizarras, distribución, medidas, grupos, participantes manuales y fotografías. Las imágenes se incorporan al documento privado como datos de imagen y se guardan en la misma operación. Se conservan las limitaciones de tipo, tamaño y cantidad de imágenes del editor de Sesiones. Las tareas de Biblioteca se copian al documento, con su contenido y fotografías, y las referencias de jugadores de la plantilla se desprenden de la pizarra inicial para permitir asignar jugadores observados.

La ficha externa utiliza los componentes de edición y el motor de impresión actuales. La impresión permite una o dos hojas A4 horizontales por sesión según el contenido, con el mismo validador de desbordamientos. La exportación conjunta incluye una composición independiente por ficha y se guarda como PDF desde el diálogo de impresión del navegador.

La copia a Tareas exige elegir un CTS autorizado y un objetivo conforme al contrato de Tareas. La creación del borrador propio también exige un CTS abierto, fecha dentro de temporada y microciclo. El borrador utiliza los contratos oficiales de creación, edición, distribución, enlaces, imágenes y sincronización de plantilla. El original queda en el archivo externo. La copia utiliza actividades libres del contrato oficial, incluyendo los textos deportivos, la clasificación, las series, los objetivos y las imágenes. Las pizarras se convierten en imágenes para conservar su representación. Los objetivos que existen en el catálogo autorizado se asignan por nombre y los demás se conservan en texto. La organización general se conserva en las observaciones y los jugadores observados permanecen en la sesión externa. Para editar una pizarra como tarea de Biblioteca, se puede guardar primero la actividad externa en Tareas y utilizar esa nueva tarea en la ficha del equipo.

## Orden de instalación manual

1. Ejecutar `supabase_external_sessions_preflight_READONLY.sql`. Comprobar que la tabla nueva no existe, que `auth.uid()` está disponible y que existen los roles `authenticated` y `anon`.
2. Ejecutar `supabase_external_sessions_MANUAL.sql` en el entorno de destino. La operación es transaccional. Crea una tabla propia, su índice, cuatro políticas RLS por autor y un trigger de revisión. No requiere cambios de tablas oficiales, de objetivos, de plantilla ni de Storage.
3. Ejecutar `supabase_external_sessions_verify_READONLY.sql`. Deben aparecer RLS y RLS forzada activas, cuatro políticas para `authenticated` limitadas al autor, privilegios de edición únicamente en las columnas previstas, y los tres indicadores de acceso anónimo/cambio de autor/cambio de ID en `false`.
4. En una base de datos local o de pruebas con dos identidades de prueba, ejecutar opcionalmente `supabase_external_sessions_privacy_test_LOCAL.sql`. Comprueba creación, lectura, edición y eliminación por el autor, y el rechazo de lectura, edición, eliminación y suplantación por otra cuenta. Revierte toda la transacción. No ejecutar este script en producción.
5. Instalar la versión frontend con los archivos del cambio. Ejecutar `npm run test:external-sessions`, las pruebas de Sesiones y Memoria y `npm run build` en el entorno de instalación.
6. Iniciar sesión con una cuenta de prueba. Crear una sesión externa con título y equipo observado, añadir activación y actividad principal, incluir una tarea de Biblioteca, imágenes, pizarra, objetivos, jugadores manuales y distribución. Guardar, recargar, filtrar, editar, duplicar y exportar una sesión y un lote. Repetir con otra identidad para verificar el archivo privado. Copiar una actividad a Tareas y una sesión al CTS autorizado. Comprobar el borrador y los registros oficiales habituales antes de confirmarlo.

Los contratos oficiales de Sesiones, imágenes, MC, objetivos y Tareas deben estar instalados conforme a las instalaciones anteriores para las operaciones de reutilización. La consulta y edición del archivo externo dependen de la tabla privada nueva.

## Reversión

`supabase_external_sessions_rollback_MANUAL.sql` revoca el acceso desde la aplicación sin borrar datos ni desactivar RLS. Reinstalar la versión frontend anterior. Para recuperar el archivo externo, volver a aplicar únicamente las concesiones `grant select, insert, delete ...` y `grant update (...) ...` de la migración, verificar RLS y reinstalar el frontend correspondiente. No repetir el `create table` sobre una tabla ya existente.

## Archivos

- `src/components/training/ExternalSessionsSection.jsx` — archivo, editor, filtros, selección y acciones.
- `src/components/training/externalSessionTransfers.jsx` — copia a los contratos de Tareas y Sesiones oficiales.
- `src/data/externalSessionsStore.js` — CRUD por autor y revisión.
- `src/utils/externalSessions.js` — modelo, copias, objetivos, participantes manuales y validación.
- `src/components/training/PlannedSessionsSection.jsx` — pestañas y navegación al borrador propio.
- `src/components/training/PlannedSessionDocument.jsx`, `PlannedSessionDistributionBoards.jsx`, `plannedSessionDocument.css` — reutilización del editor y representación externa.
- `src/components/training/PlannedSessionPrint.jsx`, `PlannedSessionBatchPrint.jsx`, `plannedSessionPrint.css`, `src/utils/plannedSessionArtwork.js`, `src/utils/plannedSessionPrintLayout.js` — impresión, identidad y comprobación de desbordamientos.
- `scripts/externalSessions.test.mjs`, `scripts/externalSessionsRuntime.test.mjs` y `package.json` — pruebas del archivo, contratos simulados y composición visual del lote.
- `supabase_external_sessions_preflight_READONLY.sql`, `supabase_external_sessions_MANUAL.sql`, `supabase_external_sessions_verify_READONLY.sql`, `supabase_external_sessions_rollback_MANUAL.sql`, `supabase_external_sessions_privacy_test_LOCAL.sql` — instalación, diagnóstico, verificación, prueba transaccional y reversión.

Las pruebas locales no ejecutan SQL remoto. La validación efectiva de las políticas con dos cuentas reales queda pendiente de la instalación y de la prueba funcional de RLS en un entorno autorizado.

## Resultados de validación local

- Archivo externo: persistencia y revisión contra API simulada, conflicto de edición, duplicación independiente, aislamiento por autor y metadatos de búsqueda. Transferencia a Tareas y a borrador oficial mediante contratos simulados, comprobando la autorización, nuevos identificadores, contenido guardado y ausencia de confirmación oficial.
- Navegador Chrome: creación, selección de tarea guardada, apertura de pizarra, adjunto de imagen, objetivos múltiples, guardado, reapertura del archivo y edición.
- Impresión: lote con dos fichas, dos páginas cada una, cuatro páginas PDF A4 horizontales y validación de desbordamientos. Cada ficha tiene la identidad del equipo observado.
- Regresiones: `test:session-appearance`, `test:session-activity-images`, `test:session-deletion`, `test:session-numbering`, `test:session-realization`, `test:session-mc-manual`, `test:season-memory` y `test:free-activity-classification` superadas. Pruebas de distribución y capacidad de impresión superadas.
- La batería `test:training-tasks` se detuvo en `trainingTaskEditorUx.test.mjs:19`. La aserción espera una cuadrícula `grid gap-3 sm:grid-cols-2 xl:grid-cols-4` que ya no existe en `TrainingTasksSection.jsx` en HEAD. El componente y esa prueba se han mantenido. Las pruebas restantes de detalle y auditorías SQL de Tareas se ejecutaron por separado y pasaron.
- Build de producción correcto. Las advertencias de Vite sobre tamaño de chunks y Browserslist quedan registradas. `git diff --check` correcto.

No se ha aplicado SQL remoto, creado ningún commit, enviado cambios a un remoto ni desplegado la aplicación.
