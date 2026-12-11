# NEXO CLUB · Guía breve de mantenimiento

Aplicable al uso habitual de un OWNER y tres STAFF de un equipo principal, con histórico de lectura por club, equipo y temporada (CTS). Usar el [informe de cierre](AUDITORIA_NEXO_CLUB_FINAL.md) como referencia del estado acreditado y el [roadmap](ROADMAP_MEJORAS_NEXO_CLUB.md) para decidir qué trabajo aplazado merece retomarse.

## Antes de cambiar o publicar

1. Definir el recorrido, quién lo usa y qué debe poder leer o guardar en una temporada abierta y en una cerrada. Seguir el componente real, su servicio y el contrato instalado. Si la ruta existe en ambos shells, comprobar dónde entra el cuerpo técnico y dónde se consulta el histórico.
2. Reutilizar la lógica y los identificadores existentes. Acotar el diff a la funcionalidad acordada. Añadir una regresión directa cuando el fallo o el contrato nuevo quede fuera de las pruebas actuales.
3. Ejecutar las suites del módulo, `npm.cmd run build` y `git diff --check`. Probar guardar, recargar y cambiar de equipo o temporada con datos de prueba. En impresión y vídeo, revisar el resultado final con una comprobación visual cuando el entorno automatizado no pueda hacerlo.
4. Verificar que la versión de frontend es compatible con los contratos ya instalados y que Git contiene solo el cambio previsto. Tras una publicación autorizada, comprobar el commit y el entorno de Vercel y la actualización de la PWA. Si el navegador conserva una versión antigua, usar el aviso de actualización después de guardar o descartar los cambios.

## Supabase, permisos y RLS

- Para cada modificación SQL necesaria, registrar el objetivo, los objetos afectados, el orden, la versión compatible y la evidencia de instalación. Preparar diagnóstico de solo lectura, migración pequeña, verificación posterior y reversión. Comparar definiciones reales, claves foráneas, triggers, propietario, permisos y `search_path` cuando proceda.
- Verificar OWNER y STAFF autorizado con su identidad. Cuando cambie el aislamiento, verificar también STAFF revocado, CTS distinto y temporada cerrada. Distinguir resultados `OK`, `FALLO` y `OMITIDO` y registrar la causa de cada omisión. Probar las escrituras legítimas además de las lecturas cuando haya datos de prueba adecuados.
- Mantener RLS. Las RPC de escritura deben comprobar alcance, estado de temporada y datos de destino en el servidor. Limitar `EXECUTE` y acceso directo según el flujo. El navegador usa las credenciales de su sesión. Google Forms conserva su canal de servicio fuera del navegador.
- La lectura por URL de los buckets públicos es un contrato distinto de sus permisos de escritura. Para los archivos privados, persistir referencias de Storage y generar URLs firmadas al leer. Mantener la atribución y autoría histórica.

## Conflictos, guardados parciales e histórico

- Ante `PT409`, conservar los cambios pendientes y revisar la versión del servidor. Reconciliar a través del flujo previsto y reintentar con una revisión vigente. Mantener diferenciados los conflictos de aplicación y los errores transitorios de PostgreSQL, como `40001` real y `40P01`.
- Si una escritura puede haberse confirmado pese a un error de red, comprobar primero la fila y el archivo asociado. Reutilizar el identificador de intento donde el contrato lo admita. Tras un guardado por fases, indicar qué recibos se confirmaron. En Storage, evitar eliminar un objeto si PostgreSQL puede haber confirmado su referencia.
- Usar UUID y evidencias CTS para alta, baja y pertenencia. Conservar las sesiones realizadas, sus snapshots, notas y estadísticas. Una temporada cerrada conserva su protección aunque el usuario pueda consultar el histórico. Dejar sin atribución las filas antiguas sin respaldo verificable.

## Copias de seguridad y reversión

- Antes de una migración de alto impacto, comprobar la copia de seguridad disponible y su proceso de restauración. Si se modifican funciones, vistas, políticas o triggers, guardar la captura previa exacta, su huella y la fecha de aplicación en una ubicación de acceso controlado.
- Vincular cada respaldo al cambio al que corresponde. En 2A usar el [procedimiento de captura y reversión](seguridad-2a-cierre.md#captura-y-reversión-del-cierre). La reversión SQL consolidada dispone de comprobaciones transaccionales y aún no se ha ensayado en PostgreSQL. Revisar dependencias posteriores antes de considerarla.
- Ensayar cambios de riesgo solamente donde puedan usarse filas sintéticas sin integraciones externas activas. Un `ROLLBACK` de PostgreSQL no revierte notificaciones o webhooks ejecutados fuera de la transacción. Si no hay entorno aislado, registrar qué pruebas se omiten y usar comprobaciones de catálogo y lecturas para la revisión disponible.
- Valorar la reversión de frontend y la de SQL por separado según el contrato vigente. Conservar un commit y una migración de referencia compatibles. Ante una incidencia, guardar el ID, CTS, operación, código, revisión y hora antes de intervenir.

## Consumo de Supabase

Si reaparece un pico, anotar el intervalo y qué pantalla se estaba usando. Correlacionar CPU, memoria y latencia del panel con el recuento de peticiones del navegador. Revisar repetición por foco, paginación, amplitud de las consultas y coste en RLS. Aplicar índices, ampliar caché o cambiar el tamaño de lotes solo cuando haya evidencia del cuello de botella. Registrar los resultados antes y después y distinguirlos de los fixtures locales.

## Antes de habilitar PLAYER para usuarios reales

1. Probar una identidad PLAYER representativa y confirmar qué filas individuales puede leer. Verificar que no puede acceder a otros jugadores, equipos, temporadas o funciones reservadas al personal. Verificar también descarga y acceso directo por URL de los recursos que se le muestran.
2. Validar permisos efectivos y revocación en Supabase, con RLS y grants del entorno real. Confirmar que las rutas frontend de PLAYER y STAFF cargan el flujo correspondiente y que la PWA no conserva una versión incompatible.
3. Mantener `get_my_team_load_evolution` deshabilitada hasta acreditar pertenencia CTS, ventana temporal y supresión de cohortes que permitan inferir datos de otras personas. La lectura individual tiene su propia validación y puede mantenerse bajo su contrato existente.
4. Registrar la decisión, las pruebas realizadas y cómo retirar el acceso si aparece un problema. Habilitar usuarios reales requiere aprobación expresa del propietario.
