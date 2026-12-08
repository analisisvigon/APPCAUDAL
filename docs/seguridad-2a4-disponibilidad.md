# Seguridad 2A.4 · Disponibilidad y sanciones

## Alcance del contrato

La RPC V2 recibe la ficha `jugadores.id` y el CTS seleccionado. La escritura exige temporada abierta, membresía activa y, para STAFF, asignación al CTS. Adquiere bloqueos de lectura sobre temporada, contexto, membresía y asignación durante la transacción. La ficha debe tener un vínculo legacy inequívoco con una pertenencia canónica del mismo UUID global y una etapa del mismo equipo. Para cancelar una sanción se envía el UUID del ciclo que el usuario confirmó. Si el ciclo cambió, el servidor devuelve `PT409`.

El estado continúa almacenado por **ficha**. Una identidad global puede tener fichas distintas en distintos CTS. Cada operación alcanza solamente la ficha ligada al CTS correspondiente. Una ficha sin vínculo inequívoco o una pertenencia con varias fichas enlazadas queda fuera de las escrituras y descuentos. Si existen procesos administrativos que reasignan esos vínculos o clonan fichas, deberán preservar o revisar los ciclos antes de hacerlo. Esta migración no acredita sanciones globales ni replica sanciones entre equipos.

Para editar disponibilidad se usa el criterio de Plantilla activa, con alta conocida no posterior a la fecha actual. Al abrir el ciclo, la RPC guarda su UUID, ficha, CTS, pertenencia y etapa en una tabla privada. Con alta sin fecha, el descuento exige esa acreditación, un partido posterior al inicio del ciclo y una pertenencia que siga activa. Una fecha conocida sigue limitando el periodo, con salida exclusiva. Una baja sin fecha o una anulación impiden el descuento. No se rellenan las 24 fechas ausentes informadas en el inventario.

El vínculo legacy tiene PK en `jugador_id` y una FK inmediata hacia la pertenencia. El índice inverso sobre la pertenencia no es único. La RPC bloquea esa pertenencia para serializar otra inserción de vínculo y rechaza si encuentra más de una ficha. Reasignar el vínculo o cambiar la identidad o etapa de la ficha invalida la acreditación, incluso si se restaura después. Modificar el saldo conserva el mismo ciclo y su contexto original. Un ciclo invalidado debe cancelarse desde una ficha activa autorizada antes de abrir otro. La cancelación y el último descuento limpian el contexto.

El descuento conserva la clave única ficha/partido/ciclo. Procesa los partidos solicitados por el cliente en orden de fecha y hora y omite candidatos anteriores a un descuento posterior ya registrado en el mismo ciclo. Si dos clientes presentan distintos partidos simultáneamente, el bloqueo de la ficha serializa el saldo. El servidor no reconstruye de oficio partidos sin consumir ni reasigna descuentos si un partido se corrige después. La comparación histórica utiliza la fecha y hora que siguen constando en el partido. Resolver regularizaciones, partidos editados retrospectivamente o el orden mundial de todos los partidos pendientes requeriría un contrato adicional.

## Competiciones y zona horaria

`partidos.competition_id` identifica una fila de `competitions`. El cliente resuelve la clasificación por clave y tipo mediante `competitionFilters.js`. El servidor exige coherencia del ID cuando existe, coincidencia de clave, ámbito compatible y tipo `official` en la fila de catálogo. Como medida conservadora, se mantiene el alcance de descuento anterior (`league`, `copa_rfef`, `playoff`). El catálogo puede excluir una coincidencia contradictoria, pero no ampliar el conjunto. Los partidos sin clasificación inequívoca no descuentan.

El SQL histórico del catálogo permite INSERT y UPDATE amplios a `authenticated`. Los paquetes 2A.1–2A.3 revisados no sustituyen ese contrato. Para habilitar una competición nueva de forma coherente, primero hay que verificar en producción la gestión de `key`, `competition_type`, `club_id` y la coherencia de `competition_id` con los partidos. Después, el filtro de descuento de React y la RPC podrán utilizar el mismo resolver basado en ID, con fallback inequívoco por clave para legados. También hay que confirmar qué competiciones computan deportivamente. Ser oficial en el catálogo y descontar una sanción pueden ser decisiones distintas.

Se conserva `Europe/Madrid` para interpretar la fecha y hora local que almacena el contrato actual. Se excluye un inicio futuro aunque el partido tenga resultado y se pospone el consumo para un partido sin hora fiable en el día en curso. Antes de cambiar la zona se necesita confirmar cómo está registrada la hora de los partidos y cuál debe ser su fuente canónica por club o por partido. La zona del navegador solo se usa como filtro orientativo en React.

## Instalación coordinada y comprobaciones

1. Ejecutar `supabase_security_hardening_2a4_verify.sql` y revisar el inventario de sanciones, consumos, fichas por CTS y catálogo. El resultado previo esperado es cero sanciones activas y cero consumos. Si cambió, detener la instalación y revisar el alcance. La migración vuelve a comprobarlo con las tablas bloqueadas y aborta ante diferencias.
2. Ensayar la migración en una base aislada con el esquema efectivo. Ejecutar la matriz de abajo exclusivamente con datos sintéticos y sesiones autenticadas. Antes del ensayo, usar el verificador con los fixtures todavía sin sanciones y sin historial. Repetirlo tras instalar y comprobar permisos, RLS y trigger.
3. En una ventana coordinada, aplicar una sola vez `supabase_security_hardening_2a4.sql`. Si caduca un bloqueo o falla una comprobación, PostgreSQL revierte la transacción. Repetir el verificador y comprobar que PostgREST reconoce `set_player_availability_v2` y `consume_player_suspensions_for_match_v2`.
4. Publicar el frontend corregido y actualizar las pestañas abiertas. La versión de `41f72dd` ya llama a la V2 para editar, por lo que recibe un error de RPC ausente hasta la instalación. Esa versión todavía llama a la firma antigua del consumo automático. Evitar el uso de disponibilidad y sanciones desde clientes anteriores durante la ventana previa a la migración. El frontend corregido usa V2 para ambas operaciones, sin fallback. Ante una RPC ausente muestra un aviso al guardar y suspende el lote automático. Una vez instalada la migración, ambas firmas antiguas quedan protegidas. La cancelación de un ciclo exige actualizar la pestaña para enviar el UUID confirmado.

### Ensayo local ejecutable

En una instancia PostgreSQL desechable y vacía, con los roles del fixture aún libres, ejecutar como `postgres`:

```powershell
createdb nexo_2a4_test
psql -X -v ON_ERROR_STOP=1 -d nexo_2a4_test -f scripts/security2a4.fixture.sql
```

El fixture instala las migraciones reales sobre un esquema mínimo, simula los helpers de autorización, prueba las RPC y revierte las mutaciones de los casos al terminar. Para probar concurrencia sobre los datos sintéticos que quedan disponibles, abrir dos conexiones a esa misma base:

1. En A, ejecutar `BEGIN`, fijar `SET LOCAL ROLE authenticated` y `select set_config('request.jwt.claim.sub', fixture_id(8)::text, true)`, y abrir una sanción mediante `select * from set_player_availability_v2(fixture_id(14), fixture_id(3), 'suspended', 2)`. Mantener la transacción abierta.
2. En B, como administrador, ejecutar `BEGIN; SET LOCAL lock_timeout = '500ms';` y por separado `update club_team_season_permissions set club_id = club_id where membership_id = fixture_id(7)` o `update club_seasons set status = 'closed' where id = fixture_id(1)`. Cada prueba debe agotar el bloqueo mientras A siga abierta. Ejecutar `ROLLBACK` en B tras cada intento.
3. Repetir en orden inverso. B revoca la asignación o cierra la temporada y confirma primero. La operación autenticada de A debe terminar con `42501`, sin crear ciclo. Volver a preparar el fixture en una base vacía para el otro supuesto.

El ensayo aislado no reproduce las políticas ni los triggers de producción ajenos a la migración. La matriz siguiente describe la validación con el esquema efectivo.

### Matriz de ensayo SQL

Usar dos CTS abiertos, uno cerrado y fichas con relaciones acreditadas. Crear el ciclo desde la V2 antes de la fecha ficticia de los partidos elegibles, o preparar ese estado mediante el administrador de la base aislada. Para probar permisos, ejecutar mediante las sesiones de aplicación y comprobar el resultado y el saldo mediante una lectura administrativa independiente.

| Caso | Resultado esperado |
|---|---|
| OWNER y STAFF asignado | V2 permite la ficha activa del CTS. El historial visible se limita a partidos que pueden leer. |
| STAFF de otro CTS, PLAYER, usuario sin membresía activa y anónimo | La escritura o consumo son rechazados. El historial ajeno queda invisible. |
| Temporada cerrada | Ambas escrituras son rechazadas. La lectura sigue el permiso existente. |
| Ficha de otro equipo o temporada, pertenencia anulada, vínculo ambiguo | V2 rechaza la edición y el partido no descuenta de esa ficha. |
| Alta posterior al encuentro, salida ese día o anterior, baja sin fecha | El partido no descuenta. Con salida fechada posterior al partido y alta acreditada, puede descontar. |
| Alta desconocida y pertenencia activa | Solo descuenta con ciclo acreditado por la RPC, vínculo original y partido posterior al inicio. |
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

Si hay un problema de frontend, volver a la versión anterior conservando la migración. Si el problema es el descuento, suspender esa operación revocando `EXECUTE` a `authenticated` en ambas firmas de consumo. Si también es necesario suspender cambios manuales, revocar `EXECUTE` de ambas firmas de disponibilidad a `authenticated`. Mantener los triggers, RLS y la acreditación guardada con cada ciclo para conservar la protección y permitir reanudar el servicio tras corregirlo.
