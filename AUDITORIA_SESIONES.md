# Auditoría de Sesiones · 30 de noviembre de 2026

Incidencia importante confirmada: la incorporación de tareas con uploads falla en planned_library_snapshot (03C, SQLSTATE 0A000) porque falta el servicio de copia histórica. La lectura de fotografías depende todavía del origen vivo. Ver SESIONES_03C_ARCHIVOS.md para condición, dependencias, inventario y ampliación propuesta.

Actualización posterior aprobada: SESIONES_MC_MANUAL_Y_GUARDADO.md sustituye la propuesta de entidad deportiva y la restricción semanal descritas aquí. MC será manual por sesión. Este informe conserva el diagnóstico del contrato anterior.

## Incidencias y gravedad

| Prioridad | Recorrido | Hallazgo y decisión |
|---|---|---|
| Crítica para la coherencia | Guardar cambios | Cada RPC confirma su propia transacción. Una revisión CAS impide pisar cambios concurrentes pero no revierte los pasos anteriores. El caso del MC es una manifestación real. Propuesta transaccional pendiente de revisión. |
| Importante | MC y fechas | El trigger V4 asocia cada número a una semana natural por CTS y admite un solo número por semana. Rechaza MC 1 el lunes 30 si está asignado en la semana del 23. El 409 corresponde a SQLSTATE 23505. El selector y la validación previa usan ahora las sesiones conocidas del CTS. El servidor resuelve carreras y registros que la lista no contiene. |
| Importante | Portada del 26 | La medida recibida deja 376,25 px para un bloque inferior de 421,93 px. El campo tenía 72 mm fijos además de la leyenda y las notas. En densidad compacta los diagramas usan la altura libre con un mínimo de 48 mm. El contenido excesivo continúa sujeto a medición. |
| Importante | Plantillas anteriores a V3 | La ausencia de demarcación específica puede ser legítima. La apertura y la impresión por rango usan el snapshot de distribución y las posiciones guardadas en el roster. Se conserva el nombre histórico si falta el de camiseta. Los jugadores sin demarcación ocupan una banda propia. |
| Importante | PDF de consulta | El parámetro para sincronizar condicionaba también la selección de columnas V3. Se separaron capacidad de lectura y autorización de sincronización. Los inactivos se excluyen incluso en consulta, conservando sus disponibilidades almacenadas. Una disponibilidad ajena al roster completo ahora produce un error. |
| Menor | Diagnóstico y recuperación | El diagnóstico descarga un JSON y desglosa los dos campos inferiores. Un conflicto de revisión bloquea también las entradas indirectas a Guardar. El primer guardado conserva el VALOR introducido si falla un paso posterior. |

## Recorridos y protección de datos

* **Creación, borrador y edición.** La creación devuelve un UUID antes de guardar cabecera y ejercicios. El servidor devuelve una revisión por escritura. La ficha recarga los pasos y verifica los resultados. Una respuesta perdida al crear exige localizar el borrador antes de reintentar. No hay una acción de duplicación de la sesión completa en el editor auditado. Copiar una tarea de Biblioteca al ejercicio crea un snapshot, y copiar planificación semanal tiene otro recorrido.
* **Secuencia de guardado.** Según los campos modificados, el orden es creación, desasignación del MC si cambia la semana, cabecera y ejercicios, sincronización inicial del roster, disponibilidad, invitados, dimensiones del campo, distribuciones y medidas por ejercicio, VALOR, MC y material. Las fases posteriores pueden fallar con las anteriores ya confirmadas. Una lectura de verificación fallida tampoco revierte la RPC. Los mensajes de pasos completados son evidencia positiva, no un inventario exhaustivo de lo persistido.
* **Validación y recuperación.** Antes de escribir se comprueban campos del editor, notas, invitados, dimensiones, distribución, VALOR y restricciones conocidas de MC. Los permisos siguen en el servidor. La revisión 40001 exige conciliación, un rechazo semanal permite corregir el MC y una respuesta incierta requiere recarga. Una recarga puede descartar cambios locales pendientes. En una sesión congelada el cambio de fecha tiene su propia conciliación.
* **Altas, bajas y reincorporación.** El SQL V3 comprueba CTS, fecha, actividad de la pertenencia y realización. Concilia por identidad estable; una baja desactiva la fila para esa sesión. El contrato pretende reactivar al mismo jugador si vuelve a ser elegible. La distribución reconcilia los IDs activos y las zonas se vinculan a los IDs de ejercicio. Debe verificarse la reincorporación real con una nueva pertenencia y con notas previas en un entorno de pruebas.
* **Disponibilidad, invitados y realización.** La confirmación y numeración de planificación y la confirmación de realización son operaciones distintas. La realización registra estados finales y snapshot de invitados. Una sesión pasada puede seguir siendo solo planificación. El PDF individual consume la ficha abierta y el lote recarga datos guardados. Para comparar resultados deben coincidir los cambios guardados.
* **Permisos, numeración y eliminación.** La edición general de esta interfaz exige owner/admin activo y temporada abierta. STAFF dispone de consulta y las acciones con permisos propios se comprueban por separado. La eliminación exige confirmación, CTS, ID y revisión, con comprobación posterior de desaparición y auditoría interna. La carga del listado llama a la reconciliación de numeración. Exportar un rango puede sincronizar sesiones elegibles cuando el usuario tiene escritura. Por eso no se empleó la aplicación de producción como banco de pruebas.

## Decisiones estructurales

1. **Guardado compuesto.** Proponer una RPC con CTS, revisión inicial, clave idempotente para creación/reintentos y los bloques modificados. Debe validar y bloquear una vez, aplicar todas las mutaciones autorizadas en una transacción, conservar las auditorías y devolver ID y revisión final. Revisar primero las funciones que incrementan revisiones, la numeración que afecta a otras sesiones y las operaciones de Storage, que requieren confirmación y limpieza separadas. Mantener confirmación de realización y eliminación como acciones expresas. Para conflictos, ofrecer recuperación de las ediciones pendientes frente al estado recargado.
2. **Microciclos deportivos.** Proponer identidad estable y fechas de inicio/fin por CTS, con asignación explícita de sesiones. Antes de diseñar el SQL, decidir si los intervalos pueden solaparse o dejar huecos y qué ocurre al mover una sesión fuera del intervalo. La identidad actual, el calendario, la copia de semanas, plantillas y agregados de carga y recuperación trabajan con semanas de siete días. Distinguir navegación semanal de pertenencia deportiva. Conservar las asignaciones históricas unívocas y revisar las ambiguas antes de cualquier migración. Eliminar solo la comprobación del trigger produciría números que los lectores actuales consideran contradictorios.

## Matriz de verificación

| Casos | Verificación local | Pendiente con datos reales o en staging |
|---|---|---|
| Pre-V3 y V3, nombre de camiseta ausente, jugador sin demarcación, activos/inactivos | Modelos de jugadores, store, exportación por rango y snapshots | Ficha nº 1 y PDF de consulta con cuenta STAFF |
| Pasada, actual, futura, realizada, abierta/cerrada, altas y bajas | Contratos SQL inspeccionados y auditados estáticamente, modelos y lecturas simuladas | Ejecución autenticada de RPC, revocación concurrente y reincorporación |
| Borrador parcial, rechazo de validación, CAS 40001, pérdida de respuesta de lectura | Simulación del manejador real de Guardar, UUID y revisión de la segunda RPC, bloqueo y mensaje | Fallos de red en staging entre las demás etapas |
| MC en la misma semana, domingo/lunes, otro CTS, traslado de la propia sesión | Pruebas del modelo V4 y del filtro previo | Dos usuarios asignando MC a la vez |
| Uno y varios ejercicios, tareas simultáneas, varias formaciones, plantilla vacía y de 24, texto excesivo | Generación PDF y comprobación del validador | Contenido íntegro de la sesión nº 1 |
| Una, dos y tres imágenes con distintas proporciones, individual y lote | Chrome, dimensiones de imágenes y cajas, conteo y tamaño de páginas. Regresión de portada con las alturas facilitadas | Resultado en la ficha real corregida |
| Realización, estados finales, estadísticas y borrado | Suites de realización, numeración y eliminación con servicios simulados y comprobaciones del SQL del repositorio | Ciclo autenticado con sesiones prescindibles de staging |

El archivo `diagnostico_sesiones_mc_plantilla.sql` permite inspeccionar el MC 1, los borradores y el roster del CTS mediante un SELECT. El fragmento `scripts/diagnostico-impresion-sesion.js` genera el informe geométrico directamente en el navegador.
