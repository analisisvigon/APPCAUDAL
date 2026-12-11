# NEXO CLUB · Auditoría 3A y 3B de funcionalidad y experiencia de usuario

## Resumen ejecutivo

Base `74d0bb1`, con el árbol inicialmente limpio. La revisión siguió los recorridos diarios del cuerpo técnico y sus variantes de lectura histórica. En el alcance revisado no se reprodujo un P0. Se corrigieron dos familias de P1: salidas que podían descartar borradores sin aviso y la gestión de errores y resultados parciales en la exportación de Memoria. La fase queda preparada para el cierre documental tras una comprobación breve con OWNER y STAFF. No requiere migraciones.

## Hallazgos y correcciones

| Prioridad | Recorrido | Evidencia y resultado |
| --- | --- | --- |
| P1 corregido | Sesiones, Microciclos y Tareas · Borradores | En `LegacyApp` había un acceso de navegación que cambiaba `activeTab` directamente. Los enlaces de un microciclo a sesión, partido y rendimiento también evitaban la confirmación. Tareas avisaba al cerrar el editor o recargar, pero no al abandonar el módulo. Ahora los accesos afectados consultan el control de salida y solo abren el destino si se confirma. Tareas comunica también si tiene una experiencia POST pendiente. `CtsWorkspace` protege este borrador al cambiar de pestaña o espacio. |
| P1 corregido | Memoria · Reintento, cancelación y lectura | Tras `generationError` la exportación completa y la selectiva exigían `ready`, dejando el botón bloqueado. La exportación selectiva podía sustituir el modelo visible por un conjunto que carecía de datos de otros capítulos, y el encabezado mostraba dos botones de exportación personalizada. Se habilita el reintento con el contexto cargado, se usa un solo botón y se conserva el modelo visible. Solo se admite una exportación completa o selectiva a la vez. Al cerrar o cambiar de contexto, se invalida la operación anterior. El montaje en desarrollo vuelve a marcar el componente activo tras el ciclo de efectos de StrictMode. |
| P2 aplazado | Navegación del espacio histórico | `AppAuthShell` puede montar un `CtsWorkspace` de alcance reducido. Su menú contiene pantallas con un mensaje de adaptación pendiente. La ruta diaria de `LegacyApp` tiene las vistas completas. Cambiar etiquetas, ocultar entradas o trasladar pantallas supondría una decisión de navegación. Se conserva el acceso de consulta existente. |
| P2 aplazado | Memoria · Comprensión del informe | En la misma cabecera siguen disponibles el informe de partidos y la exportación completa o selectiva. Si el personal confunde su alcance en la revisión, podrán ajustarse los textos de ayuda. Los ficheros PDF se conservan según las opciones actuales. |
| P3 aplazado | Densidad y estilo | Los tamaños de controles y la jerarquía varían entre módulos. No se reprodujo un impedimento atribuible solo a esos estilos. Las iteraciones futuras deberán partir de una tarea concreta en la que la interfaz impida o dificulte actuar. |

## Cobertura por módulo

La columna de ejecución recoge pruebas locales de lógica, render, fixtures o servicios simulados. La inspección de código identifica rutas y condiciones. Ninguna de ellas equivale por sí sola a una sesión autenticada de producción.

| Módulo | Ejecución o inspección realizada | Mejora futura aplazada |
| --- | --- | --- |
| Principal | Se ejecutaron los tests de actividad reciente. Se revisó el montaje de Inicio y el acceso a Memoria en `App.jsx`. | P3. Ajustar densidad de accesos solo si se detecta un problema de lectura en un dispositivo habitual. |
| Plantilla | Pasaron simulaciones CTS de alta, incorporación, baja y lectura histórica, además de las pruebas de perfil y avatar. Revisado el uso de identidad y temporada en cada acción. | P2. Revisar la presentación conjunta de filtros cuando la plantilla crezca. |
| Calendario | Pasaron agrupación, tarjetas, filtros de calendario y fechas. Se revisaron accesos entre Calendario, Sesiones, PRE y Microciclos. | P3. Revisar densidad de etiquetas de la vista mensual con fixtures de una semana cargada. |
| Microciclos | Pasaron MC manual, copia y carga/recuperación colectiva en fixtures. La prueba de navegación ejecuta la confirmación y verifica que cancelar no abre el destino. | P2. Revisar las instrucciones de edición del plan si es necesario distinguir mejor plan y sesión. |
| Sesiones | Pasaron realización, disponibilidad, vídeos, paginación lógica y lotes. Se revisaron impresión, guardado, plantillas congeladas y bloqueos de edición. | P2. Afinar mensajes de recuperación solo frente a errores observados en el uso real. |
| Biblioteca de Tareas | Pasaron constructor, ámbito compartido, adjuntos, filtros, POST y render del detalle. Se ejecutó el control de salida con borrador pendiente. | P3. Revisar densidad de filtros en móvil si se dificulta recuperar tareas. |
| Competición | Pasaron filtros, marcador y estados. Se siguieron la carga contextual de partidos y el formulario de alta en `App.jsx`. | P2. Revisar con casos reales la nomenclatura de tipos y estados al comparar temporadas pasadas. |
| PRE y POST | Pasaron el plan de partido, sustituciones y lectura de estados. Se inspeccionaron rutas del editor PRE/POST, eventos y registro delegado. | P2. Revisar el texto de confirmación de los cambios guardados por separado cuando haya incidencias. |
| Convocatorias y alineaciones | Pasaron `test:stats-callup` y las pruebas simuladas del once PRE, incluidos huecos y fallo parcial. | P3. Acortar pulsaciones al corregir varias plazas si se acredita una necesidad. |
| Análisis individual y colectivo | Pasaron pruebas de perfil, Análisis Grupal de competición y entrenamientos. Se verificó por código la selección entre las dos pestañas y el contexto de la agrupación. | P2. Revisar cuándo se distingue «sin datos» de «cero» en pantalla con un caso operativo de cada módulo. |
| Scouting de rivales | Pasaron persistencia y modelos con mocks. Se inspeccionaron Equipos, Perfiles y el acceso al análisis del rival. | P3. Revisar etiquetas de navegación con usuarios habituales antes de renombrarlas. |
| Biblioteca ABP | Pasaron persistencia del laboratorio y protección frente a una versión anterior. Revisados su punto de acceso y el flujo de editar, guardar y volver a la galería. | P2. Unificar avisos de borrador de otros editores solo tras un caso concreto de pérdida inadvertida. |
| Rendimiento | Pasaron RPE, carga, periodos y el render local STAFF/PLAYER. Revisadas las entradas desde el menú y Microciclos. | P2. Revisar la presentación de estados sin registro con datos reales de temporadas antiguas. |
| Fisioterapia | Pasaron CRUD simulado, filtros, validaciones de formulario y cobertura de navegación por código. | P3. Revisar el cierre voluntario del modal y la legibilidad móvil si los usa el personal en campo. |
| Memoria | Pasaron el compositor con PDF sintético, el render del encabezado y la ejecución del manejador selectivo con fallo, reintento, pulsación duplicada y descarga simulada. | P2. Comprobar densidad de las fichas y comportamiento del selector en móvil cuando haya una prueba de uso. |
| Videoanálisis | Pasaron modelo, asociación con partido, persistencia local simulada y huella de archivo. Está condicionado a la experiencia local habilitada; no se simuló la carga completa de vídeo en el navegador. | P2. Comprobar reapertura de un vídeo local del cuerpo técnico durante la validación final, si el laboratorio se usa. |
| Configuración | Revisados el shell de acceso, selector de espacio, opciones contextuales y actualización PWA. Pasaron pruebas de identidad, aislamiento PLAYER y del aviso PWA. No se identificó un módulo de configuración general equivalente en ambos shells. | P3. Documentar dónde se encuentran los ajustes contextuales si el personal tiene dificultades para encontrarlos. |

## Pruebas y archivos

- Regresiones directas `src/components/navigation/appNavigation.test.js` y `src/seasonMemory/seasonMemoryNavigation.test.js`. La primera ejecuta el control real de salida extraído de `App.jsx`; la segunda ejecuta el manejador selectivo con dobles de red y renderiza el encabezado con React. `src/utils/matchPlanWorkspace.test.js` actualiza la comprobación que sigue verificando que el cambio de módulo pasa por el control de plan PRE.
- Suites ejecutadas `test:recent-activity`, `test:roster-cts`, `test:match-calendar`, `test:session-mc-manual`, `test:session-realization`, `test:stats-callup`, `test:match-plan`, `test:competition-filters`, `test:match-status`, `test:canonical-substitutions`, `test:group-training`, `test:group-analysis`, `test:player-profile-ux`, `test:rival-scouting`, `test:set-piece-laboratory`, `test:training-tasks`, `test:performance-load`, `test:physio`, `test:season-memory`, `test:video-lab`, `test:app-auth` y `test:pwa`. Las comprobaciones de SQL en estas suites son estáticas.
- Código modificado `src/App.jsx`, `src/components/training/TrainingTasksSection.jsx`, `src/seasonMemory/SeasonMemoryPanel.jsx` y `src/seasonMemory/SeasonMemoryNavigation.jsx`. Los cambios se limitan a navegación con borradores y controles de exportación. No hay cambios en formatos de PDF, reglas deportivas, vistas publicadas de PLAYER ni en el backend.
- Pasaron el build de producción y `git diff --check`. El build conserva los avisos de tamaño de paquetes y antigüedad de Browserslist. Las pruebas lógicas de `test:session-appearance` pasaron hasta el primer script de navegador. Las comprobaciones visuales de aparición, paginación y PDF de Tareas quedaron bloqueadas antes de iniciar Chrome por `Access is denied` de esbuild. El fallo se repitió en una copia temporal fuera de OneDrive, también con rutas absolutas. Queda pendiente la inspección visual real indicada en el paso 3.

## Comprobación manual única de cierre

1. Con OWNER y un STAFF autorizado, entrar en Inicio, abrir el equipo habitual y consultar una temporada cerrada. Confirmar que el histórico permite las lecturas previstas, que su edición queda protegida y que al volver se recupera el contexto de trabajo.
2. Con registros de prueba o borradores locales, cambiar una tarea o su experiencia POST y un plan de microciclo. Salir por el menú y por un acceso directo. Comprobar que cancelar conserva los cambios y que confirmar abre el destino. Abrir la sesión y el PRE del partido desde su acceso habitual, revisar convocatoria y volver a la lista.
3. En escritorio y móvil, abrir Memoria, exportar un capítulo y comprobar que el resto de capítulos siguen mostrando sus datos. Verificar que se puede reintentar tras un fallo y cancelar sin descarga tardía. Revisar un PDF de Sesión y otro de Tareas con una pizarra o fotografía. Si se usa Videoanálisis local, abrir y reabrir un clip pequeño en el laboratorio.

Si estos tres recorridos pasan, cerrar la auditoría. Los P2 y P3 quedan como referencia y no condicionan el cierre.
