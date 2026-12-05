# HU-034 · Ausencias por rango
[Issue #109](https://github.com/senkuch4n/nutri-bot/issues/109) · Rama `feat/hu-034-ausencias-por-rango`
[HU validada](../../docs/hu-ausencias-por-rango.md) · [Diseño técnico](../../Refactorizaciones/ausencias-por-rango.md)

## Specs

- S1: «Desde el panel puedo cargar, editar o quitar una ausencia como un solo bloque. Si elijo del 1 al 20 de enero, ambas fechas quedan incluidas.»
- S2: «Durante el rango, el bot muestra el aviso al iniciar el chat, junto al menú, sin repetirlo en cada mensaje. El bot sigue funcionando: no ofrece turnos dentro del rango y sí puede ofrecerlos fuera del rango.»
- S3: «Si ya hay turnos dentro del rango, el panel me muestra cuáles son y me deja guardar. No cancela ni reprograma esos turnos ni avisa automáticamente a los pacientes afectados.»
- S4: «Al terminar la ausencia, el aviso deja de aparecer automáticamente. Desde el 21 de enero vuelve a aplicar el horario habitual, sin garantizar que haya turnos ese día.»
- S5: «Si el paciente pide hablar con la nutricionista durante la ausencia, el bot registra su consulta para el regreso, sin enviar una alerta inmediata, y aclara que no debe esperar respuesta antes de esa fecha.»
- S6: «¡Hola! La nutricionista no está atendiendo hasta el 20 de enero inclusive. Retoma la atención a partir del 21 de enero. Mientras tanto, podés consultar los próximos turnos disponibles por acá.»

## Tasks

- T1 — S1–S4 · Persistencia y disponibilidad compartida con pruebas de reserva, aislamiento y concurrencia · Ruta: ODD + verificación independiente · Verificada en Postgres descartable · Commits: `6d22302`, `06e4252`
- T2 — S1, S3 · Edición de ausencias y confirmación de turnos afectados en el panel · Panel, acciones y build verificados; demo móvil/escritorio no ejecutada · Commit: `cf130d9`
- T3 — S2, S4–S6 · Aviso de inicio y derivación diferida en WhatsApp · Implementada; suite, diferencial y Postgres descartable aprobados. Pendiente ejecución independiente de conversación/digest · Commits: `d36a5fd`, `0b9afbc`

## Log

- L1: «arranquemos con ek desarrikki»
- L2: `develop` y `origin/develop` coinciden en `7584c6d`. `backlog/HU-026.json` en `origin/develop` marca `implementando`; #69 tiene `migración` y `estado: en curso`; el PR #97 sigue abierto. No transicionar HU-034 a `implementando` ni crear la migración mientras la HU-026 ocupe el candado. Revalidar con GitHub y `develop` antes de empezar T1.
- L3: «bueno, mientras joel revisa eso, sigamos con nuestra hu, si es que no tiene interferecnia»
- L4: Matriz S1–S6 y recorrido de demo preparados en el diseño técnico. No cambian el alcance, ni ejecutan el bot, ni requieren migraciones. En ese momento T1 seguía bloqueado; T2 y T3 siguen dependiendo de T1.
- L5: #97 integrado en `develop` (`2ce6ed2`); #69 cerrado y Project en Terminada. Se registró la liberación del turno; no quedan issues abiertos con `migración` y `estado: en curso`. El PR documental #111 sincroniza el backlog. La rama HU-034 avanzó por fast-forward a `2ce6ed2`.
- L6: «enotneces hgaamso la hu que estamos trabajando». Se inicia T1 tras confirmar el candado libre.
- L7: T1: RED 2/25 y 5/5; GREEN 30/30. `db:generate`, validación Prisma y typecheck global OK; suite 4.986 pasadas, 2 omitidas. Postgres 16 descartable aplicó las migraciones y verificó FK tenant/agenda, fechas, reconfirmación/turno intacto si la reserva gana y rechazo sin escrituras si gana la ausencia. Verificación independiente inspeccionó la evidencia y constató paridad de disponibilidad sin ausencia en un probe acotado. Sin base real ni WhatsApp. T2 y T3 no se pisan y pueden arrancar juntos.
- L8: T2: RED 11 fallaron / 32 pasaron; GREEN y verificador 43/43. Resultado del guard de escritura inspeccionado, sin demo autenticada en navegador. T3: RED inicial 6 fallaron / 22 pasaron; GREEN 28/28; regresión de rangos consecutivos primero falló y luego 36/36 pasaron. La auditoría independiente inspeccionó `d36a5fd` pero no ejecutó pruebas por sus restricciones de aislamiento. La corrida del parent en la copia aislada conservó los resultados de 112 casos existentes. Typecheck de cuatro workspaces, build de Next.js y suite global OK (5.006 pasadas, 2 omitidas).
- L9: El probe real S5 detectó un error preexistente al anexar mensajes: PostgreSQL no UTC almacenaba `03:11Z` como `00:11Z`. RED unitario 1 falló / 23 pasaron; GREEN 24/24 tras normalizar UTC. Nueva instancia descartable aplicó migraciones y dio PASS S1–S5: consultas diferidas pendientes sin digest, consulta previa entregada una vez al retomar, otro consultorio sin interrupción. Verificador auditó la corrección y la evidencia SQL sin reejecutar. Suite y typecheck finales OK (5.006 pasadas, 2 omitidas); no hubo demo en navegador ni mensajes reales.
- L10: «sabes que esto subelo a gitub en pr, para que joel lo merge por que no lo podemos probar». Entrega: un PR a `develop`, con bloques de revisión separados por commits para persistencia, panel, bot y corrección UTC. Se informan los checks pendientes; el merge queda a cargo de Joel.
