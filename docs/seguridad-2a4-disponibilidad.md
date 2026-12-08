# Seguridad 2A.4 · Disponibilidad y sanciones

## Alcance del contrato

La RPC V2 recibe la ficha `jugadores.id` y el CTS seleccionado. La escritura exige temporada abierta, membresía activa y, para STAFF, asignación al CTS. Adquiere bloqueos de lectura sobre temporada, contexto, membresía y asignación durante la transacción. La ficha debe tener un vínculo legacy inequívoco con una pertenencia canónica del mismo UUID global y una etapa del mismo equipo. Para cancelar una sanción se envía el UUID del ciclo que el usuario confirmó. Si el ciclo cambió, el servidor devuelve `PT409`.

El estado continúa almacenado por **ficha**. Una identidad global puede tener fichas distintas en distintos CTS. Cada operación alcanza solamente la ficha ligada al CTS correspondiente. Una ficha sin vínculo inequívoco o una pertenencia con varias fichas enlazadas queda fuera de las escrituras y descuentos. Si existen procesos administrativos que reasignan esos vínculos o clonan fichas, deberán preservar o revisar los ciclos antes de hacerlo. Esta migración no acredita sanciones globales ni replica sanciones entre equipos.

Para editar disponibilidad se usa el criterio de Plantilla activa, con alta conocida no posterior a la fecha actual. La pertenencia activa sin fecha de alta permite gestionar la ficha hoy. El descuento exige una alta acreditada en la fecha del partido, comprueba la salida exclusiva y omite bajas sin fecha. Este criterio conserva la distinción que hace Sesiones entre pertenencia de temporada y presencia acreditada en un día concreto. El verificador cuenta las altas sin fecha para que el propietario pueda evaluar el impacto antes de instalar.

El descuento conserva la clave única ficha/partido/ciclo. Procesa los partidos solicitados por el cliente en orden de fecha y hora y omite candidatos anteriores a un descuento posterior ya registrado en el mismo ciclo. Si dos clientes presentan distintos partidos simultáneamente, el bloqueo de la ficha serializa el saldo. El servidor no reconstruye de oficio partidos sin consumir ni reasigna descuentos si un partido se corrige después. La comparación histórica utiliza la fecha y hora que siguen constando en el partido. Resolver regularizaciones, partidos editados retrospectivamente o el orden mundial de todos los partidos pendientes requeriría un contrato adicional.

## Competiciones y zona horaria

`partidos.competition_id` identifica una fila de `competitions`. El cliente resuelve la clasificación por clave y tipo mediante `competitionFilters.js`. El servidor exige coherencia del ID cuando existe, coincidencia de clave, ámbito compatible y tipo `official` en la fila de catálogo. Como medida conservadora, se mantiene el alcance de descuento anterior (`league`, `copa_rfef`, `playoff`). El catálogo puede excluir una coincidencia contradictoria, pero no ampliar el conjunto. Los partidos sin clasificación inequívoca no descuentan.

El SQL histórico del catálogo permite INSERT y UPDATE amplios a `authenticated`. Los paquetes 2A.1–2A.3 revisados no sustituyen ese contrato. Para habilitar una competición nueva de forma coherente, primero hay que verificar en producción la gestión de `key`, `competition_type`, `club_id` y la coherencia de `competition_id` con los partidos. Después, el filtro de descuento de React y la RPC podrán utilizar el mismo resolver basado en ID, con fallback inequívoco por clave para legados. También hay que confirmar qué competiciones computan deportivamente. Ser oficial en el catálogo y descontar una sanción pueden ser decisiones distintas.

Se conserva `Europe/Madrid` para interpretar la fecha y hora local que almacena el contrato actual. Se excluye un inicio futuro aunque el partido tenga resultado y se pospone el consumo para un partido sin hora fiable en el día en curso. Antes de cambiar la zona se necesita confirmar cómo está registrada la hora de los partidos y cuál debe ser su fuente canónica por club o por partido. La zona del navegador solo se usa como filtro orientativo en React.

## Instalación coordinada y comprobaciones

1. Ejecutar `supabase_security_hardening_2a4_verify.sql` y revisar el inventario de sanciones, consumos, fichas por CTS y catálogo. El resultado previo esperado es cero sanciones activas y cero consumos. Si cambió, detener la instalación y revisar el alcance. La migración vuelve a comprobarlo con las tablas bloqueadas y aborta ante diferencias.
2. Ensayar la migración en una base aislada con el esquema efectivo. Ejecutar la matriz de abajo exclusivamente con datos sintéticos y sesiones autenticadas. Antes del ensayo, usar el verificador con los fixtures todavía sin sanciones y sin historial. Repetirlo tras instalar y comprobar permisos, RLS y trigger.
3. En una ventana coordinada, aplicar una sola vez `supabase_security_hardening_2a4.sql`. Si caduca un bloqueo o falla una comprobación, PostgreSQL revierte la transacción. Repetir el verificador y comprobar que PostgREST reconoce la V2.
4. Publicar el frontend después de verificar la V2. La firma anterior deriva exclusivamente el CTS del vínculo canónico y delega a la misma validación. Las pestañas antiguas pueden seguir haciendo cambios ordinarios. Para cancelar un ciclo vigente deben actualizar, puesto que la firma anterior no puede enviar una confirmación vinculada al ciclo. Cuando ya no haya clientes que utilicen la firma antigua, revocar su EXECUTE a `authenticated` en un cambio posterior.

### Matriz de ensayo SQL

Usar dos CTS abiertos, uno cerrado y fichas con relaciones acreditadas. Crear el ciclo desde la V2 antes de la fecha ficticia de los partidos elegibles, o preparar ese estado mediante el administrador de la base aislada. Para probar permisos, ejecutar mediante las sesiones de aplicación y comprobar el resultado y el saldo mediante una lectura administrativa independiente.

| Caso | Resultado esperado |
|---|---|
| OWNER y STAFF asignado | V2 permite la ficha activa del CTS. El historial visible se limita a partidos que pueden leer. |
| STAFF de otro CTS, PLAYER, usuario sin membresía activa y anónimo | La escritura o consumo son rechazados. El historial ajeno queda invisible. |
| Temporada cerrada | Ambas escrituras son rechazadas. La lectura sigue el permiso existente. |
| Ficha de otro equipo o temporada, pertenencia anulada, vínculo ambiguo | V2 rechaza la edición y el partido no descuenta de esa ficha. |
| Alta posterior al encuentro, salida ese día o anterior, alta desconocida, baja sin fecha | El partido no descuenta. Con salida fechada posterior al partido y alta acreditada, puede descontar. |
| Mismo UUID global, dos CTS con fichas distintas | El partido descuenta únicamente de su ficha CTS. Una petición V2 con el CTS de una ficha y el ID de la otra se rechaza. |
| Oficial jugado posterior al inicio, amistoso, futuro, suspendido, cancelado o aplazado | Solo el oficial elegible descuenta. Probar también resultado consignado antes de la hora y competición incoherente. |
| Partido previo al inicio del ciclo y partido previo a uno ya consumido | Saldo e historial se mantienen. |
| Doble envío concurrente del mismo partido | Una fila de auditoría por ciclo y un descuento. El último descuento deja el estado disponible, contador cero y limpia el ciclo. |
| Confirmación de cancelación para un ciclo sustituido | `PT409`. La sanción nueva se conserva. |
| Revocación o cierre concurrentes | Si la revocación/cierre obtiene el bloqueo primero, la escritura se deniega. Si la RPC obtiene los bloqueos primero, termina antes de la revocación/cierre. |
| Escritura directa como `authenticated` | La modificación de los campos protegidos se rechaza, al igual que las escrituras del historial. Los campos normales de Plantilla siguen sujetos a las políticas existentes. |
| Plantilla y Convocatoria | Editar desde ambas vistas, releer la ficha y comprobar estado, confirmación y recuento. Cambiar de contexto durante una petición y verificar que no se aplica su respuesta al nuevo CTS. Una petición ya enviada puede terminar en el CTS original. |

Las suites JavaScript comprueban cargas útiles, transiciones y cambio de contexto. La auditoría estática SQL verifica el contrato escrito. Ninguna sustituye el ensayo de la matriz con RLS, triggers y bloqueos efectivos.

## Reversión

Si hay un problema de frontend, volver a la versión anterior conservando la migración. La firma anterior sigue siendo compatible con las operaciones habituales y el historial queda acotado. Si el problema es el descuento, suspender únicamente esa operación revocando `EXECUTE ON FUNCTION public.consume_player_suspensions_for_match(uuid) FROM authenticated` en una transacción administrativa aprobada. Si también es necesario suspender cambios manuales, revocar `EXECUTE` de ambas firmas de disponibilidad a `authenticated`. Mantener el trigger y RLS para que no reaparezcan vías alternativas. Rehabilitar los permisos solo al publicar un contrato corregido y comprobado. No revertir saldos, borrar consumos ni restaurar las definiciones o políticas inseguras anteriores.
