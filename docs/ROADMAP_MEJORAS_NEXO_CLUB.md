# NEXO CLUB · Roadmap de mejoras aplazadas

Este registro consolida los hallazgos P2 y P3 de la auditoría. P2 identifica mejoras con un beneficio operativo concreto si se cumple su condición de entrada. P3 agrupa ajustes opcionales. La prioridad expresa utilidad para el OWNER y tres STAFF del equipo principal, sin calendario comprometido.

Las tablas recogen trabajo técnico y refinamientos de flujos existentes. Las nuevas capacidades deportivas se gestionan como decisiones independientes de producto al final del documento. Los pendientes de comprobación del cierre figuran en el [informe final](AUDITORIA_NEXO_CLUB_FINAL.md).

## Seguridad y mantenimiento

| Prioridad | Módulo | Mejora y criterio de entrada |
| --- | --- | --- |
| P2 | Supabase | Mantener un registro de migraciones efectivas y capturas previas con firma, DDL, ACL y configuración. Incorporar el literal de `has_authorized_staff_scope()` cuando se disponga del resultado del preflight. Ensayar el cierre y su reversión si existe un entorno aislado disponible para un cambio de alto impacto. |
| P2 | Catálogos legacy y Fisio | Acreditar club de procedencia, ámbito compartido y permisos por fila antes de extender esos catálogos y los flujos de club único a otros clubes. |
| P2 | Storage | Revisar la lectura pública si cambia el requisito de privacidad. Inventariar rutas, consumidores y PDFs antes de hacer privados los buckets o cambiar el acceso. |
| P2 | PLAYER | Validar permisos de lectura individual y mantener aislada la carga colectiva hasta poder acreditar CTS, periodo y tamaños de muestra seguros. Tratar la activación como un cambio independiente. |

## Integridad de datos

| Prioridad | Módulo | Mejora y criterio de entrada |
| --- | --- | --- |
| P2 | Sesiones | Evaluar un comando transaccional para las fases de guardado que deban confirmarse juntas si reaparecen guardados parciales. Mantener CAS, identidad del intento y un tratamiento específico de Storage. |
| P2 | Competición | Incorporar revisión para el campo, once o ficha que sufra sobrescrituras reales entre usuarios. Revisar la conservación del historial de sanciones si cambian los requisitos tras eliminar un partido. |
| P2 | Plantilla | Acreditar referencias de competición, scouting, CTS, etapas y snapshots antes de plantear la fusión global de perfiles con historial. |
| P2 | Rendimiento y Fisioterapia | Si se reproduce una sobrescritura, definir el orden de respuestas de Google Forms y la precedencia de correcciones manuales. Valorar CAS de Fisio cuando dos usuarios editen el mismo tratamiento. Conservar los registros históricos sin CTS hasta disponer de evidencia individual. |
| P2 | Memoria | Revisar un identificador de versión persistente para selecciones de vídeo si se reproduce un conflicto vacío–editado–vacío. Definir recuperación tras un fallo de clasificación competitiva entre Storage y PostgreSQL si vuelve a ocurrir. |
| P3 | Archivos de Tareas y Sesiones | Inventariar huérfanos y automatizar su limpieza si existe una cola operativa que lo justifique. Eliminar únicamente objetos con procedencia comprobada y sin referencias vivas. |

## Rendimiento

| Prioridad | Módulo | Mejora y criterio de entrada |
| --- | --- | --- |
| P2 | Principal, Competición y Análisis | Medir proyecciones amplias, lecturas repetidas y renderizados en los recorridos diarios. Reducir campos, ventanas o lecturas de eventos cuando las trazas identifiquen un coste y las pruebas preserven los datos históricos y los indicadores. |
| P2 | Plantilla | Medir cuándo se recarga la prioridad de capitanes y distinguir cambios de pertenencia de cambios de presentación antes de reducir dependencias. |
| P2 | Sesiones y Tareas | Medir carga de pizarras, multimedia y firma de objetos. Valorar carga a demanda o firma agrupada si el volumen compromete el uso y se mantienen RLS y estados de archivos ausentes. |
| P2 | Calendario, Microciclos y Rendimiento | Medir por contexto las consultas semanales y mensuales; ajustar ventanas e índices a partir de consultas repetidas y planes efectivos. |
| P2 | Memoria y PDF/PWA | Medir tiempo, memoria y cancelación de memorias extensas en navegador. Valorar volúmenes o recursos diferidos si el límite aparece. Cualquier cambio en la carga de jsPDF se supedita a probar actualización PWA y exportación con red intermitente. |
| P3 | Observabilidad | Si reaparece CPU elevada, correlacionar el intervalo y el flujo con el panel de Supabase y el recuento de peticiones del navegador. Evitar instrumentación permanente hasta identificar qué dato hace falta. |

## Arquitectura

| Prioridad | Módulo | Mejora y criterio de entrada |
| --- | --- | --- |
| P2 | `App.jsx` y navegación | Extraer una responsabilidad cuando cambie el módulo correspondiente. Acreditar paridad y aislamiento de contextos entre `LegacyApp` y `CtsWorkspace` antes de trasladar una ruta de producción. |
| P2 | SQL y despliegues | Clasificar migraciones, diagnósticos, verificadores, reversión y reparaciones aplicadas. Documentar dependencias y estado instalado junto con el commit compatible. |
| P3 | Repositorio y componentes | Revisar código de compatibilidad antes de retirarlo. Corregir codificación y textos en el archivo afectado cuando se trabaje en esa pantalla. |

## Funcionalidad y experiencia de usuario

| Prioridad | Módulo | Mejora y criterio de entrada |
| --- | --- | --- |
| P2 | Histórico y Configuración | Revisar los mensajes de pantallas aún no adaptadas del espacio histórico y documentar los ajustes contextuales si el personal tiene dificultades para encontrarlos. Cambiar navegación requiere una decisión específica. |
| P2 | Sesiones, Microciclos, PRE/POST y ABP | Afinar los avisos de guardado parcial, recuperación y borradores cuando un caso real muestre ambigüedad. Ampliar confirmaciones únicamente a recorridos donde se reproduzca pérdida inadvertida. |
| P2 | Análisis y Rendimiento | Clarificar estados de datos incompletos, «sin registro» y valor cero con ejemplos del equipo y de temporadas anteriores. |
| P2 | Memoria | Diferenciar el alcance de los botones de informe de partidos, Memoria completa y exportación selectiva si el cuerpo técnico confunde su resultado. Retomar la prueba visual automatizada cuando el entorno pueda ejecutarla y comprobar móvil en el mismo recorrido. |
| P2 | Videoanálisis | Comprobar la reapertura de clips locales en el flujo real del personal si se usa el laboratorio. Mantener la decisión de trabajar sin subir vídeos completos. |
| P3 | Plantilla, Tareas y Calendario | Ajustar filtros, etiquetas y densidad en móvil si se documenta una tarea lenta o ilegible. |
| P3 | Convocatorias, Scouting y Fisio | Reducir pulsaciones o revisar nombres, etiquetas y cierre de formularios cuando la observación con el personal lo justifique. |

## Capacidades deportivas futuras

La ampliación de Videoanálisis más allá de la experiencia local, la apertura real de PLAYER, la extensión a más clubes y los cambios de reglas competitivas requieren su propia decisión de alcance, pruebas y autorización. Son decisiones de producto con dependencias técnicas en las tablas anteriores. El cierre de auditoría no les asigna fechas ni prioridad de desarrollo.
