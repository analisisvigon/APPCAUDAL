# Biblioteca → sesión → snapshot histórico

## Causa comprobada en el repositorio

planned_library_snapshot valida lectura de Biblioteca, bloquea la tarea y sus medios, valida editor_payload y rechaza con 0A000 si preview_path o attachment_path no son NULL, o si existe un medio cuyo source difiere de url o storage_path no es NULL. Una cadena vacía en esos campos también satisface IS NOT NULL. El rechazo se aplica incluso con una pizarra válida y una foto secundaria. Las versiones de series y contenido conservan esa condición.

createPlannedLibraryItem prepara una vista previa. buildPlannedSavePayload envía el ID del origen, sin fabricar un snapshot cliente. save_planned_session_03c pide el snapshot al servidor dentro de su transacción. La excepción revierte esa RPC, pero el borrador y las RPC anteriores pueden estar confirmados. El borrador del 30/11 debe abrirse por su ID y conservarse.

El recorrido actual loadPlannedLibraryTaskImages vuelve a consultar training_tasks/training_task_media y firma la ruta original. La eliminación del origen puede eliminar los bytes y sus permisos. Copiar solo esa ruta al JSON tampoco preservaría el recurso. Las imágenes de actividades libres tienen otro contrato y su infraestructura no garantiza por sí sola el archivo histórico de Biblioteca.

## Compatibilidad que hay que acreditar

* Antiguas: inspeccionar preview_path, attachment_path y multimedia legacy, incluso si hay pizarra.
* Nuevas: inspeccionar source/storage_path y tamaño completo del snapshot.
* Owner/STAFF: training_task_authorized debe resolver las asociaciones compartidas del equipo. La identidad del autor no sustituye esa autorización.
* Distribución V1: el selector de Sesiones y createPlannedLibraryItem no incluyen player_distribution y el constructor de snapshot revisado tampoco la conserva. Mantiene el texto histórico, pero falta esa estructura en nuevas copias. La ampliación debe incorporarla íntegramente y validar su versión, conservando snapshots antiguos.
* Pizarra métrica: conservar el validador ampliado instalado y su entrada pública. No reinstalar la versión base de 03C, series o contenido sobre el validador actual.
* Vídeos externos: conservar URL y metadatos. Su disponibilidad futura depende del proveedor. Los uploads requieren copia propia.

## Ampliación backend propuesta

Preparar un servicio autenticado de copia y un manifiesto privado por sesión/ítem/recurso. El cliente envía CTS, sesión, revisión e IDs estables de tarea e ítem. El servicio obtiene el origen autorizado desde PostgreSQL, sin aceptar rutas elegidas por el navegador.

1. Una reserva valida permisos actuales de Biblioteca y escritura CTS, temporada abierta y CAS. Captura una versión inmutable de campos, distribución V1, editor_payload y medios relevantes. Incluye hashes/versiones del origen para detectar cambios concurrentes.
2. Copiar cada upload a un bucket histórico privado independiente, con rutas únicas y upsert desactivado. Conservar originales, orden, nombre, tipo MIME, tamaño y hash SHA-256. Verificar bytes antes de declarar listo.
3. Una RPC de finalización comprueba de nuevo autorización, temporada, CAS, reserva e integridad del manifiesto. Inserta el snapshot y sus referencias históricas en una sola transacción. Reintento con clave idempotente devuelve el mismo resultado. Cambios en el origen durante preparación requieren rehacer la reserva o usar la versión ya capturada con bytes acreditados.
4. La lectura usa permisos de la sesión y URLs temporales generadas desde el manifiesto histórico. Perder acceso o borrar la Biblioteca no retira la copia ya incorporada. El frontend debe resolver por item_id histórico, porque una tarea puede incorporarse varias veces con versiones distintas.
5. Limpiar copias pendientes tras fallos y archivos liberados al eliminar la sesión con cola reintentable. Nunca borrar un archivo con referencias activas. Revisar FK, triggers y contrato de eliminación para esta nueva dependencia antes de instalar.

La carga de archivos y PostgreSQL necesitan preparación/finalización. No comparten rollback. Las credenciales administrativas quedan exclusivamente en el servicio. La finalización puede integrarse en la futura RPC transaccional de Sesiones, consumiendo solo manifiestos verificados.

## Inventario y pruebas pendientes

Ejecutar supabase_sessions_03c_files_inventory.sql y revisar sus resultados completos antes de escribir definiciones sustitutorias. Las funciones instaladas pueden incluir las extensiones de pizarra métrica, contenido, series y permisos compartidos. El inventario muestra ramas de rechazo por tarea, existencia de objetos, RLS, buckets y helpers reales. La existencia en storage.objects no prueba permisos bajo JWT ni verifica bytes.

Probar en staging el flujo completo de owner y STAFF, misma tarea con/sin uploads, legacy, V1 de jugadores, métricas, URLs y varios archivos. Después cambiar y eliminar el origen, revocar acceso Biblioteca y reabrir/imprimir con acceso CTS. Probar objeto ausente, denegado, copiado parcialmente, hash incorrecto, timeout, reintento, cambio de origen, CAS y temporada cerrada. Comparar estado y revisión del borrador antes/después de un fallo.

La protección 03C sigue vigente hasta disponer del servicio, la migración revisada y las pruebas autenticadas. El código actual no puede acreditar una copia histórica de uploads.

## Cambios y regresión local

El formulario distingue ahora este rechazo funcional de los fallos genéricos y comunica que los ejercicios siguen pendientes. El test scripts/sessionLibrarySnapshotFlow.test.mjs recorre selección, payload, RPC 03C simulada y reapertura para owner/STAFF con pizarra, URL, preview, adjunto y upload. Acredita el contrato cliente y la conservación del snapshot de texto, sin acreditar RLS, copia física, distribución V1 ni eliminación real del origen. También se corrigió el doble de prueba antiguo de 03C para admitir la consulta de multimedia que utiliza el selector.

Queda pendiente implementar y validar la copia histórica general una vez contrastado el inventario instalado. No hay una migración lista para instalar en esta entrega. No se ha consultado Storage real ni se han probado accesos JWT de producción.
