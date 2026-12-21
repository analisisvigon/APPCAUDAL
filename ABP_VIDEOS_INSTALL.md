# Laboratorio ABP · referencias audiovisuales

## Instalación

El Laboratorio existente utiliza `training_library`, una biblioteca legacy sin columna de club. Las nuevas referencias se guardan por club y versión de acción. Los archivos privados tienen identidad propia y se conservan cuando existe una referencia histórica. El acceso requiere simultáneamente `can_edit_club_data(uuid)` y `security_2a_shared_catalog()`. La segunda condición conserva el perímetro restrictivo `security_2a_catalog` de producción, incluyendo el CTS autorizado y el catálogo de instalación de un club. Los permisos de la biblioteca y de los partidos siguen vigentes.

1. Ejecutar `supabase_abp_videos_preflight_READONLY.sql` desde el entorno objetivo con acceso administrativo. Revisar RLS y grants efectivos de `training_library`, el helper de Club Core, el trigger de `updated_at` y los límites reales de Storage. Si el esquema difiere del contrato de la biblioteca documentado en `supabase_training_library.sql`, revisar el resultado antes de aplicar la migración.
2. Ejecutar `supabase_abp_videos_MANUAL.sql` en staging. Es una transacción y crea las dos tablas, las funciones, las políticas del bucket y `abp-private-videos` (privado, MP4/WebM, máximo 50 MB). El límite global del proyecto puede ser inferior.
3. Ejecutar `supabase_abp_videos_verify_READONLY.sql`. Comprobar RLS habilitado, `anon_denied`, `destructive_mutations_denied`, las políticas restrictivas y el bucket privado. `abp_video_storage_allowed` es el único helper ejecutable por `anon`, devuelve falso para usuarios sin permiso y también protege las operaciones de otros buckets.
4. Ejecutar `supabase_abp_videos_privacy_test_LOCAL.sql` únicamente en staging/local con un STAFF/OWNER autorizado por el catálogo, un STAFF del mismo club sin CTS autorizado y un usuario sin permiso de edición en el club. La prueba termina con `ROLLBACK`. Hacer también la prueba real de subida, reproducción, descarga y denegación. Verificar que Storage respeta el máximo y los MIME configurados.
5. Tras validar staging, repetir los pasos 1–3 en el proyecto de producción antes de publicar el frontend por el procedimiento habitual. Los enlaces a vídeos privados necesitan el frontend que resuelve `?abpVideo=<id>` tras autenticar al usuario.

## Conservación y limpieza

Las referencias de cada revisión guardada se conservan. Duplicar una ficha crea referencias con nuevos identificadores y utiliza el mismo asset privado. Retirar una referencia o eliminar una ficha no elimina un archivo publicado. Cada apertura de un QR histórico comprueba tanto el permiso actual de club como el perímetro compartido 2A al consultar el asset y solicitar la URL firmada. Una URL firmada emitida mientras el usuario estaba autorizado tiene una vigencia de 15 minutos según el contrato de Storage.

Las subidas nuevas se reservan antes de escribir en Storage y se publican en la misma transacción que guarda la acción. El servidor comprueba MIME, tamaño y existencia del objeto. Si se cancela una subida, el cliente primero marca la reserva como abandonada y luego intenta eliminar el objeto mediante la API de Storage. La política impide eliminar un asset publicado, incluso frente a otras políticas permisivas. Si una respuesta de guardado se pierde, la publicación ya confirmada en base de datos queda protegida.

Desde **Filtros → Limpiar subidas temporales**, el propio autor puede reintentar la limpieza de reservas abandonadas o sin guardar de hace más de 24 horas. Las referencias históricas publicadas se conservan indefinidamente. Los registros de reservas sirven para que una limpieza interrumpida pueda reintentarse.

## Reversión

Revertir la interfaz según el procedimiento habitual. `supabase_abp_videos_rollback_MANUAL.sql` únicamente elimina el contrato y el bucket cuando están vacíos. Si hay registros o archivos, la reversión física se detiene y debe conservarse el backend privado. Mantener el acceso autenticado `?abpVideo=` en cualquier versión que deba abrir PDFs históricos.

## Pruebas locales

```powershell
node scripts/abpVideos.test.mjs
node scripts/abpVideosRuntime.test.mjs
node scripts/abpLaboratoryPrint.test.mjs
npm.cmd run test:set-piece-laboratory
npm.cmd run test:set-piece-print
npm.cmd run test:set-piece-match-duplication
npm.cmd run test:season-memory
npm.cmd run build
git diff --check
```

Para probar la migración con PostgreSQL WASM en un entorno desechable, instalar `@electric-sql/pglite` fuera del repositorio y definir `ABP_PGLITE_MODULE` apuntando a su `dist/index.js`. Ejecutar `node scripts/abpVideosPostgres.test.mjs`. La prueba instala una representación sintética del contrato de biblioteca, identidades y Storage, aplica la migración y comprueba RLS, revisiones, duplicación e históricos. El servicio Storage remoto no interviene en esta prueba.

La galería actual del Laboratorio sigue disponible en el flujo legacy de staff que ya la ofrece. El espacio CTS aislado mantiene la disponibilidad de módulos que tenía antes de esta instalación. El acceso autenticado a referencias privadas es independiente del CTS.
