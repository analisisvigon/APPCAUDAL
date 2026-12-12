# NEXO CLUB · Objetivos de entrenamiento V1

## Fase 1 · Catálogo y persistencia

El catálogo es una propuesta metodológica del club. Los objetivos complementan tipología, fase y momento del juego. La primera fase guarda exclusivamente familias y objetivos del catálogo. La selección de un ejercicio sigue siendo opcional y el selector reutilizable admite cero o varios UUID y un principal opcional. La persistencia de esa selección en ejercicios se reserva para la Fase 2.

### Modelo y permisos

| Objeto | Contrato |
| --- | --- |
| `training_objective_families` | Familia identificada por UUID y `team_id`, con nombre, descripción, autoría, fechas, orden, revisión y archivado. |
| `training_objectives` | Objetivo identificado por UUID, con los mismos metadatos. La FK compuesta `(family_id, team_id)` exige una familia del mismo equipo. No hay borrado de catálogo desde clientes. |
| Nombres y orden | La unicidad se aplica por equipo y por tipo de registro. La clave normalizada convierte a minúsculas, quita acentos combinantes y colapsa espacios. El nombre mostrado conserva su ortografía. Se usa orden numérico más nombre e ID como desempates. |
| Catálogo inicial | 11 familias y 121 objetivos aprobados. OWNER lo carga expresamente en el equipo elegido. Las claves de origen estables y `ON CONFLICT DO NOTHING` conservan IDs, nombres, descripciones, orden y archivado de filas ya existentes. Una colisión por nombre conserva el registro previo. Se omiten las altas dentro de una familia archivada. |

La referencia de acceso es el mismo equipo que en la Biblioteca compartida de Tareas. La autorización se acredita con el CTS, pero se guarda `team_id`. Así se reutiliza el catálogo cuando cambia la temporada. La Biblioteca de Tareas conserva su ámbito personal y su compartición actual. Para objetivos de tareas personales utilizadas en varios equipos, la fase siguiente deberá determinar el catálogo por el contexto en el que se seleccionan y guardar el alcance de cada relación.

- **OWNER activo.** Consulta el equipo autorizado. Con un CTS abierto y activo puede crear, renombrar, editar descripciones, cambiar familia u orden, archivar y reactivar. Solo OWNER puede cargar el catálogo inicial. Para archivar una familia primero deben trasladarse o archivarse sus objetivos activos.
- **STAFF activo y autorizado.** Consulta y puede crear familias y objetivos con un CTS abierto y activo del equipo. Las actualizaciones de registros ya creados se reservan a OWNER, incluidas las filas creadas por el propio STAFF. La selección de objetivos no requiere modificar el catálogo.
- **PLAYER, anon, STAFF revocado y usuarios de otros ámbitos.** El catálogo se protege con RLS y privilegios explícitos. El rol `admin` no se habilita en esta fase porque el contrato aprobado enumera OWNER y STAFF. Las tablas no conceden escritura directa a clientes. Las RPC derivan equipo y autor de la sesión autenticada, bloquean la temporada y la autorización y usan `PT409` si se intenta guardar una revisión obsoleta. Una temporada cerrada no sirve de autorización para mutar.

### Interfaz

`Biblioteca → Objetivos de entrenamiento` abre el catálogo agrupado por familias, con búsqueda y filtros de familia y estado. El editor permite crear, ordenar, editar y archivar según permiso. `TrainingObjectiveSelector.jsx` ofrece selección múltiple, eliminación y principal opcional sin límite artificial, con creación en el propio formulario. El padre debe entregar la lista actualizada al persistir un objetivo. Un UUID seleccionado que se archive se sigue mostrando cuando el consumidor facilita la fila archivada. El formulario puede iniciar vacío.

### Instalación y verificación

1. En Supabase SQL Editor ejecutar [`supabase_training_objectives_v1_preflight.sql`](../supabase_training_objectives_v1_preflight.sql). Comprobar UTF-8 y los tres contratos de Biblioteca y CTS en `true`. Identificar el CTS abierto y activo del equipo destinatario con OWNER activo. Si aparecen objetos de Objetivos instalados, comprobar que corresponden a esta versión antes de repetir la instalación.
2. Revisar y ejecutar completo [`supabase_training_objectives_v1.sql`](../supabase_training_objectives_v1.sql) como administrador. La transacción instala tablas, RPC y RLS. El catálogo inicial sigue vacío hasta que OWNER lo cargue en el equipo elegido.
3. Ejecutar [`supabase_training_objectives_v1_verify.sql`](../supabase_training_objectives_v1_verify.sql). La primera consulta debe devolver todos los indicadores en `true`. Antes de cargar datos, la segunda no devuelve filas para ese equipo.
4. Después de habilitar el frontend por el proceso de publicación habitual, entrar como OWNER en `Biblioteca → Objetivos de entrenamiento`, seleccionar el CTS abierto correcto y pulsar **Cargar catálogo inicial**. Repetir el verificador. Para un equipo vacío de partida deben aparecer 11 familias y 121 objetivos de origen. Si había nombres propios coincidentes o familias archivadas, contrastar las omisiones con el catálogo antes de interpretarlas como un fallo.
5. Comprobar en el navegador que STAFF autorizado ve el catálogo y puede crear. Verificar los controles de edición de OWNER y la lectura desde otra temporada autorizada del mismo equipo. Una temporada cerrada mantiene lectura cuando corresponde y bloquea escritura. Para validar identidades, duplicados, revisiones y la repetición de la semilla con escrituras de prueba, usar [`supabase_training_objectives_v1_authenticated_test.sql`](../supabase_training_objectives_v1_authenticated_test.sql) **solo en una base aislada**, con cuentas de prueba y catálogo vacío para su CTS. Termina con `ROLLBACK`.
6. Si se decide retirar la fase, volver a una versión del frontend compatible y revisar [`supabase_training_objectives_v1_rollback.sql`](../supabase_training_objectives_v1_rollback.sql). Solo retira el catálogo vacío o la semilla intacta. Si hay personalizaciones, aborta y las conserva. Las dependencias externas registradas por PostgreSQL abortan la transacción. El script usa `DROP` restrictivo. Mantener el catálogo y preparar una reversión específica con exportación previa si ya hubo uso.

### Validación y límites

`node src/components/training/trainingObjectives.test.mjs` comprueba normalización, DTO, alcance de las lecturas simuladas, archivado visible, selección vacía, selección múltiple, principal y creación desde el manejador del selector. También contrasta estáticamente el SQL, el tamaño y la unicidad del conjunto inicial, los grants, el vínculo de equipo y las protecciones de función. Las suites existentes cubren Biblioteca, ABP y clasificación. Ningún chequeo estático acredita RLS efectiva, la ejecución de la semilla o el comportamiento de dos transacciones reales. El ensayo PostgreSQL se entrega para ejecución posterior. La gestión visual y el import inicial deben confirmarse con las cuentas reales después de instalar.

## Fase 2 · Clasificación estadística por actividad

En **Tareas → 3. Contenido → Qué se entrena**, el selector usa el catálogo del equipo escogido. Acepta cero o varios objetivos y un principal opcional. Se puede crear un objetivo en el propio formulario. OWNER puede cargar el catálogo de partida desde el selector si está vacío. El objetivo descriptivo sigue siendo un campo independiente.

| Dato | Persistencia |
| --- | --- |
| Selección de la tarea de Biblioteca | `training_task_objective_selections`, una selección por tarea y equipo. Si una tarea se comparte con varios equipos, cada equipo usa su propio catálogo. El guardado con objetivos y el CAS de la tarea se ejecutan juntos. |
| Selección original de la actividad | `planned_session_item_objectives.original_selection`. Al incorporar una tarea se copia su selección acreditada. La planificación permite cambiarla antes de la realización. Una actividad libre puede empezar vacía. La copia guarda UUID, nombre, familia y principal y permanece independiente de la edición posterior de Biblioteca. |
| Corrección de una actividad realizada | `planned_session_item_objectives.correction`. La revisión propia, el actor, la fecha y las selecciones anterior y nueva se guardan juntos. Un conflicto devuelve `PT409`. El resto de la actividad y la realización mantienen su estado. |
| Selección efectiva | `effective_selection` devuelve la corrección cuando existe, incluso si es `[]`, o la selección original. La ausencia de fila se lee como selección vacía. Consultar por UUID de actividad desde las sesiones realizadas del CTS autorizado. |

**Ver y corregir actividades** incluye tareas de Biblioteca y actividades libres realizadas del intervalo de Análisis Grupal. Permite buscar por nombre y filtrar por fechas, microciclo, tipología y objetivo. Las correcciones previas de tipología, fase y momento siguen usando su RPC existente. La ausencia de objetivos no afecta a los indicadores de calidad ni a los minutos.

La escritura reutiliza los permisos CTS de Fase 1 para OWNER y STAFF con asignación vigente y temporada abierta. Los objetivos archivados que ya constan en la selección siguen visibles. El snapshot de objetivos se vincula al UUID de la actividad mediante una FK incluida en el contrato de eliminación de sesiones.

### Instalación y verificación

1. Ejecutar el [diagnóstico de solo lectura](../supabase_training_objectives_phase2_preflight.sql). Comprobar los indicadores y el contrato de eliminación. Confirmar que la definición de `create_shared_training_task_v1` admite `player_distribution` si esa ampliación de Biblioteca está habilitada.
2. Ejecutar [la migración transaccional](../supabase_training_objectives_phase2.sql) una sola vez. Si el contrato de eliminación falla antes o después del cambio, la transacción revierte todo.
3. Ejecutar [el verificador de solo lectura](../supabase_training_objectives_phase2_verify.sql). Todos los indicadores deben ser `true` y el número de inconsistencias debe ser cero.
4. Publicar el frontend por el proceso habitual. Comprobar que el navegador está usando la versión nueva antes de incorporar tareas con objetivos a Sesiones.
5. Con un ejercicio de prueba, guardar una tarea con dos objetivos y un principal. Reabrirla, incorporarla a una sesión, cambiar los objetivos de esa copia y verificar que la tarea original conserva su selección. Repetir con una actividad libre. Tras realizar la sesión, corregir la selección y guardar también una corrección vacía. Reabrir para comprobar que permanece vacía. Repetir las operaciones autorizadas con STAFF. Comprobar la denegación con STAFF revocado, PLAYER y un CTS de temporada cerrada. Dos ventanas con la misma revisión de corrección deben producir un único guardado y un conflicto en la otra.
6. Para revertir, retirar primero el frontend de Fase 2. Usar [la reversión transaccional](../supabase_training_objectives_phase2_rollback.sql) solo si las tablas de Fase 2 están vacías. Si contienen selecciones o correcciones, el script aborta y las conserva. Fase 1 puede seguir en uso.

### Alcance de las pruebas locales

`node src/data/trainingObjectiveAssignments.test.js` prueba formularios y recorridos de persistencia mediante dobles del cliente, incorporación en dos pasos, recarga, corrección vacía, filtros y condiciones estáticas del SQL. La aplicación de la migración, la comprobación de RLS con cuentas reales y la concurrencia efectiva de PostgreSQL quedan pendientes de la verificación de instalación.

## Fase 3 · Análisis de objetivos

El panel aparece en **Análisis Grupal → Entrenamientos**, debajo de Tipologías de tareas. Usa el CTS, el intervalo de fechas y el microciclo seleccionados. Muestra cobertura informativa, objetivos y familias trabajadas. Los filtros de familia y prioridad afectan al ranking y a su detalle. El porcentaje usa todas las actividades válidas del intervalo como denominador.

El ranking usa únicamente `effective_selection` de las actividades realizadas. Una corrección vacía prevalece sobre la selección original. Cada objetivo cuenta una vez por actividad y las sesiones se cuentan por identificador distinto. Una actividad de diez minutos con dos objetivos añade diez minutos asociados a cada uno y diez minutos al volumen general. Las duraciones indeterminadas se identifican y la ausencia de objetivos no genera avisos de calidad.

Al seleccionar un objetivo se muestran las actividades que componen la cifra y se puede abrir su corrector. El corrector y el ranking comparten las selecciones cargadas. Cuando se guarda una corrección autorizada, ambos se actualizan con la revisión devuelta por Supabase.

El selector compartido mantiene la selección visible en etiquetas horizontales, incluso con el buscador plegado. El filtro por familia sirve para explorar el catálogo y una búsqueda por nombre incluye todas las familias. La creación requiere elegir una familia de forma explícita.

Esta fase usa los contratos de las fases 1 y 2 ya instalados. Las pruebas locales se ejecutan con `npm.cmd run test:group-training`, `node src/components/training/trainingObjectives.test.mjs` y `node scripts/groupTrainingIntegration.test.mjs`.
