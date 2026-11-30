# Propuesta mínima — siete tareas con fotografías

## Alcance para revisión previa

Resolver únicamente la incorporación de tareas con uploads de imagen JPG/PNG/WebP compatibles con el sistema instalado. Las siete PNG comunicadas son el caso inmediato. Se reutiliza planned-session-activity-images (privado, 10 MiB, hasta siete imágenes por ítem), su tabla de imágenes, URLs temporales, cuadrícula y limpieza. Las tareas se conservan como library_task con snapshot completo y working propio.

MC manual, validador de pizarra corregido en producción, ejercicios libres y guardado general quedan fuera de la modificación. El guardado transaccional integral y el entorno staging quedan aplazados. No se convierten tareas de Biblioteca a actividades libres para sortear 03C.

## Flujo mínimo

1. Guardar usa el ID existente de la sesión y los UUID estables de sus ítems. Si es una nueva sesión, conserva la creación de borrador actual. El borrador acd4da33-10cb-4339-a9a1-8e8bbe15ac5e se reutiliza tal cual, sin eliminarlo ni recrearlo.
2. Para cada tarea nueva con uploads, un endpoint autenticado recibe solo sesión, revisión, ítem y tarea origen. Una RPC privada de preparación valida acceso de Biblioteca y escritura CTS, temporada abierta, identidad de ítem y CAS. Captura desde el servidor la tarea completa y el manifiesto de imágenes. La autorización STAFF utiliza los permisos vigentes, sin filtrar por autor.
3. El endpoint copia las imágenes originales a rutas nuevas del bucket de Sesiones, sin upsert. Obtiene rutas, MIME, orden y nombres del manifiesto servidor. Verifica tamaño y SHA-256 descargando también el destino. No acepta rutas ni snapshots del navegador. Las credenciales administrativas permanecen en el endpoint.
4. Solo después de verificar todas las fotos, la RPC de guardado 03C ampliada consume la preparación y guarda en una transacción el ítem, su snapshot completo y las filas de imágenes. Comprueba de nuevo permisos, CAS y versión del origen antes de activar. Si el origen cambió durante la copia, se solicita otra preparación.
5. Al reabrir e imprimir, el lector resuelve las imágenes de la sesión por item_id. Las nuevas importaciones no consultan la foto viva de Biblioteca. Las importaciones anteriores conservan su tratamiento actual, sin regenerar snapshots.

Un timeout de copia reutiliza la misma preparación para sesión/ítem/tarea/versión; verifica el destino existente antes de aceptarlo. Si el guardado ya se confirmó, un reintento comprueba el ítem y sus recursos en la sesión. Un CAS obsoleto nunca autoriza sobrescribir datos. No se ofrece idempotencia general a todas las etapas del guardado.

## Cambios estrictamente necesarios

### SQL acotado

* Una tabla privada de preparaciones de imagen por ítem, con versión del origen, snapshot servidor, manifiesto JSON acotado, estado, caducidad y resultados de verificación. Sin acceso directo del navegador. Ligada a la sesión para limpiar preparaciones al eliminarla.
* Una marca de procedencia en planned_session_activity_images (actividad libre por defecto, importación histórica para filas nuevas verificadas). Conservar todas las filas existentes.
* Ampliar guard_planned_session_activity_image para admitir library_task exclusivamente mediante preparación verificada y consumo autorizado por la RPC. Mantener los controles de club, CTS, ruta, límites y concurrencia. Proteger identidad, bytes y metadatos históricos contra modificaciones directas.
* Ajustar solo las policies del bucket de Sesiones que permitan UPDATE/DELETE para excluir archivos históricos activos. Mantener la eliminación por cola de objetos liberados. Comprobar también INSERT/upsert para que no reescriban objetos históricos existentes.
* Nueva entrada de guardado 03C para importaciones preparadas, con un nombre distinto que evite sobrecargas ambiguas en PostgREST. Mantener la firma anterior para callers existentes. Reutilizar su lógica de guardado mediante primitivas privadas o una definición completa contrastada, pues el helper anterior rechaza cualquier upload.
* Constructor de snapshot con todos los campos actualmente instalados, series, contenido, dimensiones, editor_payload y player_distribution V1 cuando exista, validada con la función instalada. Los ítems anteriores conservan source y working. El validador de pizarra se invoca tal como esté instalado, sin sustituirlo.
* Ampliar la limpieza existente para preparaciones abandonadas y su contrato de eliminación. Antes/después, exigir que planned_session_delete_contract_v1 devuelva true. Registrar cualquier nueva FK/trigger en el manifiesto correspondiente. No reemplazarlo con contadores fijos.

La preparación necesita existir porque las fotos se copian antes de que exista el ítem guardado, y la tabla actual tiene FK al ítem. Solo relajar el guard de imágenes no resuelve ese orden.

### Servicio pequeño

Un endpoint de copia autenticado y RPC de preparación/verificación. Copia únicamente imágenes autorizadas de training-task-files a planned-session-activity-images. Ante fallo conserva o encola cada ruta pendiente para recuperación. Una preparación caducada nunca se vuelve a activar. La limpieza comprueba ausencia de referencias activas antes de borrar y utiliza la Storage API.

El borrado se apoya en las funciones existentes de limpieza, incluso tras cerrar temporada. Preparar una llamada de mantenimiento acotada para trasladar preparaciones caducadas a esa cola y ejecutarla al abrir Sesiones/reintentar/limpiar. Documentar que su ejecución depende de esas acciones si no se configura un proceso periódico. No dejar rutas pendientes sin ningún consumidor de limpieza.

### Frontend limitado

* plannedSessionsStore.js y PlannedSessionsSection.jsx: preparar solo las tareas nuevas que requieren imagen, antes de llamar al guardado 03C de ejercicios; conservar edición y mensajes de error.
* plannedSessions.js: conservar las propiedades nuevas en preview/snapshot sin usar el cliente como autoridad.
* plannedSessionActivityImages.js: reutilizar carga y firma por ítem, distinguir fotos históricas de imágenes libres editables.
* PlannedSessionDocument.jsx, PlannedSessionPrint.jsx y lectores por lote: priorizar las copias históricas verificadas para ítems nuevos. Conservar proporciones y el diseño existente. Si hay pizarra y foto, ambas deben seguir accesibles sin descartar una silenciosamente.
* Una migración aditiva, un verificador de lectura y pruebas del recorrido completo. No modificar el editor de Biblioteca ni sus políticas.

## Límites explícitos

El flujo de varias RPC seguirá pudiendo guardar pasos anteriores si falla uno posterior. Esta intervención asegura que la incorporación nueva no se active con fotografías incompletas, pero no convierte todo Guardar cambios en una operación atómica. Un borrador creado antes de preparar las imágenes puede persistir como ocurre actualmente.

Archivos distintos de imágenes, como PDF subidos, conservarán el rechazo 03C hasta que se apruebe su soporte. Las URLs externas conservan sus referencias y dependen de su proveedor. La existencia de las siete PNG fue confirmada por el usuario; la implementación comprobará acceso y bytes reales.

## Definiciones necesarias antes de implementar

Ejecutar SESIONES_IMAGENES_BIBLIOTECA_DEFINICIONES.sql y facilitar los resultados. Incluye la función pública y la base del validador métrico, además de snapshot, guard, policies y contrato de borrado instalados. Registrar la corrección spatialPosition/metricCalibration en el repositorio mediante una migración o referencia explícita revisada que reproduzca exactamente la definición recibida, sin reinstalar versiones antiguas.

No se ha implementado ni ejecutado esta propuesta. El diseño pasa a revisión antes de preparar SQL instalable.

## Validación del cambio

Incorporar cada una de las siete tareas y una tarea sin archivos; owner y STAFF autorizado; tarea ajena denegada; JPG/PNG/WebP y varios archivos; cambiar/eliminar el origen después de guardar; reabrir y PDF individual/lote sin Biblioteca; fallo de descarga/subida/hash; reintento y CAS obsoleto; temporada cerrada; borrar ítem/sesión y limpiar; comparar snapshots previos y el borrador. Conservar las regresiones de pizarra instalada, imágenes libres e impresión.
