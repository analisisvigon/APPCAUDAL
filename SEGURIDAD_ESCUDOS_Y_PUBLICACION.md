# Incidencias independientes

## SEC-ESCUDOS-001 — escritura anónima

Prioridad alta, reportada por el propietario. Las policies de escritura anónima del bucket escudos requieren revisión independiente. En esta fase no se accedió a las policies instaladas ni se verificó su explotabilidad.

El frontend usa uploadPublicFile para el bucket escudos. Una policy para PUBLIC también puede aplicar al rol anon. Revisar INSERT, UPDATE (USING y WITH CHECK), DELETE, SELECT y grants efectivos. Si se confirma escritura anónima, pueden introducirse o alterarse objetos sin autenticar. Ser un bucket público solo justifica la lectura pública cuando corresponde, no la escritura.

Recoger definiciones exactas con el SELECT siguiente y preparar una migración separada. Definir los autores legítimos, la propiedad de rutas y los posibles consumidores existentes antes de restringir. Probar anon, usuario autenticado sin permiso, usuario autorizado y otros buckets con nombres similares. No mezclar con las nuevas tablas o buckets de Sesiones.

    select policyname,roles,cmd,qual,with_check
    from pg_policies where schemaname='storage' and tablename='objects';

No se alteraron policies ni se realizaron pruebas de subida a producción.

## PUB-001 — origen de commits y pushes

Evidencia de solo lectura recogida el 30/11/2026:

* HEAD inicial 321c040, autor/committer MIGUEL VIGON y mensaje 1. Los commits anteriores tienen el mismo patrón y reflog local con entrada commit.
* El log C:/Users/mvigo/AppData/Roaming/Code/logs/20261130T074746/window1/exthost/vscode.git/Git.log registra commits a las 07:55:13, 08:06:26, 15:09:50 y 16:40:04, mediante git -c user.useConfigOnly=true commit --quiet --allow-empty-message --file -.
* El mismo log registra pushes origin main:main a las 07:55:22, 08:06:36, 15:09:57 y 16:40:13. Las horas son las escritas por el host en ese log.
* No se configuró core.hooksPath en la consulta. .git/hooks contiene solo muestras. La búsqueda en scripts/package.json y carpetas locales consultadas no identificó un comando de autocommit.
* VS Code tiene git.enableSmartCommit y git.autofetch activos. Estos ajustes no acreditan un temporizador de commit/push. No hay una extensión de autocommit identificada en el inventario consultado. Las tareas programadas de nombre relacionado con sincronización consultadas son del sistema y no muestran una tarea Git.

Conclusión acreditada: el canal de ejecución es la integración Git de VS Code. El log no identifica si lo inició el usuario, una extensión o automatización invocando comandos del editor. No se debe afirmar que los commits sean automáticos solo por su mensaje. No se modificaron ajustes ni se detuvieron procesos.

Para atribuir la acción exacta, observar el próximo evento autorizado con Git Output y el diagnóstico de extensiones habilitado, comparando hora y acción. Como medida operativa para la fase 1 se propone trabajar en un directorio de laboratorio independiente sin remoto de producción y revisar commits pendientes antes de publicar. No crear un bloqueo de hooks que interfiera con operaciones del propietario sin acordarlo.

La autorización conceptual de diseño no constituye autorización para publicar. No se consultó Vercel en esta fase.
