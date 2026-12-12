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

1. **Tarea original.** Añadir una relación aparte entre tarea, catálogo del equipo y UUID de objetivo. La selección vacía es válida. Una restricción de unicidad parcial puede impedir más de un principal por selección. La edición de tareas conserva sus reglas de autoría. Seleccionar un objetivo requiere acceso a su catálogo y pertenencia al equipo de destino. La fase debe decidir cómo exponer el catálogo pertinente al editar una tarea personal con varios enlaces de equipo.
2. **Actividades libres y de Biblioteca.** Acreditar el CTS y copiar un conjunto de objetivos al snapshot de la actividad en el momento compatible con la planificación. Conservar UUID, título, familia y condición principal cuando se congele. Una reclasificación de Biblioteca o archivo posterior conserva la evidencia anterior. No clasificar retroactivamente ni inferir a partir de texto libre.
3. **Correcciones de actividades realizadas.** Mantener separado de `task_snapshot` y de la realización un registro de corrección por `session_id` y `item_id`, ligado por FK compuesta si el contrato instalado lo admite. La presencia del registro representa una selección completa corregida. Una selección `[]` borrada explícitamente prevalece sobre la original. La ausencia del registro conserva el snapshot. Guardar revisión esperada, actor, fecha y motivo o evidencia. Registrar los cambios de forma trazable en la misma transacción. Para retirar una corrección y volver al original, registrar la operación, sin confundirla con guardar `[]`.
4. **Ver y corregir actividades.** Mostrar la selección efectiva, la original y el origen de la corrección. La nueva RPC debe comprobar permisos CTS y temporada abierta, bloquear en orden temporada, membresía, permiso, sesión y corrección según el contrato vigente, y devolver `PT409` ante revisión obsoleta. Permitir correcciones en actividades libres y de Biblioteca realizadas dentro de una temporada abierta. Mantener el contrato de clasificación de actividades libres y el snapshot de Biblioteca intactos. Revisar el contrato de eliminación antes de añadir dependencias de sesión.

## Fase 3 · Análisis de objetivos y Memoria

Contabilizar frecuencia por objetivo, sesiones distintas, minutos asociados, clasificación principal o secundaria, microciclos y evolución temporal. Permitir consultar las actividades que componen cada cifra y reutilizar el mismo cálculo para Memoria. La fuente es la actividad del histórico y su corrección efectiva, con el ámbito CTS acreditado.

Una actividad de diez minutos con dos objetivos puede sumar diez minutos asociados a cada objetivo. El volumen real sigue siendo diez minutos y se computa una sola vez. Las actividades sin objetivos permanecen en los totales y no generan avisos de calidad. Distinguir cobertura de registro, tiempo asociado y volumen real en la interfaz y la exportación.
