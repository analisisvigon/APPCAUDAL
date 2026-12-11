# NEXO CLUB · Auditoría 2C y 2D

## Resumen ejecutivo

Base `97fc2ca`, con el árbol inicialmente limpio. La revisión confirmó tres P1 corregibles con cambios locales. Inicio podía iniciar cargas superpuestas al recuperar el foco. Sesiones repetía lecturas de multimedia y de Biblioteca. La exportación de Memoria volvía a consultar la plantilla ya cargada en la misma operación. No se reprodujo un P0. El expediente se puede cerrar con una comprobación breve de los tres recorridos. No necesita migraciones ni servicios adicionales.

La incidencia previa de CPU de Supabase se toma como antecedente. Se conserva la coordinación autenticada, la reutilización inicial de partidos, jugadores y equipos, las cachés de Rendimiento, los filtros CTS, la precaché PDF y las protecciones de reintento. El histórico de la incidencia, los planes de PostgreSQL y las métricas de producción quedan fuera de las mediciones de este informe.

## Hallazgos y decisiones

| Prioridad | Área | Evidencia y decisión |
| --- | --- | --- |
| P1 corregido | Principal · Foco | El listener de `App.jsx` invalidaba el coordinador y creaba una clave por evento. Invalidar impide aplicar el resultado antiguo, pero las peticiones siguen ejecutándose. Cada refresco podía lanzar hasta 14 lecturas en paralelo. Ahora el foco del mismo contexto comparte la operación pendiente y, si ya terminó, espera 30 segundos desde que terminó para volver a solicitar datos. La primera carga y el cambio de cuenta, CTS o versión de datos mantienen su propio ciclo. |
| P1 corregido | Sesiones y Biblioteca · Multimedia | Al abrir el selector, `plannedSessionsStore.js` consultaba todas las filas multimedia y volvía a consultar las imágenes por separado. Ahora usa una sola lectura multimedia paginada por cada grupo de resultados, con orden estable. Al abrir una ficha con imágenes ya referenciadas por el snapshot, la consulta a Biblioteca se reserva a las tareas que necesitan el recurso anterior como alternativa. Los objetos privados se siguen firmando al leerlos bajo los permisos existentes. |
| P1 corregido | Memoria · Exportación | `SeasonMemoryPanel.jsx` cargaba `loadSeasonMemoryPlayers` y después solicitaba datos individuales sin pasar el conjunto acreditado, lo que volvía a ejecutar la carga desde `realData.js`. La exportación completa y la selectiva de Jugadores pasan los UUID ya acreditados y el intervalo CTS, igual que hace la vista web. Se conserva la revalidación antes de la descarga. |
| P2 | Principal · Volumen de datos | La carga de Inicio aún lee eventos y estadísticas con proyecciones amplias, y la actividad reciente usa catálogos de identidades para resolver nombres. Algunas lecturas coinciden con datos de `loadPartidos`, aunque sus consumidores y el tratamiento de errores difieren. Limitar ventanas o reutilizar datos adicionales exige comprobar el efecto sobre los indicadores y el histórico. Priorizar solo con trazas de volumen y frecuencia. |
| P2 | Plantilla | El acceso se resuelve por CTS y se protege frente a respuestas obsoletas. En `LegacyApp`, las prioridades de capitanes pueden volver a consultarse cuando cambia el array de jugadores. Antes de reducir dependencias, comprobar qué actualizaciones cambian la identidad de la plantilla y cuáles cambian solamente su presentación. |
| P2 | Sesiones y Tareas · Catálogos e imágenes | El selector sigue trayendo pizarras para todas las tareas visibles y firma las imágenes necesarias por objeto. Biblioteca de Tareas agrupa las consultas por IDs y recupera media y feedback. Cargar el contenido pesado al seleccionar la tarea o firmar en lote podría ayudar si la galería crece. Verificar primero permisos efectivos y casos de objetos ausentes. |
| P2 | Competición y Análisis táctico | La carga principal mezcla cabeceras con goles, cambios de sistema y eventos. Abrir la ficha PRE vuelve a leer un conjunto de datos para ese partido. `App.jsx` concentra lógica de análisis, navegación, edición y exportación. Medir una visita a PRE, POST y Análisis antes de separar las lecturas o memorizar cálculos. Las pruebas estáticas no indican la frecuencia de renderizado. |
| P2 | Rendimiento | Hay caché de periodos y meses. La carga 4B obtiene las sesiones por conjunto de IDs y el catálogo SQL incluye índices CTS/fecha de Wellness y RPE en 4D, además de índices de jugador y fecha. No se encontraron evidencias locales que justifiquen otro índice. El coste real del filtrado y de las funciones RLS necesita estadísticas o planes del entorno efectivo. |
| P2 | Calendario y microciclos | La navegación semanal consulta plan, carga y recuperación con efectos separados y protecciones frente a cambios de contexto. El listado de temporada se usa para la vista mensual. Con el uso actual, falta evidencia para paginar las ventanas o consolidar esos resultados. Se mantiene la separación entre semana natural y microciclo manual. |
| P2 | Memoria · Captura y PDF | Las lecturas principales ya filtran CTS y se paginan. La exportación selectiva evita cargar las fichas imprimibles cuando Sesiones queda fuera. La exportación extensa todavía acumula datos de sesiones, documentos e imágenes, aunque captura fichas secuencialmente. Los tests sintéticos prueban contenido y páginas. El pico de memoria y los bloqueos del navegador a escala de temporada completa no se midieron en esta intervención. |
| P2 | Videoanálisis y paquetes | El laboratorio y el componente autorizado de Videoanálisis ya se cargan mediante `React.lazy`. PowerPoint y la captura HTML de Memoria también tienen importaciones diferidas. jsPDF permanece como dependencia estática y en la precaché según la regresión PDF/PWA existente. Convertirlo en otra descarga diferida requiere probar actualización, red intermitente y exportación sin conexión. |
| P2 | Arquitectura y migraciones | `App.jsx` tiene 38.760 líneas y dos shells deportivos. Se contaron 376 archivos SQL versionados de migración, inventario, verificación, ensayo o reversión. Un orden alfabético no representa el orden de instalación. Se aplaza consolidar los shells y el historial SQL. |
| P3 | Instrumentación | Si reaparece la incidencia de CPU, correlacionar el intervalo y la operación observada con el panel existente y con los recuentos de peticiones del navegador. La ejecución de esta auditoría no añade telemetría ni sondeos. |

## Mediciones y límites

| Medida | Antes | Después | Método |
| --- | ---: | ---: | --- |
| Diez focos durante una misma carga de Inicio | 11 tandas que podían iniciarse, incluida la inicial | 1 tanda observada | Recuento por el listener anterior y prueba del coordinador con diez focos, reloj simulado y respuesta pendiente. Una vez superados los 30 s, la prueba confirma otra carga y el cambio de CTS inicia su propia lectura. |
| Peticiones de filas multimedia del selector con menos de 500 recursos | 2 | 1 | Dos caminos de lectura en el código original. Una consulta observada en la prueba del store. Con 501 recursos se prueban dos páginas y se recupera el vídeo de la segunda página. |
| Accesos a tablas de Biblioteca al abrir imágenes ya referenciadas | 1 a `training_tasks` y hasta 1 a multimedia si la tarea seguía visible | 0 | Recorrido original comparado con mock de una ficha histórica. El caso mixto consulta solo los IDs que requieren alternativa. |
| Cargas de la plantilla acreditada por exportación completa o selectiva de Jugadores | 2 con el recorrido normal y el fallback a plantilla | 1 | Seguimiento de las llamadas del panel y condición `individualOptions` del servicio. Una invocación puede abarcar varias consultas paginadas. |
| Tiempo de build local | 33,18 s | 32,95 s | Una ejecución antes y otra después. Sin inferencia de mejora de tiempos. |
| Bundle principal de STAFF | 2.868,43 kB / 786,99 kB gzip | 2.868,96 kB / 787,23 kB gzip | Artefactos Vite de ambos builds. `index` pasa de 567,14/154,86 kB a 567,14/154,85 kB y `pdf-generator` permanece en 391,02/129,05 kB. |

El muestreo local cuenta peticiones y tamaño de artefactos. No mide tiempo de navegación de usuarios, consumo de CPU o memoria de Supabase, duración de consultas, picos de memoria de navegador o renderizados React en producción. No se obtuvo un `EXPLAIN` remoto. Las pruebas de layout y exportación usan el entorno local y sus fixtures.

## Arquitectura y evolución

- `AppAuthShell` carga el paquete de STAFF dinámicamente. El `App` elige `CtsWorkspace` cuando recibe `selectedCtsId` y `LegacyApp` en el otro recorrido. Ambos muestran partes del producto y todavía mantienen estados y entradas UI propios. El aislamiento del shell PLAYER se comprobó con los tests ya existentes.
- El análisis local del grafo estático encontró 363 módulos de código de `src`, excluidas las pruebas, y 794 aristas de imports/reexports relativos resueltos, sin ciclos detectados. El análisis no cubre imports dinámicos, aliases, ciclos lógicos por callbacks ni retroalimentación entre efectos React.
- El siguiente cambio funcional importante puede extraer primero una lectura o un flujo completo con pruebas en ambos shells. Centralizar el contrato del dato antes que la navegación. Después de acreditar paridad de Inicio, Plantilla, Sesiones y Competición, trasladar responsabilidades de `App.jsx` módulo a módulo. Mantener el estado local para pestañas y formularios y reutilizar el coordinador y los servicios CTS para datos compartidos.
- Para una nueva instalación, mantener un registro de dependencias y estado de cada paquete SQL. Clasificar instalación, diagnóstico, verificación y reversión. Conservar los archivos históricos como referencia y evitar inferir qué se aplicó en producción por su mera presencia en Git.

## Archivos y pruebas

| Archivos | Cambio |
| --- | --- |
| `src/App.jsx`, `src/utils/authenticatedDataLoad.js`, `src/utils/authenticatedDataLoad.test.js` | Refresco por foco y regresiones de concurrencia y cambio de ámbito. |
| `src/data/plannedSessionsStore.js`, `src/data/plannedSessions03cStore.test.js`, `src/data/plannedSessionLibraryOriginalImages.test.js` | Una lectura multimedia paginada y respaldo limitado a las tareas sin referencia histórica aplicable. Pruebas de recuento y cobertura. |
| `src/seasonMemory/SeasonMemoryPanel.jsx` | Reutilización de la plantilla acreditada en ambas rutas de composición. |

Pasaron `test:app-auth`, `test:recent-activity`, `test:performance-load`, `test:match-calendar`, `test:session-numbering`, `test:session-activity-images`, `test:season-memory` y las pruebas directas de coordinación, selector 03C, referencias de imágenes y PDF/PWA de producción. Pasaron `npm.cmd run build` y `git diff --check`. El build sigue avisando del tamaño de los chunks y de la antigüedad de Browserslist. Las auditorías que inspeccionan SQL son estáticas.

## Cierre

1. Revisar el diff y este informe. No hay SQL que instalar ni revertir para 2C/2D.
2. En la primera comprobación funcional autorizada, abrir Inicio y alternar el foco durante la carga. Comprobar en Red que hay una sola tanda para el mismo contexto. Tras 30 segundos desde el final de una carga, otro foco puede refrescar. Cambiar de equipo o temporada y confirmar que inicia una lectura nueva.
3. Abrir el selector de Biblioteca en Sesiones con fotos y vídeos. Comprobar ambos tipos de recurso, reabrir una ficha histórica y verificar que las fotos se conservan. Exportar Memoria completa y solo Jugadores para comprobar el mismo conjunto de jugadores acreditados.
4. Cerrar la fase si los tres recorridos coinciden. Volver a medir solo si reaparece CPU elevada, si crece el tiempo de respuesta o si el volumen de la temporada hace inviable una exportación. Ante una regresión, registrar intervalo, ruta, número de peticiones y equipo/temporada antes de proponer otro cambio.
