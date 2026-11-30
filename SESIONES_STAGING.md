# Staging de Sesiones — procedimiento previo

## Opción inicial

Usar Supabase local con CLI y un runtime de contenedores en un directorio de pruebas independiente. Incluye PostgreSQL, Auth, Storage y Edge Functions reales. Evita crear un servicio cloud de pago. Comprobar previamente la licencia del runtime elegido. Si el equipo no puede mantener contenedores, evaluar después un proyecto cloud separado disponible en la cuenta, con revisión de sus límites y coste antes de crearlo.

Referencias oficiales consultadas:

* https://supabase.com/docs/guides/local-development
* https://supabase.com/docs/guides/local-development/cli/getting-started
* https://supabase.com/docs/guides/functions/development-environment
* https://supabase.com/docs/reference/cli/v0/supabase-db-dump

## Estado observado

En esta sesión Get-Command no encontró docker ni supabase en PATH. No se instalaron dependencias ni se arrancó un backend. El repositorio tiene .env.staging.example y scripts/checkStagingEnv.mjs. Este último solo acepta proyectos cloud con referencia de 20 caracteres y rechaza un backend local. En fase 1 se adaptará con un modo local explícito que acepte únicamente loopback, manteniendo el control actual para cloud.

No existe aún una cadena única de migrations de Supabase que reproduzca el esquema desplegado. Los archivos supabase_sessions_01_runtime_staging.sql contienen fixtures con IDs del entorno real y bloqueo manual. No deben servir como seed del staging nuevo.

## Preparación reproducible de fase 1

1. Preparar un directorio independiente fuera del checkout conectado a Vercel, por ejemplo un directorio de laboratorio elegido por el usuario. Instalar versiones fijadas de CLI y runtime y registrarlas en el informe. Acreditar que Auth/Storage/DB/servicios apuntan al entorno local.
2. Inicializar allí supabase init y después supabase start. Exponer servicios solo en loopback. Mantener puertos y nombres diferenciados. Las descargas consumen espacio local y red. No ejecutar supabase link, db push ni reset sobre un proyecto remoto.
3. Preparar baseline solo de estructura: tablas, funciones, triggers, índices, RLS y grants de las dependencias. Revisar SQL antes de restaurar en local, incluidos triggers que llamen servicios externos, cron, secretos incrustados, referencias a usuarios concretos y extensiones. Un dump estándar excluye objetos gestionados de auth/storage; las policies personalizadas y metadatos de buckets requieren inventario explícito. No copiar auth.users, storage.objects ni archivos personales de producción.
4. Instalar únicamente el baseline revisado en staging. Crear buckets sintéticos con límites y policies equivalentes. Mantener vacío el contenido de producción. Comprobar los contratos V5, V3, distribuciones, 03C, métrica, numeración y eliminación antes de desarrollar su sustitución.
5. Seed sintético con IDs nuevos: club A/equipo A y B, club B, temporada abierta y cerrada, OWNER, STAFF A, STAFF B y usuario sin permiso. Crear usuarios mediante Auth local, correos de prueba y contraseñas aleatorias almacenadas fuera de Git. Crear membresías y CTS respetando sus guards instalados. Nunca reutilizar UUID de producción.
6. Crear tareas y sesiones ficticias con y sin historial. Generar pequeños PNG/JPG/WebP/PDF y archivos con límite excedido o MIME inválido. Registrar SHA-256 de los fixtures. Crear una tarea personal y otra compartida por equipo, distribución V1 y pizarra métrica. Los casos históricos se construyen con contrato antiguo local y permanecen intactos tras instalar la fase siguiente.
7. Ejecutar Edge Functions con supabase functions serve. Usar las claves de ese stack exclusivamente en el servicio. El cliente solo recibe URL y clave pública locales. La prueba final usa las mismas verificaciones JWT que producción.
8. Desde dos clientes independientes, iniciar sesión con signInWithPassword en Auth real y ejecutar HTTP/RPC/Storage con sus JWT. Las llamadas privilegiadas se limitan a seed, configuración y worker. Guardar solo códigos, hashes, IDs ficticios y resultados, sin JWT ni contraseñas.
9. La matriz concurrente debe usar barreras para solapar requests. Inyectar fallos solo en staging mediante dependencias del servicio o mecanismos de test privados, sin puertas administrativas expuestas al navegador. Incluir caída después de commit antes de entregar respuesta.
10. Para cada fase conservar baseline, migración, seed, resultado y versión de herramientas. Restablecer exclusivamente ese stack local cuando sea necesario. Las pruebas que terminan ROLLBACK no cubren por sí solas Storage ni concurrencia entre transacciones, por lo que se necesitan objetos de prueba y limpieza verificada.

## Controles del runner previstos

Antes de cualquier escritura, el runner exigirá URL local permitida o project_ref staging explícito distinto de producción, una marca del entorno de pruebas y fixtures con IDs nuevos. No imprimirá variables de entorno. Comprobará que el frontend y las funciones usan el mismo destino. .env.staging no se versionará.

El resultado de fase 1 deberá acreditar conexiones reales a Auth, DB, RLS y Storage. Si un componente no arranca, se informa como pendiente y se conserva el resto de resultados.

## Criterio para pasar a producción

Todos los escenarios autenticados de SESIONES_ESTABILIZACION_FASE_0.md deben quedar ejecutados sobre un baseline acreditado. Después se revisan SQL, rollout y reversión. Si existen snapshots nuevos con archivos históricos, la reversión debe conservar sus lectores y sus bytes. Una bandera no autoriza a desactivar RLS o a volver a depender del origen.
