# Estabilización de Sesiones — diseño para revisión

## Estado y alcance de esta entrega

Fase 0, diseño técnico concreto. La siguiente fase comienza tras revisar este documento. No se instalaron migraciones, se crearon servicios ni se probaron escrituras autenticadas. Las cifras de producción facilitadas son evidencia del usuario: 43 tareas, 36 sin bloqueo de archivos, 7 uploads PNG existentes en Storage (aproximadamente 546 KB), buckets privados de 10 MiB. La existencia en storage.objects no acredita todavía una copia SHA-256.

MC manual V5 y sincronización V3 quedan como dependencias instaladas. Se conserva el borrador acd4da33-10cb-4339-a9a1-8e8bbe15ac5e. Su próxima edición usará su ID y revisión, sin migrarlo a otra sesión. La funcionalidad actual permanece activa hasta validar y habilitar el nuevo contrato en cada entorno.

## Arquitectura y límites transaccionales

React prepara una petición estable → servicio autenticado prepara/copia archivos → RPC save_planned_session_atomic_v1 confirma todos los datos de sesión → React verifica y adopta la respuesta.

Storage y PostgreSQL tienen confirmaciones distintas. Solo la última RPC crea o edita una sesión. Las reservas previas son operaciones temporales privadas, sin crear borradores de entrenamiento. Si falla una copia, la sesión sigue en su estado previo y la reserva queda disponible para reintento o limpieza.

### Datos propuestos

| Entidad nueva | Contenido y restricciones |
|---|---|
| planned_session_save_operations_v1 | actor_user_id, operation_id, CTS, ID estable de sesión destino, expected_revision, versión, hash canónico de petición, estado, respuesta final, fechas de expiración. UNIQUE(actor_user_id,operation_id). Una clave con otro contenido se rechaza. Una creación reserva un UUID de sesión que aún no existe. |
| planned_session_library_imports_v1 | Operación, item_id, tarea origen, versión/hash capturados, snapshot completo emitido por servidor y estado. UNIQUE(operación,item_id). Acceso directo del cliente denegado. |
| planned_session_library_files_v1 | UUID del recurso, reserva, rol del archivo, orden, nombre, MIME, tamaño, SHA-256, bucket/ruta generados y estado pending/copied/verified/attached. Las referencias originales sirven solo para preparación. |
| planned_session_library_file_refs_v1 | session_id, item_id y resource_id, con FK compuesta acreditada del ítem a la sesión. Impide mezclar recursos de distintas operaciones/CTS. |
| planned_session_library_cleanup_v1 | UUID y ruta exacta del recurso liberado, CTS, intentos, siguiente intento, lease y último error técnico sanitizado. Sin FK que desaparezca al borrar sesión. |

Los nombres son previstos y pueden ajustarse al inventario. Solo los archivos incorporados se copian, una copia por importación/ítem. No hay deduplicación V1. Una misma tarea incorporada dos veces tiene identidades y versiones independientes.

Bucket nuevo planned-session-library-files, privado. Límite inicial 10 MiB por archivo para equivalencia con los orígenes actuales, más límites de cantidad/bytes totales por operación que se fijarán después del inventario de MIME y medios. Nunca truncar. Ruta generada por servidor: CTS/operación/ítem/recurso.ext. Escritura sin upsert. El navegador no suministra rutas ni snapshots autoritativos.

### Preparación, copia y finalización

1. Edge Function prepare-session-save recibe JWT, operation_id y petición versionada. Verifica el JWT con Auth, autorización CTS, temporada abierta y CAS mediante RPC bajo identidad del usuario. No confía en claims aportados sin verificar. CORS limitado a los orígenes configurados.
2. RPC de reserva verifica lectura de cada tarea con training_task_authorized, captura sus campos y medios bajo locks y genera manifiesto. El autor no determina el permiso. En una sesión realizada se permiten solo las mutaciones ya autorizadas, preservando sus snapshots.
3. El servicio usa credenciales exclusivamente de servidor para leer las rutas del manifiesto. Comprueba bucket permitido, tamaño, MIME y bytes originales. Calcula SHA-256, sube sin sobrescribir y vuelve a descargar el destino para comparar hash y tamaño. La prueba se conserva en un manifiesto privado marcado por una RPC exclusiva del servicio. El usuario no puede marcar verified.
4. Si el objeto ya existe tras un timeout, verificar los bytes existentes. Si difieren, rechazar y encolar limpieza. No sobrescribir. Una tarea o archivo modificado concurrentemente invalida la preparación si el manifiesto ya no representa los bytes capturados. La finalización vuelve a comprobar acceso al origen. No se mantiene un lock SQL durante una llamada de red.
5. save_planned_session_atomic_v1 consume únicamente importaciones verificadas ligadas al actor, operación, CTS e ítem correctos. Para nuevas tareas sin uploads, crea el snapshot directamente con el mismo constructor de servidor. Solo esta transacción activa ítems y referencias.
6. React recibe la respuesta y recarga de forma verificada. La falta de acceso posterior a Biblioteca no afecta a las referencias ya activadas de la sesión.

Para medios URL externos se conservan URL y metadatos, sin descargar destinos arbitrarios en el servicio. El proveedor sigue controlando su disponibilidad. Pizarra y textos se copian íntegros como datos. Las imágenes que el renderizador resuelve desde perfiles vivos deben inventariarse expresamente antes de declarar independencia visual completa.

### Snapshot

Construir un único generador de servidor con todos los campos actuales de planned_library_snapshot. Añadir player_distribution usando training_task_player_distribution_valid y conservar su versión V1. Conservar series, reglas, todos los contenidos, dimensiones, editor_payload y referencias multimedia con orden y nombre. Mantener la entrada del validador métrico ampliado y su cuerpo instalado.

Las nuevas copias tendrán versión explícita de manifiesto. Los lectores admitirán snapshots antiguos y nuevos. Los ítems existentes conservarán source, media y working. Editar working no vuelve a consultar Biblioteca. Un origen borrado sigue representable por el snapshot existente. No se rellenarán campos ausentes históricos desde la tarea actual.

No retirar globalmente la protección 03C de uploads: el constructor actual sigue protegiendo sus callers. La entrada nueva acepta archivos únicamente mediante un manifiesto verificado. Antes de habilitar, revisar el límite de 256 KiB del JSON, el de p_slots y el tamaño real completo. Si se amplían, especificar un máximo acotado con sus verificadores.

### Guardado atómico

Firma propuesta: save_planned_session_atomic_v1(p_cts_id uuid, p_operation_id uuid, p_session_id uuid nullable, p_expected_revision integer, p_payload jsonb) → JSON de resultado. En creación expected_revision=0 y el ID reservado se devuelve desde la operación. El payload incluye versión y bloques modificados, UUID estables, retiradas explícitas, cambios de disponibilidad, invitados, dimensiones, distribuciones, MC, VALOR, material y referencias de importación.

El hash se calcula sobre una normalización de servidor documentada: objetos canónicos, arrays con orden semántico preservado y campos efímeros excluidos. La validación rechaza claves desconocidas, tipos/versiones no admitidos y CTS incongruente.

Orden de locks propuesto: temporada → CTS y ámbito de numeración → membresía/permisos → operación → sesiones afectadas en orden de UUID → roster/ítems/medios. El repositorio muestra que la reconciliación de numeración bloquea temporada y varias sesiones. Debe contrastarse el orden completo instalado con todos los guards antes de fijarlo en SQL. Concurrencia y ausencia de interbloqueos son criterios de aceptación.

Comprobar autorización activa y temporada abierta antes de devolver un resultado idempotente. Si la operación ya terminó con el mismo hash y permiso vigente, devolver su resultado. Si la revisión actual avanzó después de aquel commit, incluir que se necesita recargar el estado más reciente. Una clave distinta exige el CAS actual.

Validar todos los bloques antes de escribir. Conciliar Plantilla y distribuciones dentro de la transacción, preservar estados/notas/invitados por ID y no sincronizar realizadas ni temporadas cerradas. Aplicar explícitamente la lógica existente. No llamar secuencialmente las RPC públicas actuales: incrementan revisiones y disparan auditorías independientes. Extraer primitivas privadas o definir sus cuerpos completos revisados para que la edición genere una revisión lógica final y un evento compuesto de auditoría.

La renumeración puede modificar otras sesiones. Debe auditar esos efectos con sus revisiones propias y devolver IDs afectados para refrescar listado/calendario. Confirmar planificación, marcar realización y eliminar permanecen acciones expresas. Los errores 22023/23514 indican validación, 42501 autorización, 40001 CAS; unicidad 23505 se interpreta por restricción concreta. Un fallo de transporte conserva operación y petición.

### Lectura y limpieza

El permiso de lectura de archivo depende de la sesión/CTS, también en temporadas cerradas. Firmar por resource_id histórico validado, jamás por ruta enviada por cliente. Prohibir INSERT/UPDATE/DELETE del navegador en el bucket histórico. Reapertura, pantalla, PDF individual y lote resuelven por item_id y recurso, sin consultar el origen.

Al eliminar un ítem/sesión, un trigger encola los objetos liberados antes de perder sus referencias. El contrato de eliminación se amplía preservando las comprobaciones instaladas, con preflight y postflight que devuelvan true. Una dependencia desconocida aborta de forma segura.

Un worker autenticado como servicio reclama lotes con lease, comprueba que no existen referencias activas ni reservas en uso y elimina mediante Storage API. Después confirma el borrado y retira la entrada. Reintentos de 404 verifican inexistencia. Nunca borrar filas de storage.objects directamente. El worker funciona aunque se cierre la temporada. Antes de producción debe quedar un mecanismo periódico real configurado y probado (scheduler existente si está disponible, o proceso local recurrente en staging). La cola sola no completa la fase.

### Estado del formulario

Una operación en curso conserva en memoria el payload y su clave. Reintento de red usa la misma petición. Cambiar datos después requiere resolver la operación incierta y generar otra clave. Deshabilitar doble envío y advertir antes de abandonar con cambios pendientes. Ante CAS, ofrecer comparación de bloques y mantener la edición hasta que el usuario resuelva. No añadir persistencia de nombres/notas en localStorage, IndexedDB o caché del service worker.

## Archivos y migraciones previstos

| Área | Archivos previstos |
|---|---|
| SQL | supabase_sessions_atomic_00_preflight.sql; 01_operations.sql; 02_library_files.sql; 03_snapshot.sql; 04_atomic_save.sql; 05_deletion_cleanup.sql; verificadores por fase. Nombres previstos, no archivos instalables en esta entrega. |
| Servicio | supabase/functions/prepare-session-save/index.ts; process-session-library-cleanup/index.ts; helpers de validación/hash privados. |
| Frontend | plannedSessionsStore.js; nuevo plannedSessionAtomicSave.js; PlannedSessionsSection.jsx; plannedSessions.js; plannedSessionBatchExport.js; PlannedSessionPrint.jsx; PlannedSessionDocument.jsx. |
| Pruebas | tests de contrato, integración autenticada, concurrencia y PDFs. Fixtures sintéticos con hashes y tabla de resultados por fase. |

Revisar constraints/FK de operaciones, recursos e ítems, RLS y grants, tamaño del snapshot, copia de adjuntos legacy, policies Storage y contrato de borrado. El endpoint de lectura y el worker usan autenticaciones diferentes. Evitar ampliar privilegios STAFF generales para habilitar el guardado.

## Fases y puntos de revisión

| Fase | Entrega y condición de revisión |
|---|---|
| 0 actual | Este diseño, procedimiento staging, definiciones concretas requeridas y evidencias de publicación externa. |
| 1 | Staging reproducible, baseline de esquema revisado, usuarios/CTS ficticios, Auth real, Storage y regresiones del contrato instalado. Revisión antes de introducir nuevas tablas. |
| 2 | Reservas, bucket privado, servicio de copia SHA-256, lectura histórica y worker de limpieza. Pruebas de permisos, fallos y eliminación. Protección 03C vigente. |
| 3 | Constructor completo y RPC atómica con pruebas autenticadas e inyección de fallos en cada bloque. Revisar locks, CAS, auditorías y numeración. |
| 4 | Integración de Guardar y lectores/PDF, recuperación en memoria e idempotencia. Ejecutar matriz de extremo a extremo. |
| 5 | Candidato para revisión de instalación. Publicación requiere autorización y verificación de las fases anteriores. |

Cada punto registra pruebas simuladas, reales y pendientes. Un build o un mock no sustituye los JWT reales de OWNER/STAFF. No habilitar gradualmente un lector que dependa aún de Biblioteca para nuevos archivos históricos.

## Matriz autenticada de aceptación

OWNER y STAFF autorizado; otro CTS; STAFF sin permiso/revocado durante copia o reintento; temporada cerrada durante copia; origen antiguo/nuevo; PNG/JPG/WebP/PDF/URL/sin archivo; distribución V1 y pizarra métrica; 2 ítems del mismo origen con versiones distintas; modificación y eliminación del origen tras commit; lectura histórica y PDF individual/lote; objeto ausente y hash incorrecto; error por cada etapa; dos llamadas concurrentes con la misma y distinta clave; respuesta perdida después del commit; CAS obsoleta; numeración, realización y eliminación con archivo y sin él; limpieza tras cierre; supervivencia de notas/invitados, snapshots y borrador real.

## Definiciones necesarias antes de la fase 1

El inventario SESIONES_ESTABILIZACION_INVENTARIO.sql solicita cuerpos reales de RPC/guards, constraints, índices, triggers, policies y grants de las tablas relevantes, y estructura de Storage. Compartir resultados sin tokens ni contraseñas. Es posible usar un export de esquema sin datos como baseline, revisado para excluir secretos y objetos ajenos. No ejecutar en bloque los SQL históricos locales: incluyen propuestas incompatibles y fixtures con IDs reales.
