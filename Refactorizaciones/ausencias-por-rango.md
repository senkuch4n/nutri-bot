# SDD · HU-034: Ausencias por rango

[Alcance funcional validado](../docs/hu-ausencias-por-rango.md) · [Issue #109](https://github.com/senkuch4n/nutri-bot/issues/109)

## Diseño

Una ausencia es un rango propio de una agenda. No se convierte en excepciones sueltas: editar o quitar el rango no debe tocar excepciones previas ni afectar otro consultorio.

| Superficie | Cambio |
|---|---|
| Prisma | Agregar un modelo de ausencia con `tenantId`, `agendaId`, `startsOn` y `endsOn` como fechas civiles (`@db.Date`). Relación compuesta con la agenda del tenant y restricción `startsOn <= endsOn`. Migración aditiva, sin reescribir excepciones ni turnos. |
| Dominio de disponibilidad | Consultar rangos que intersectan la ventana pedida; evaluar las fechas con la zona horaria de la agenda. Un rango bloqueado prevalece sobre horas especiales; si dos rangos cubren el mismo día, quitar uno no habilita el día mientras el otro siga vigente. Listado y validación final deben compartir la regla. |
| Dominio de turnos | Crear, editar y quitar ausencias bajo el mismo lock transaccional que protege `createAppointment`. Al guardar, volver a consultar los turnos afectados dentro del lock; un turno agregado desde la vista previa se muestra antes de confirmar de nuevo. No se escribe en registros de turnos existentes. |
| Panel | Agregar la edición del bloque en `/disponibilidad`. Obtener agenda y tenant de la sesión, sin confiar en IDs de alcance enviados por el formulario. Mostrar los turnos afectados antes de guardar. |
| WhatsApp | Resolver la ausencia activa al iniciar una sesión, no en cada respuesta del menú. Revalidar al registrar una consulta: conservarla en `PatientInquiry` como pendiente y no encolar la alerta inmediata ni incluirla en el digest nocturno durante la ausencia. La profesional la encuentra en Avisos; no se agrega un envío automático al regreso. |

## Cortes de implementación

1. Persistencia y disponibilidad compartida: migración, tenant, fechas y guardas de turnos. No empezar la migración hasta verificar el candado del equipo.
2. Panel: rango editable, confirmación con turnos afectados y estado posterior al guardado.
3. Bot: aviso en la primera respuesta de la sesión, compatibilidad con el menú y consultas pendientes sin alerta inmediata.

## Verificación prevista

- Pruebas públicas de disponibilidad y reserva: límites inclusive, horas especiales, edición/borrado, aislamiento entre tenants y rechazo de un horario mostrado antes del bloqueo.
- Prueba concurrente con Postgres descartable: ausencia y reserva se serializan; una reserva preexistente no desaparece y se vuelve a advertir si aparece después de la vista previa.
- Pruebas de panel y bot: aviso durante el rango, sin repetición dentro de la sesión, menú operativo, aviso ausente tras el fin, consulta pendiente y ningún `PROFESSIONAL_ALERT` inmediato ni digest durante la ausencia. Ningún WhatsApp real.
- Tras tocar Prisma: `npm run db:generate`, `npm run typecheck`, `npm run test`, más verificación independiente de migración, aislamiento y concurrencia. No aplicar contra una base existente para validar el diseño.

## Pruebas por criterio

| Criterio | Acción y resultado observable | Punto de partida |
|---|---|---|
| S1 · Límites y edición | Cargar 1–20 de enero, incluido el día 20; probar un solo día y rechazar fin anterior al inicio sin guardar. Editar o quitar el rango y verificar que no cambie una excepción independiente. | `packages/core/src/slots.test.ts`, `packages/db/domain/availability.test.ts`, `apps/web/src/app/(panel)/disponibilidad/actions.test.ts` |
| S2 · Disponibilidad durante la ausencia | Consultar antes del rango: no ofrecer ninguno de sus días. Intentar reservar un horario que se ofreció antes de guardar la ausencia: rechazarlo y comprobar que no se creó el turno. Buscar un horario posterior disponible. | `packages/db/domain/appointments.test.ts`, `apps/bot/src/conversation-booking.test.ts` |
| S3 · Turnos existentes | Con un turno agendado, el panel lo muestra antes de confirmar; si se suma otro entre vista previa y confirmación, vuelve a pedir confirmación. Guardar no altera hora ni estado de los turnos ni encola avisos a esos pacientes. | Pruebas de acciones del panel; escenario concurrente en Postgres descartable |
| S2, S4, S6 · Aviso | Con el reloj en el día 20 local, iniciar una sesión y comprobar el texto acordado y que el menú sigue respondiendo sin repetir el aviso. Con el reloj en el día 21 local, iniciar otra sesión y comprobar que no hay aviso. | Pruebas de conversación con reloj simulado y transporte de WhatsApp simulado |
| S5 · Consulta pendiente | Enviar una consulta durante el rango y comprobar que queda pendiente y que el paciente recibe el plazo. En la misma prueba, verificar cero alertas inmediatas y ejecutar el trabajador del digest con reloj simulado durante el rango. | `packages/db/domain/inquiries.test.ts`, `apps/bot/src/workers.test.ts` |

## Recorrido para la demo

La profesional tiene que poder programar una ausencia y saber qué turnos le quedan por resolver, sin que el paciente deje de poder usar el bot.

1. En el panel desde un celular, abrir Disponibilidad, elegir 1–20 de enero e intentar guardar. Mostrar qué pasa si hay un turno existente y comprobar que sigue intacto al confirmar.
2. En el simulador de WhatsApp, iniciar el chat el día 20 y reservar fuera del rango. Luego pedir hablar con la nutricionista: corroborar el plazo en el mensaje y la consulta pendiente en Avisos, sin alerta inmediata.
3. Simular el 21 de enero, iniciar otro chat y comprobar que desapareció el aviso. Repetir el flujo con un rango inválido y con un horario ofrecido antes del bloqueo para ver si los errores indican qué hacer.

Sin ajustes para personalizar el aviso ni un interruptor adicional para activar el rango. El recorrido queda pendiente de una implementación funcional; esta lista no es una demo ejecutada.

## Referencias de implementación

- `packages/db/domain/availability.ts` y `packages/core/src/slots.ts`: disponibilidad y reglas de excepciones.
- `packages/db/domain/appointments.ts` y `packages/db/domain/tenantScope.ts`: revalidación y lock de agenda.
- `apps/web/src/app/(panel)/disponibilidad/`: panel de horarios y excepciones.
- `apps/bot/src/conversation.ts`, `apps/bot/src/workers.ts` y `packages/db/domain/inquiries.ts`: inicio de conversación, derivación, persistencia y digest.
