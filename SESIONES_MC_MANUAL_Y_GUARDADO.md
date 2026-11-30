# MC manual y propuesta de guardado · 30/11/2026

## Contrato aprobado

Cada sesión guarda su MC opcional (1–9999) dentro de su CTS. El número puede repetirse entre semanas y variar dentro de una semana. Cambiar la fecha conserva el MC. La conciliación de jugadores al cambiar de fecha sigue siendo necesaria. Las temporadas cerradas continúan protegidas.

## Dependencias revisadas

| Dependencia | Comportamiento |
|---|---|
| Columna, CHECK e índice V4 | mc_number sigue siendo integer nullable. Se conservan CHECK de rango e índice no único por CTS/MC/fecha. |
| guard_planned_session_mc_v4 | Reemplazo explícito para validar rango, conservando trigger, OID, propietario y ACL. |
| save_planned_session_mc_v4 | Se conserva íntegra. Comprueba autorización CTS, temporada abierta, membresía, bloqueos, CAS y auditoría. Sus argumentos no cambian. |
| Frontend Sesiones | Retiradas las restricciones por semana, el desasignado automático y el bloqueo de conciliación por MC. El selector sugiere números usados y el siguiente; permite introducir manualmente 1–9999 o dejar vacío. |
| Calendario y navegación | Una entrada por semana natural, con todos sus MC en la etiqueta. Un MC puede aparecer en varias entradas. Los eventos incluyen sesiones sin MC y con distintos MC. La búsqueda recorre todos los números. |
| Planificación y copia 2B/2C | Mantienen week_starts_on y siete fechas, por CTS. Copian contenido semanal de planned_microcycles, sin copiar ni reasignar MC de sesiones. Esa tabla ya existía. |
| Cargas físicas 4A/4B | Consulta por CTS y p_week_starts_on. El agregado corresponde a los días visibles. |
| Recuperación 4D | Siete días por CTS y umbral de cinco jugadores. La pantalla indica semana visible. |
| Impresión y exportaciones | Consumen mc_number de cada sesión. |
| Numeración y realización | session_number y sus revisiones mantienen sus contratos propios. |

Las visualizaciones de cargas y recuperación son semanales. Un futuro agregado deportivo por MC deberá consultar sesiones realmente vinculadas al número dentro del CTS, con reglas expresas para partidos, sesiones sin MC y medidas diarias.

## Instalación

1. Ejecutar solo supabase_sessions_mc_manual_v5_inventory.sql. Revisar las definiciones instaladas y cualquier función, trigger o índice adicional relacionado con mc_number.
2. Revisar supabase_sessions_mc_manual_v5.sql con ese inventario. Reconoce exactamente los cuerpos V4 revisados del guard y de la RPC. Si difieren, aborta. Actualiza el guard en una transacción, compara asignaciones/revisiones antes y después y comprueba que la RPC permanece idéntica. Admite reejecución con guard V5. No contiene UPDATE/DELETE de datos.
3. Tras autorización, instalar SQL y ejecutar supabase_sessions_mc_manual_v5_verify.sql. Comparar el inventario anterior, incluyendo las sesiones realizadas 1/2 y el borrador acd4da33-10cb-4339-a9a1-8e8bbe15ac5e. La migración conserva ese borrador.
4. Publicar después el frontend compatible. El SQL V4 anterior todavía rechazará nuevas combinaciones. No reinstalar la migración V4 antigua después de V5.
5. En staging autenticado, probar domingo/lunes con MC 1, martes con MC 2, quitar MC, cambio de mes y fecha, permiso denegado, CAS obsoleta y temporada cerrada.

checkPlannedMicrocycleV4 acredita la existencia de la columna, sin distinguir el contrato semanal/manual. Se requiere coordinar instalación SQL y frontend. Ningún SQL se ejecutó en esta tarea.

## Propuesta transaccional pendiente de aprobación

### API e idempotencia

Nueva RPC propuesta save_planned_session_atomic_v1 con p_cts_id, p_session_id nullable al crear, p_expected_revision (0 al crear), p_operation_id UUID, p_payload_version y payload de bloques modificados. Ejercicios, tareas e invitados llevan UUID estables. La respuesta incluye ID de sesión, revisión final, operación, secciones y estado canónico.

Registrar clave única (actor_user_id, operation_id), CTS, ID, hash canónico de petición, revisión y resultado. Una misma clave y contenido devuelve el mismo resultado; otro contenido se rechaza. La creación genera ID dentro de la transacción. Si aborta, tampoco persisten clave ni borrador.

### Secuencia y bloqueos

1. Autenticar y autorizar CTS antes de devolver incluso un resultado idempotente. Comprobar membresía activa y temporada abierta también al reintentar.
2. Bloquear temporada y ámbito de numeración conforme al orden instalado, después operación y sesión. Revisar contra todos los guards/RPC para evitar interbloqueos.
3. Comparar CAS una vez. Validar campos, límites, fechas, identidades CTS, ejercicios, snapshots, disponibilidad, invitados, distribución, medidas, MC y material antes de mutar.
4. Aplicar bloques con validadores y guards existentes. Las RPC actuales incrementan revisiones y requieren contexto propio. Extraer primitivas privadas revisables o integrar sus cuerpos explícitos. No basta envolver llamadas consecutivas sin revisar esas interacciones.
5. Conciliar roster y distribución dentro de la transacción conservando notas y estados por ID. Para realizadas respetar snapshots y reglas de corrección.
6. Incrementar una revisión lógica final y auditar actor, CTS, operación, secciones y hashes. Revisar las revisiones adicionales en otras sesiones que produzca la numeración.
7. Guardar resultado idempotente y confirmar. Una excepción revierte toda la petición.

### Cliente y recuperación

Capturar payload y operation_id al pulsar Guardar, bloquear envíos simultáneos y conservar el estado editable hasta verificar respuesta. Una respuesta perdida se reintenta con la misma clave. Si otro usuario editó después de aquel commit, la revisión idempotente puede ser anterior a la actual. Acreditar el éxito de la operación y cargar el nuevo estado antes de continuar.

Validación 22023/23514 y unicidad semántica 23505 junto al campo; permisos 42501; CAS 40001 conserva ediciones y compara bloques con la versión actual. Conexión/timeout conserva petición y clave. Cambiar el payload genera otra operación una vez resuelta la anterior.

Para sobrevivir al cierre de pestaña, proponer borrador local versionado por usuario/CTS/sesión, con control al restaurar y purga al cerrar sesión. Revisar activación y retención por contener nombres/notas. La primera versión puede conservar en memoria y advertir al salir.

### Storage

La finalización deberá consumir también el manifiesto de archivos de Biblioteca verificado por el servicio de copia histórica descrito en SESIONES_03C_ARCHIVOS.md. Reservar el contenido antes de copiar bytes y activar el ítem junto con los demás cambios. El fallo 03C actual ocurre antes de poder incorporar uploads y puede dejar un borrador creado por pasos anteriores.

Los binarios quedan fuera de la transacción PostgreSQL. Guardar sesión y actividad primero, después subir con ruta/ID únicos y registrar metadatos autorizados de forma idempotente. Al sustituir, registrar el nuevo archivo antes de retirar el anterior. Si falla el registro, encolar el huérfano. Los borrados usan cola y procesador reintentable, también tras cierre de temporada. Una ruta nunca acredita autorización.

Confirmación, realización y eliminación continúan siendo acciones expresas.

### Aceptación de la futura RPC

Crear/reintentar concurrentemente; perder respuesta tras commit; repetir clave con otro payload; revocar acceso antes de reintento; cierre concurrente; fallar en cada bloque; editar con dos clientes; cambiar fecha con numeración; preservar snapshot realizado; subir archivo y fallar metadatos; limpiar tras cierre. Comprobar rollback sin borradores parciales.

El borrador real del 30/11 se conserva por su ID. Completarlo será una acción expresa posterior; no se propone reparación masiva.

## Validación local

Pasaron test:session-mc-manual, test:session-numbering y test:session-realization, el modelo de identidad, la UI semanal 2B, la seguridad estática 2B y la simulación del guardado parcial. La regresión cubre domingo/lunes, cambio de mes, dos MC en una semana, repetición de MC entre semanas, MC vacío, rango inválido, errores de permisos/CAS y conservación de la asignación histórica. La prueba RPC es simulada y la migración se inspecciona estáticamente. Quedan pendientes el inventario real y la ejecución autenticada en staging de SQL, concurrencia y temporadas cerradas. Las comprobaciones locales no acreditan la instalación ni el despliegue.
