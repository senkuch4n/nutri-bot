# HU-030 · Control de licencia del consultorio

**Alcance validado** · [Issue #73](https://github.com/senkuch4n/nutri-bot/issues/73) · Base: [HU-029c, PR #114](https://github.com/senkuch4n/nutri-bot/pull/114).

El impago restringe la operación del consultorio sin quitar acceso de lectura a los datos existentes ni afectar a otros consultorios. La regularización depende de cobros verificados, no de volver del checkout ni de la fecha del próximo débito.

## Comportamiento acordado

| Situación | Resultado |
| --- | --- |
| Consultorio existente aún no incorporado a facturación | Sigue operando. La ausencia de suscripción no se trata como mora. |
| Checkout abierto o abandonado sin autorizar | No incorpora al consultorio: sigue operando. Si ya había autorizado una suscripción antes, un checkout nuevo no levanta la suspensión. |
| Prueba vigente o período pagado vigente | Puede operar hasta el vencimiento que corresponda. |
| Primer rechazo verificado de una renovación | Inicia 48 horas de gracia. Los reintentos, los duplicados, los fallos de red y los reinicios no reinician el reloj. |
| Prueba vencida sin cobro o gracia vencida sin regularización | Panel y portal quedan en solo lectura. Se bloquean cambios, publicaciones, nuevas reservas, IA, recordatorios (también los ya encolados) y operación del bot. WhatsApp solo puede responder al pedido del enlace al portal. |
| Cancelación voluntaria | Conserva lo ya pagado hasta el fin del período, o la prueba hasta su vencimiento, sin gracia extra. |
| Pago posterior verificado con cobertura vigente | Reactiva el consultorio correspondiente sin intervención manual. |

El titular conserva acceso al estado de la suscripción y a la regularización. El impago no implica baja definitiva, borrado de datos ni aviso a pacientes. La baja definitiva y los detalles de exportación y retención quedan fuera de este corte.

## Avisos al titular

Avisar por email y en el panel a las **72, 48 y 24 horas** previas al vencimiento de la prueba o del período pagado. Avisar también por ambos canales ante el rechazo y la suspensión. Los avisos son para el titular, no para los pacientes.

## Evidencia para el diseño

HU-029c persiste el último estado y las fechas del cobro, pero no registra cuándo se verificó por primera vez un rechazo. `SubscriptionEvent` registra `APPLIED` o `UNCHANGED` sin guardar el estado observado del cobro. No usar `createdAt`, `lastSyncedAt` ni esos eventos genéricos como sustitutos: podrían iniciar o extender la gracia por error.
