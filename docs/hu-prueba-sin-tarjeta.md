# HU-036 · Prueba gratis de 30 días sin tarjeta para cada consultorio

**Como** Arzium,
**quiero** que cada consultorio nuevo tenga 30 días gratis sin cargar tarjeta y que, al terminar, el
sistema le pida suscribirse,
**para que** prueben Numa sin fricción y sin que nadie tenga que contar los días a mano.

**Como** titular (`OWNER`) de un consultorio nuevo,
**quiero** usar todo desde el primer día y saber cuánto me queda de prueba,
**para que** decida con tiempo si sigo y no me cobren antes de lo prometido.

Origen: [issue #124](https://github.com/senkuch4n/nutri-bot/issues/124). Se apoya en la HU-030
([#73](https://github.com/senkuch4n/nutri-bot/issues/73), PR [#127](https://github.com/senkuch4n/nutri-bot/pull/127)),
ya en `develop`. Responsable: `senkuch4n`. **Lleva migración.**

Estado: **validada por el usuario (`senkuch4n`) el 2026-12-22 y ampliada el 2026-12-23**: cambiaron D1
(orden de publicación), D3 (con el cobro apagado no se corta a nadie) y D5 (48 horas si se rechaza el primer
cobro), y se agregaron D10 (avisos previos) y D11 (volver a suscribirse con días pagos). También se sumó el
arreglo de cinco defectos que dejó la revisión de la PR #127, marcados de (a) a (e). Las decisiones D1–D11 están en
la sección 8 y las de diseño, P1–P10, en la SDD (`Refactorizaciones/prueba-sin-tarjeta.md`, §10). Falta aprobar un
solo texto: el email de un primer cobro rechazado con el consultorio ya suspendido (4.4).

---

## 1. Contexto

### 1.1 Qué existe hoy

- **Prueba de 7 días de Mercado Pago (HU-029).** El plan público "Plan mensual" ($60.000 ARS) trae 7
  días gratis. Los da Mercado Pago, así que para empezar hay que autorizar una tarjeta. Se usa una
  sola vez por consultorio y por titular (HU-029, D7b).
- **Registro (HU-026).** La titular entra con Google y carga el nombre del consultorio, su nombre
  profesional y la zona horaria. El registro queda completo cuando se crean su perfil profesional y su
  agenda principal. El alta pública está apagada por defecto.
- **Interruptor global del cobro** (`ARZIUM_SUBSCRIPTIONS_ENABLED`), apagado por defecto. Apagado: un
  consultorio sin suscripción opera sin límite de tiempo. Prendido: un consultorio nuevo sin
  suscripción autorizada no puede entrar al panel.
- **Control de licencia (HU-030, en `develop`).** Define el modo de solo lectura, los avisos por email
  y panel (72, 48 y 24 horas antes, ante un rechazo y en la suspensión), qué pasa si un cobro tarda o se
  rechaza (D5) y la reactivación con el cobro verificado. Hoy trata a un consultorio sin suscripción como
  "no incorporado": acceso completo, para siempre. Todavía no puede suspender a nadie, porque el cobro está apagado.
- **Consultorio original (`legacy-tenant`).** No pasa por el alta nueva y opera sin suscripción.
- **Volver a suscribirse (HU-029).** Quien canceló y todavía tiene días pagos paga en el acto y los pierde: el
  período nuevo no mira el de la suscripción anterior.

### 1.2 Qué es lo nuevo

1. Una prueba **propia de Numa**, que no depende de Mercado Pago ni de una tarjeta, con inicio y fin
   guardados por consultorio.
2. Un consultorio sin suscripción deja de ser un solo caso. Pasan a ser tres: **en prueba**, **prueba
   vencida** y **exento** (los que ya existían).
3. La suscripción temprana, con el primer cobro al terminar los 30 días.
4. El contador de días y los textos en el panel y en la pantalla Suscripción.
5. Quien canceló con días pagos y vuelve a suscribirse paga recién cuando terminan (D11). Usa el mismo mecanismo
   que el punto 3 y vale también para quien nunca tuvo la prueba de Numa.
6. Cinco arreglos en la suspensión de la HU-030, antes de que alguien pueda quedar suspendido:
   - (a) no avisar "suspendida" a quien acaba de suscribirse y espera el primer cobro, y avisarle si se lo rechazan;
   - (b) no perder las 48 horas porque Mercado Pago reintenta el cobro;
   - (c) después de una devolución total, no decir "Activa" y mostrar cómo volver a operar;
   - (d) decir hasta cuándo se puede operar y cuándo termina una prueba cancelada;
   - (e) que `STAFF` se entere de cualquier suspensión, no solo de la prueba vencida.

### 1.3 Lo que pidió el usuario

- "a daiana le quiero ofrecer una prueba gratuita de 1 mes, despues ya le cobraria".
- "Me gustaria que al finalizar los 30 dias se le pida la tarjeta, asi ya tenemos el cobro prendido".
- "sisi quiero esto: Si después querés ofrecerles a todas un mes sin tarjeta, ahí sí conviene que el
  sistema cuente los días y corte solo."
- Daiana se da de alta con "Registro normal, como cualquier clienta".
- Si carga la tarjeta antes, se le cobra "Al terminar los 30 días".
- Si cancela y se arrepiente con días pagos: "Cuando terminan los días que ya pagó. No paga dos veces los mismos
  días."

Del issue: la prueba arranca al completar el registro y **reemplaza** a la de 7 días (no se suman);
durante la prueba se usa todo; al vencer sin suscripción aplica la suspensión de la HU-030; corren sus
avisos de 72, 48 y 24 horas; hay una sola prueba por consultorio y por titular; el acceso después del
vencimiento vuelve con el **cobro verificado**; los consultorios existentes sin suscripción siguen
exentos.

---

## 2. Criterios de aceptación

Los escenarios marcados con (D…) aplican la decisión de ese número (sección 8); los marcados de (a) a (e), los
arreglos del punto 6 de 1.2.

```gherkin
Feature: Empezar la prueba sin tarjeta

  Scenario: La prueba arranca al completar el registro
    Given una titular que nunca tuvo una prueba de Numa
    When completa el registro de su consultorio
    Then empieza una prueba de 30 días para ese consultorio
    And entra al panel sin elegir plan ni cargar una tarjeta
    And puede usar todas las funciones
    And ve cuántos días le quedan

  Scenario: Registro a medias
    Given una titular que cargó el consultorio pero no terminó el registro
    When pasan 3 días y lo completa
    Then los 30 días cuentan desde que lo completó

  Scenario: Reintentar el registro no reinicia la prueba
    Given un consultorio con la prueba iniciada
    When la titular reenvía el formulario, recarga o vuelve a iniciar sesión
    Then las fechas de inicio y fin de la prueba no cambian

  Scenario: Con el cobro global prendido, la prueba también deja entrar
    Given el cobro de suscripciones está habilitado
    And el consultorio A está en prueba y no tiene suscripción
    When la titular de A abre el panel
    Then opera completo y no ve la pantalla de suscripción pendiente

  Scenario: Una sola prueba por titular
    Given una titular que ya usó su prueba con el consultorio A
    When completa el registro de otro consultorio con la misma cuenta de Google
    Then el consultorio nuevo no recibe otra prueba
    And queda en el mismo estado que una prueba vencida

Feature: Vencimiento

  Scenario: Avisos previos
    Given el cobro de suscripciones está habilitado
    And el consultorio A está en prueba y no tiene suscripción
    When faltan 72, 48 y 24 horas para el fin de la prueba
    Then la titular recibe en cada momento el aviso de la HU-030 por email y en el panel
    And los pacientes no reciben ningún aviso

  Scenario: Avisos previos con la tarjeta ya cargada (D10)
    Given el cobro de suscripciones está habilitado
    And la titular de A ya autorizó la suscripción durante la prueba
    When faltan 72, 48 y 24 horas para el primer cobro
    Then el aviso por email y el del panel dicen la fecha y el importe de ese cobro
    And no dicen que su licencia vence ni le piden que se suscriba

  Scenario: Sin avisos previos con la suscripción al día (D10)
    Given el consultorio A tiene una suscripción activa y al día
    When faltan 72, 48 y 24 horas para el próximo cobro
    Then la titular no recibe ningún aviso previo

  Scenario: Vence sin suscripción
    Given el cobro de suscripciones está habilitado
    And los consultorios A y B están en prueba
    When se cumplen los 30 días de A sin una suscripción autorizada
    Then A pasa a solo lectura sin intervención manual, con las reglas de la HU-030
    And la titular de A puede entrar al panel, ver sus datos y abrir la pantalla Suscripción
    And también puede quitar accesos del equipo, desconectar WhatsApp, Google y Mercado Pago, y pausar el bot
    And no se borra ningún dato de A
    And B sigue operando igual

  Scenario: Justo en el límite
    Given la prueba de A termina el 21 de enero a las 15:40
    Then a las 15:39 A opera completo
    And a las 15:40 A está en solo lectura

  Scenario: Vence con el cobro global apagado (D3)
    Given el cobro de suscripciones está apagado
    When se cumplen los 30 días de A
    Then A sigue operando, porque todavía no tiene cómo pagar
    And no recibe avisos de vencimiento ni de suspensión
    When Arzium habilita el cobro el 1 de marzo a las 10:00
    Then la fecha límite de A es el 4 de marzo a las 10:00
    And la franja, la pantalla Suscripción y los avisos muestran esa fecha límite
    And A opera completo hasta esa hora y, si no se suscribió, pasa a solo lectura

  Scenario: Con el cobro apagado no se corta a nadie (D3)
    Given un consultorio B que pagó, canceló y ya terminó su período pagado, haya tenido la prueba de Numa o no
    When el cobro de suscripciones está apagado
    Then B sigue operando y no recibe avisos de vencimiento ni de suspensión
    When Arzium habilita el cobro
    Then B tiene 72 horas para suscribirse antes de pasar a solo lectura

  Scenario: Quedan 5 horas al habilitar el cobro (D3)
    Given a la prueba de A le quedan 5 horas y no tiene suscripción
    When Arzium habilita el cobro
    Then la fecha límite de A es 72 horas después de la habilitación, no 5
    And el fin de los 30 días no cambia

  Scenario Outline: Límite de las 72 horas al habilitar el cobro (D3)
    Given a la prueba de A le quedan <restante> y no tiene suscripción
    When Arzium habilita el cobro
    Then A opera completo hasta <fecha_limite>

    Examples:
      | restante            | fecha_limite                     |
      | 71 horas 59 minutos | 72 horas desde la habilitación   |
      | 72 horas            | el fin de los 30 días (coincide) |
      | 72 horas 1 minuto   | el fin de los 30 días            |

  Scenario: Suscribirse entre la habilitación y el día 30 (D3 y D4)
    Given a la prueba de A le quedaban 5 horas cuando se habilitó el cobro
    When la titular autoriza la suscripción 2 horas después
    Then el primer cobro no es anterior al fin de los 30 días
    And la pantalla muestra la fecha de ese cobro, no la fecha límite

  Scenario: Suscribirse en las horas extra, después del día 30 (D3)
    Given los 30 días de A ya terminaron y todavía no llegó su fecha límite
    When la titular autoriza la suscripción
    Then el primer cobro se hace al autorizar, como se le informó antes
    And A sigue operando hasta la fecha límite mientras se verifica el cobro

  Scenario: Cancelación o rechazo dentro de las 72 horas (D3 y D5)
    Given todavía no llegó la fecha límite de A
    When la titular cancela o se rechaza el primer cobro
    Then A conserva el acceso hasta la fecha límite
    And si había autorizado durante la prueba, hasta 48 horas después del rechazo si es más tarde

Feature: Suscribirse durante la prueba

  Scenario: Autoriza la tarjeta antes del día 30
    Given al consultorio A le quedan 12 días de prueba
    When la titular autoriza la suscripción en Mercado Pago
    Then no se le cobra nada antes del fin de los 30 días
    And ve la fecha y el importe del primer cobro antes y después de autorizar
    And conserva los días que le quedaban, sin sumar otros más que lo que falte para completar un día
    And el primer mes pago empieza en la fecha del primer cobro o, si tarda más de 24 horas en confirmarse, cuando se confirma

  Scenario Outline: El primer cobro se redondea a días enteros (D4)
    Given al consultorio A le quedan <restante> de prueba
    When la titular abre el checkout y autoriza la suscripción
    Then se le piden a Mercado Pago <dias> días gratis
    And el primer cobro nunca es anterior al fin de los 30 días ni se corre más de un día

    Examples:
      | restante  | dias |
      | 12 días   | 12   |
      | 12,5 días | 13   |
      | 2 horas   | 1    |

  Scenario: Abrir el checkout y no terminarlo
    Given el consultorio A está en prueba
    When la titular abre el checkout de Mercado Pago y lo abandona
    Then A sigue en prueba hasta la misma fecha
    And no pasa a solo lectura antes de tiempo

  Scenario: Retomar un checkout viejo
    Given la titular abrió un checkout cuando le quedaban 12 días
    When lo retoma cuando le quedan 5
    Then la fecha del primer cobro sigue siendo la que vio al abrirlo
    And no es anterior al fin original de la prueba ni se corre más de un día

  Scenario: Cancelar antes del primer cobro
    Given la titular de A autorizó la suscripción durante la prueba
    When la cancela antes del fin de los 30 días
    Then no se le cobra nada
    And A sigue operando hasta el fin original de la prueba

  Scenario: Volver a suscribirse dentro de la misma prueba
    Given la titular canceló y a la prueba le quedan 5 días
    When vuelve a autorizar la suscripción
    Then el primer cobro es al fin original de la prueba, con el redondeo de D4, y no 30 días después

  Scenario: Se suscribe en las últimas horas (D4)
    Given a la prueba de A le quedan 2 horas
    When la titular autoriza la suscripción
    Then el primer cobro nunca es anterior al fin de los 30 días
    And el primer cobro es 24 horas después de abrir el checkout, porque Mercado Pago cuenta días enteros
    And A opera completo hasta la fecha de ese primer cobro

  Scenario: El primer cobro tarda en confirmarse (D5)
    Given la titular autorizó la suscripción durante la prueba
    When llega la fecha del primer cobro y Mercado Pago todavía no informó el resultado
    Then A sigue operando hasta 24 horas mientras se verifica
    And la titular no recibe el aviso de licencia suspendida

  Scenario: El primer cobro es rechazado (D5)
    Given la titular autorizó la suscripción durante la prueba y la prueba terminó
    When se verifica por primera vez que el primer cobro fue rechazado
    Then A sigue operando 48 horas desde esa verificación, igual que en una renovación
    And la titular recibe el aviso de rechazo por email y en el panel, con la fecha y hora en que pierde el acceso
    And los reintentos de Mercado Pago no reinician las 48 horas
    When pasan las 48 horas sin un cobro verificado
    Then A pasa a solo lectura
    And la titular recibe el aviso de suspensión y puede regularizar

  Scenario: Regulariza dentro de las 48 horas (D5)
    Given se rechazó el primer cobro de A y todavía no pasaron las 48 horas
    When se verifica un cobro aprobado
    Then A sigue operando sin interrupciones y el aviso de rechazo desaparece del panel

  Scenario: Cancela dentro de las 48 horas (D5)
    Given se rechazó el primer cobro de A y todavía no pasaron las 48 horas
    When la titular cancela la suscripción
    Then la pantalla le avisa, antes de confirmar, que el consultorio queda en solo lectura
    And A pasa a solo lectura, salvo que siga vigente la fecha límite de D3

Feature: Suscribirse con la prueba vencida

  Scenario: Regularizar
    Given la prueba de A venció y A está en solo lectura
    When la titular elige un plan
    Then la pantalla le informa que el primer cobro se hace al autorizar
    And no se le ofrecen días gratis
    When autoriza la tarjeta pero el cobro todavía no está verificado
    Then A sigue en solo lectura
    When se verifica el cobro
    Then A vuelve a operar completo sin intervención manual

Feature: Volver a suscribirse con días pagos

  Scenario: Canceló, se arrepiente y todavía tiene días pagos (D11)
    Given la titular de A canceló y tiene pagado hasta el 20 de marzo a las 10:00
    When vuelve a suscribirse el 8 de marzo a las 10:00
    Then antes de autorizar ve que el primer cobro es el 20 de marzo, y de cuánto es
    And no se le cobra nada antes de esa fecha
    And opera sin cortes y el mes nuevo empieza con ese cobro

  Scenario Outline: Se usa lo que termine más tarde (D11)
    Given a A le quedan <prueba> de prueba y <pagado> pagos, en cualquiera de sus suscripciones
    When su titular se suscribe
    Then el primer cobro es cuando terminan <fin>, con el redondeo de D4

    Examples:
      | prueba | pagado  | fin                |
      | 5 días | 0 días  | los días de prueba |
      | 0 días | 12 días | los días pagos     |
      | 5 días | 12 días | los días pagos     |

  Scenario: Cancelar y volver muchas veces no da días gratis (D11)
    Given A tiene pagado hasta el 20 de marzo a las 10:00
    When su titular se suscribe y cancela varias veces antes de esa fecha
    Then el primer cobro nunca queda a más de un día de esa fecha
    And cada vez que cancela conserva el acceso hasta esa fecha
    And no cuenta como prueba usada ni gasta una promoción de Arzium

  Scenario: Se ve como una suscripción activa, no como una prueba (D11)
    Given la titular volvió a suscribirse con días pagos
    When usa el panel antes del primer cobro
    Then la pantalla Suscripción dice que está activa y cuándo es el próximo cobro
    And no ve textos de la prueba ni recibe los avisos de 72, 48 y 24 horas

  Scenario: Un pago devuelto no da días (D11)
    Given el pago que cubría los días de A se devolvió por completo
    When su titular se suscribe
    Then el primer cobro se hace al autorizar, como se le informa antes
    And un checkout que había abierto antes de la devolución ya no sirve

  Scenario Outline: Casos límite, como en la prueba (D4 y D11)
    Given la titular de A canceló con días pagos
    When <caso>
    Then <resultado>

    Examples:
      | caso                                                        | resultado                                                |
      | se suscribe cuando le quedan 2 horas pagas                  | el primer cobro es 24 horas después de abrir el checkout |
      | retoma con 5 días pagos un checkout que abrió con 12        | la fecha del primer cobro no cambia                      |
      | autoriza un checkout viejo con los días pagos ya terminados | el acceso vuelve con el cobro verificado                 |

  Scenario: Se rechaza el primer cobro después de los días pagos (D5 y D11)
    Given la titular volvió a suscribirse con días pagos y esos días terminaron
    When se verifica por primera vez que el primer cobro fue rechazado
    Then A sigue operando 48 horas, con el aviso de rechazo, igual que en una renovación

Feature: Suspensión sin avisos falsos y con salida

  Scenario: Se suscribe con la prueba vencida y ya avisada (a)
    Given la prueba de A venció y su titular ya recibió ese aviso
    When autoriza la suscripción y el primer cobro todavía no está verificado
    Then no recibe otro aviso de suspensión, tampoco si cancela y vuelve a suscribirse
    And el panel le dice que sigue en solo lectura y que se espera el primer cobro

  Scenario: Se suscribe justo antes del límite y paga (a)
    Given a A le queda 1 hora para su fecha límite y su titular autoriza la suscripción
    When el primer cobro se verifica 2 horas después
    Then nunca recibió un aviso de suspensión

  Scenario: El primer cobro no se verifica nunca (a)
    Given la titular de A autorizó la suscripción antes de que le avisaran una suspensión
    When A ya está en solo lectura y pasaron 24 horas sin que se verifique el cobro
    Then recibe el aviso de suspensión, una sola vez

  Scenario: Se suscribe ya suspendida y se rechaza el primer cobro (a)
    Given A está en solo lectura y su titular autorizó la suscripción
    When se verifica por primera vez que el primer cobro fue rechazado
    Then recibe un solo aviso, por email y en el panel, que dice que sigue en solo lectura, por qué y cómo resolverlo
    And ni los reintentos de Mercado Pago mandan otro ni se repite el aviso de suspensión
    And si cancela, vuelve a suscribirse y se rechaza de nuevo, recibe otro, porque es otro cobro

  Scenario: Un reintento no quita las 48 horas (b)
    Given el rechazo del cobro de A se verificó 30 horas después del vencimiento y le dio 48 horas
    When Mercado Pago lo reintenta y cambia la fecha del débito
    Then A conserva las mismas 48 horas

  Scenario: Devolución total con la suscripción activa (c)
    Given se devolvió por completo el pago que cubría a A y la suscripción sigue activa en Mercado Pago
    When su titular abre la pantalla Suscripción
    Then ve que el consultorio está suspendido, por qué y cómo volver a operar
    And no dice que la suscripción está activa

  Scenario Outline: Dice hasta cuándo puede operar (d)
    Given la titular de A <situacion>
    When mira <donde>
    Then ve <fecha>

    Examples:
      | situacion                         | donde                               | fecha                                      |
      | tiene un cobro rechazado          | el aviso del panel y el del email   | la fecha y la hora en que pierde el acceso |
      | canceló y sigue en prueba         | la pantalla Suscripción             | la fecha en que termina la prueba          |

  Scenario Outline: STAFF se entera de cualquier suspensión (D8, e)
    Given una integrante STAFF de un consultorio en solo lectura por <motivo>
    When usa el panel
    Then ve el aviso de solo lectura, sin importes ni motivo

    Examples:
      | motivo                    |
      | la prueba vencida         |
      | un cobro rechazado        |
      | el período pagado vencido |
      | una devolución total      |

Feature: Consultorios existentes y promociones

  Scenario: Un consultorio existente sigue exento
    Given un consultorio con el registro completo antes de publicar esta HU y sin suscripción
    When se publica esta HU, con el cobro global prendido o apagado
    Then opera completo, sin contador ni avisos de vencimiento

  Scenario: Un exento mira la suscripción
    Given un consultorio exento
    When su titular abre el checkout y lo abandona
    Then sigue exento

  Scenario: No se acumulan pruebas (D6)
    Given el consultorio A tuvo la prueba de 30 días de Numa
    When su titular elige el plan mensual público
    Then no recibe además los 7 días de Mercado Pago

  Scenario: Un exento se suscribe (D6)
    Given un consultorio exento sin una promoción de Arzium
    When su titular elige el plan mensual público
    Then no se le ofrecen días gratis y el primer cobro se hace al autorizar

  Scenario: Un exento deja de serlo con su primer pago
    Given un consultorio exento al que ya se le verificó un cobro
    When ese pago se devuelve por completo
    Then queda en solo lectura, como cualquier consultorio sin un pago vigente
    And no vuelve a ser exento, tampoco si cancela

  Scenario: No se extiende con la suscripción autorizada (D7)
    Given la titular de A ya autorizó la suscripción durante la prueba
    When Arzium intenta extender la prueba de A
    Then la extensión se rechaza y las fechas no cambian

  Scenario: Arzium extiende una prueba (D7)
    Given la prueba de A termina en 2 días y A no tiene suscripción
    When Arzium la extiende 15 días
    Then A opera hasta la nueva fecha y los avisos se recalculan
    And queda registrado quién la extendió, cuándo y por qué
    And las pruebas de los demás consultorios no cambian

Feature: Quién ve y quién gestiona

  Scenario: Integrante que no es titular (D8)
    Given una integrante STAFF de un consultorio en prueba
    When usa el panel
    Then opera normalmente, no ve el contador y no puede suscribir ni cancelar
    When la prueba vence y el consultorio queda en solo lectura
    Then ve un aviso de solo lectura, sin importes

  Scenario: El navegador no decide
    When alguien altera en el navegador la fecha o los días de la prueba
    Then el servidor usa solo las fechas guardadas en la base
```

---

## 3. Datos que se registran

Nombres orientativos; el modelo exacto lo define el architect.

| Dato | Obligatorio | Uso |
|---|---|---|
| Consultorio | sí | Una prueba por consultorio. |
| Titular que la usó | sí | Una prueba por titular. |
| Inicio de la prueba | sí | Momento en que se completó el registro. |
| Fin de la prueba | sí | Los 30 días: corte, avisos, contador y base de la fecha del primer cobro (D4). No cambia al suscribirse, cancelar, reintentar ni habilitar el cobro. |
| Fecha límite (se calcula, no hace falta guardarla) | sí (D3) | La más tardía entre el fin de la prueba y la última habilitación del cobro + 72 horas. Si es posterior al fin de la prueba, la reemplaza en el corte, la franja y los avisos, **no** en la fecha del primer cobro. |
| Desde cuándo se puede cobrar | si se suscribe con prueba o días pagos | Fin de lo que ya tenía al abrir el checkout (D4 y D11). El primer cobro no puede ser anterior. |
| Condición de exento | sí para los existentes | Los distingue de un consultorio nuevo sin prueba. No se deduce de "no tiene suscripción". Termina para siempre con el primer cobro verificado o la primera promoción. |
| Extensión: fecha anterior, nueva, quién, cuándo y motivo | si se extiende (D7) | Auditoría. |
| Momento de la última habilitación del cobro global | sí (D3) | Calcular la fecha límite. |
| Avisos enviados | sí | Los de la HU-030, también para consultorios que todavía no tienen suscripción. |

No se guarda ningún dato de tarjeta. La prueba no crea una suscripción ni nada en Mercado Pago.

---

## 4. Diseño UX

La marca de estos textos es **Numa**, como en la pantalla actual. `{precio}` y las fechas salen del
servidor, en la zona horaria del consultorio.

### 4.1 Registro (`/inicio`)

Hoy no menciona días gratis. Se agrega debajo del título del formulario:

> Tenés 30 días gratis para probar Numa. No te pedimos tarjeta. La prueba empieza cuando completás el
> registro.

Si la titular ya usó su prueba, ese texto no aparece y, al terminar, ve la pantalla Suscripción con el
texto de "prueba ya usada" (4.3).

### 4.2 Franja del panel

Visible en todo el panel para la titular, con el enlace **Ver suscripción**. Nunca tapa contenido.

`{fecha}` es el fin de los 30 días. `{fecha_cobro}` es la fecha del primer cobro con el redondeo de D4: la
misma o hasta un día después. `{fecha_gracia}` y `{hora_gracia}` son 48 horas después del primer rechazo
verificado (D5) o la fecha límite de D3, si es posterior. `{fecha_límite}` y `{hora_límite}` se usan solo
cuando D3 da más tiempo que la prueba. En ese caso, las filas "con las 72 horas de D3" reemplazan a las
comunes en la franja, la pantalla y los emails, salvo que ya haya cargado la tarjeta.

| Situación | Texto |
|---|---|
| Más de 3 días | "Prueba gratis: te quedan {n} días. Termina el {fecha}." |
| Último tramo (72 h o menos) | "**Tu prueba gratis termina el {fecha} a las {hora}.** Cargá tu tarjeta para seguir usando Numa. No se te cobra antes de esa fecha." |
| En prueba y con tarjeta cargada | "Prueba gratis hasta el {fecha}. Tu suscripción ya está lista: el primer cobro de {precio} es el {fecha_cobro}." |
| Volvió a suscribirse con días pagos (D11) | Sin franja: es una suscripción activa y al día. |
| Primer cobro rechazado (D5), dentro de las 48 horas | "**No pudimos cobrar tu suscripción.** Revisá tu medio de pago en Mercado Pago. Podés seguir usando Numa hasta el {fecha_gracia} a las {hora_gracia}." |
| Primer cobro rechazado, pasadas las 48 horas | La franja de suspensión de la HU-030. |
| Cobro rechazado de una renovación, dentro de las 48 horas (d) | El texto de la HU-030 y "Podés seguir usando Numa hasta el {fecha_gracia} a las {hora_gracia}." |
| En solo lectura, esperando el primer cobro (a) | "**El consultorio está en solo lectura.** Mercado Pago autorizó la suscripción. Estamos esperando la confirmación del primer cobro." |
| Primer cobro rechazado con el consultorio ya en solo lectura (a) | El asunto y el texto de ese email (4.4), en lugar de la franja de suspensión. |
| Vencida | "**Tu prueba gratis terminó.** Podés ver tus datos, pero no editarlos ni dar turnos, y tus pacientes no reciben recordatorios. Suscribite para volver a usar Numa." |
| En solo lectura por cualquier motivo, `STAFF` (D8, e) | "El consultorio está en solo lectura. La titular puede reactivarlo desde Suscripción." |
| Cobro global apagado (D3), prueba vigente | "Prueba gratis: te quedan {n} días. Termina el {fecha}.", también en el último tramo: no se pide la tarjeta. |
| Cobro global apagado (D3), prueba vencida | Sin franja. |
| Con las 72 horas de D3, antes del día 30 | "**Tenés hasta el {fecha_límite} a las {hora_límite} para suscribirte.** Tu prueba gratis termina el {fecha} a las {hora}; no se te cobra antes." |
| Con las 72 horas de D3, después del día 30 | "**Tu prueba gratis terminó.** Tenés hasta el {fecha_límite} a las {hora_límite} para suscribirte y seguir usando Numa sin interrupciones." |

Los días se redondean para arriba ("te quedan 30 días" recién registrada). La franja usa texto e ícono,
no solo color. En los últimos 3 días y ante un rechazo tiene el tono de aviso de la HU-030 y **la
reemplaza**: no se muestran dos franjas por lo mismo.

Quien canceló y tiene acceso por delante ve los avisos de 72, 48 y 24 horas de la HU-030 con "Termina el {fecha} a las
{hora}." (d).

En solo lectura, la titular todavía puede quitar accesos del equipo, desconectar WhatsApp, Google y Mercado
Pago, y pausar el bot (HU-030). Agregar, conectar y editar quedan bloqueados.

### 4.3 Ajustes → Suscripción

| Estado | Texto | Acción |
|---|---|---|
| En prueba, sin tarjeta | "Estás en tu prueba gratis hasta el {fecha}. Si cargás la tarjeta ahora, el primer cobro de {precio} es el {fecha_cobro}. Si cancelás antes, no se te cobra nada." | **Cargar tarjeta** |
| En prueba, checkout a medias | "Empezaste la suscripción pero no terminaste de autorizarla en Mercado Pago. Tu prueba sigue hasta el {fecha}." | **Continuar en Mercado Pago** · **Empezar de nuevo** |
| En prueba, con tarjeta | "Tu suscripción está lista. Prueba gratis hasta el {fecha}; el primer cobro de {precio} es el {fecha_cobro}." | **Cancelar suscripción** |
| Confirmando el primer cobro | "Tu prueba terminó y estamos confirmando el primer cobro con Mercado Pago. Podés seguir usando Numa." | — |
| Primer cobro rechazado (D5) | "No pudimos cobrar la suscripción ({motivo}). Mercado Pago lo vuelve a intentar. Revisá tu medio de pago en tu cuenta de Mercado Pago. Podés seguir usando Numa hasta el {fecha_gracia} a las {hora_gracia}." Pasadas las 48 horas, sin la última oración. | **Ir a Mercado Pago** · **Cancelar suscripción** |
| Vencida | "Tu prueba gratis terminó el {fecha}. Suscribite por {precio}. El primer cobro se hace al autorizar y el acceso vuelve cuando Mercado Pago lo confirma." | **Suscribirme** |
| Prueba ya usada (otro consultorio) | "Ya usaste tu prueba gratis de Numa. Suscribite por {precio} para empezar. El primer cobro se hace al autorizar." | **Suscribirme** |
| Con las 72 horas de D3, antes del día 30 | "Tenés hasta el {fecha_límite} a las {hora_límite} para suscribirte sin perder el acceso. Si cargás la tarjeta antes del {fecha} a las {hora}, el primer cobro de {precio} es el {fecha_cobro}. Después, se hace al autorizar." | **Cargar tarjeta** |
| Con las 72 horas de D3, después del día 30 | "Tu prueba gratis terminó. Tenés hasta el {fecha_límite} a las {hora_límite} para suscribirte por {precio} sin perder el acceso. El primer cobro se hace al autorizar." | **Suscribirme** |
| Canceló y le queda prueba, de Numa o de Mercado Pago (d) | "Cancelaste la suscripción el {fecha_baja}." y el texto de "En prueba, sin tarjeta", que dice cuándo termina. | **Cargar tarjeta** |
| En solo lectura, esperando el primer cobro (a) | El texto actual: "Mercado Pago autorizó la suscripción. Estamos esperando la confirmación del primer cobro." | **Cancelar suscripción** |
| Devolución total, con la suscripción activa (c) | Título "Suspendida". "Se devolvió tu último pago y tu consultorio quedó en solo lectura. Para volver a usar Numa ahora, cancelá esta suscripción y suscribite de nuevo: el primer cobro se hace al autorizar. Si no, el acceso vuelve con el próximo cobro, el {fecha_cobro}." | **Cancelar suscripción** |
| Renovación sin confirmar después de 24 horas | Título "Suspendida". "No pudimos confirmar tu último cobro con Mercado Pago y tu consultorio está en solo lectura. El acceso vuelve cuando se confirme." | **Cancelar suscripción** |
| Exento | Sin contador ni días gratis; el texto actual sin prueba. | **Suscribirme** |
| Canceló y le quedan días pagos (D11) | "Cancelaste la suscripción el {fecha_baja}. Pagado hasta el {fecha_pago}. Si volvés a suscribirte ahora, el primer cobro de {precio} es el {fecha_cobro}: los días que ya pagaste no se cobran de nuevo. Si cancelás antes de esa fecha, no se te cobra nada." | **Volver a suscribirme** |
| Con días pagos, checkout a medias (D11) | "Empezaste la suscripción pero no terminaste de autorizarla en Mercado Pago. Tenés pagado hasta el {fecha_pago}; el primer cobro de {precio} es el {fecha_cobro}." | **Continuar en Mercado Pago** · **Empezar de nuevo** |
| Volvió a suscribirse con días pagos (D11) | El texto actual de una suscripción activa: "Suscripción activa. Próximo cobro: {precio} el {fecha_cobro}." | **Cancelar suscripción** |

`{motivo}` es el texto que ya se muestra ante un cobro rechazado (HU-029c). `{fecha_pago}` es el fin de lo que el
consultorio ya pagó, en cualquiera de sus suscripciones, y `{fecha_baja}`, el día en que canceló. Al cancelar con
días pagos se usa el texto actual: "No se te va a cobrar más. Tenés acceso pago hasta el {fecha_pago}."

Confirmación al cancelar durante la prueba: "No se te va a cobrar. Podés seguir usando Numa hasta el
{fecha}." (Con las 72 horas de D3, `{fecha_límite}`.) Si la prueba y esas 72 horas ya terminaron, también con el
primer cobro rechazado: "Si cancelás ahora, tu consultorio queda en solo lectura hasta que te suscribas de
nuevo y se confirme el pago."

Debajo del botón, durante la prueba o con días pagos: "Mercado Pago puede mostrar una validación de $ 0. No es un
cobro." (Se observó en sandbox, S9.)

### 4.4 Emails al titular (canal y horarios de la HU-030)

| Aviso | Asunto | Texto |
|---|---|---|
| 72, 48 y 24 h, sin tarjeta | "Tu prueba gratis de Numa termina en {72/48/24} horas" | "Termina el {fecha} a las {hora}. Cargá tu tarjeta para seguir sin interrupciones: el primer cobro de {precio} no es antes de esa fecha." |
| 72, 48 y 24 h, con tarjeta | "Tu suscripción a Numa empieza en {72/48/24} horas" | "El primer cobro de {precio} es el {fecha_cobro}. Si no querés seguir, podés cancelar antes desde el panel." |
| Con las 72 horas de D3, sin tarjeta: 72, 48 y 24 h antes de la fecha límite | "Tenés {72/48/24} horas para suscribirte a Numa" | "Suscribite antes del {fecha_límite} a las {hora_límite} para seguir sin interrupciones. El primer cobro de {precio} no es antes de que termine tu prueba gratis; si ya terminó, es al autorizar." |
| Vencida | "Tu prueba gratis de Numa terminó" | "Tu consultorio quedó en solo lectura. Tus datos siguen guardados. Suscribite desde el panel para volver a usar Numa." |
| Primer cobro rechazado (D5) | "No pudimos cobrar tu suscripción a Numa" | "Mercado Pago rechazó el primer cobro de {precio}. Revisá tu medio de pago en tu cuenta de Mercado Pago. Podés seguir usando Numa hasta el {fecha_gracia} a las {hora_gracia}; después, tu consultorio queda en solo lectura." |
| Primer cobro rechazado, pasadas las 48 horas | El aviso de suspensión de la HU-030. | |
| Primer cobro rechazado con el consultorio ya en solo lectura (a) — **propuesto** | "No pudimos cobrar tu suscripción a Numa" | "Mercado Pago rechazó tu tarjeta en el primer cobro de {precio} y tu consultorio sigue en solo lectura. Revisala en tu cuenta de Mercado Pago, o cancelá la suscripción desde el panel y volvé a suscribirte con otra. Cuando se confirme el pago, volvés a usar Numa." |
| Cobro rechazado de una renovación (d) | El de la HU-030 | El de la HU-030 y "Podés seguir usando Numa hasta el {fecha_gracia} a las {hora_gracia}." |
| 72, 48 y 24 h de quien canceló (d) | El de la HU-030 | El de la HU-030 y "Termina el {fecha} a las {hora}." |

Los de 72, 48 y 24 horas no van a quien tiene la suscripción activa y al día (D10), ni a quien volvió a
suscribirse con días pagos (D11). El de suspensión sale una sola vez por suspensión: no lo repiten autorizar, cancelar,
volver a suscribirse ni la devolución de un mes que ya había terminado. Si se espera el primer cobro, sale recién a las
24 horas de autorizar (a). El de un primer cobro rechazado sale una vez por cobro, sin repetirse en los reintentos ni
salir junto con el de suspensión.

### 4.5 WhatsApp y pacientes

No hay mensajes nuevos. Al vencer rige la HU-030: los pacientes no reciben ningún aviso, el bot solo
responde al pedido del enlace al portal y se frenan los recordatorios y las reservas.

### 4.6 Errores

- Si falla la lectura de la prueba, no se trata al consultorio como exento ni como vencido: se muestra
  el error habitual y se reintenta.
- Si Mercado Pago no responde: "No pudimos conectar con Mercado Pago. Probá de nuevo en unos minutos."
  (texto actual). La prueba no cambia.
- Un cambio rechazado por solo lectura, en las acciones que comparten ese mensaje (P3: siete de Ajustes, registrar un
  pago y marcar una consulta; las demás son de la HU-038): "Tu prueba gratis terminó. Suscribite para volver a hacer
  cambios." Si está en solo lectura por otro motivo (cobro rechazado o período vencido): "Tu consultorio está en solo
  lectura. Regularizá tu suscripción para volver a hacer cambios."
- Si la prueba o los días pagos terminaron con la pantalla abierta, no se manda a Mercado Pago: "Cambió la fecha
  del primer cobro. Revisala y volvé a tocar el botón."

### 4.7 Menciones a los 7 días

Ni el registro, ni `/acerca`, ni el login mencionan los 7 días. Solo aparecen en la pantalla
Suscripción, armados con los datos del plan ("Probá Numa gratis 7 días…"). Esos textos se reemplazan
por los de 4.3.

---

## 5. Fuera de alcance

- Las reglas de solo lectura, el margen de 24 horas, la gracia de 48 horas por un cobro rechazado (también
  el primero) y el envío de emails: son de la HU-030; acá se aplican también a la prueba propia.
- Los medios de pago que informa el bot de cada consultorio (HU-037).
- El mensaje de cada acción rechazada por solo lectura, salvo las de 4.6: HU-038
  ([#134](https://github.com/senkuch4n/nutri-bot/issues/134)), después de esta y antes de prender el cobro.
- Habilitar el cobro real y el alta pública en producción (HU-031 y decisión de Arzium).
- Pruebas con funciones o cupos recortados: durante la prueba se usa todo.
- Impedir que una persona use otra cuenta de Google para otra prueba (D9).
- Trasladar datos del consultorio original al nuevo de Daiana (D1).
- Pantalla de Arzium para ver o extender pruebas: se extiende por script (D7).
- Planes nuevos, descuentos y precios.
- Baja definitiva, exportación y borrado de datos.
- Aviso a pacientes sobre la prueba o la suspensión.

---

## 6. Notas de implementación

### 6.1 Qué cambia del código de la HU-030

Leído en `develop`, `1008e68` (2026-12-23). El margen de 24 horas, las 48 de gracia y el criterio de los avisos
previos ya están y se reutilizan. El detalle está en la SDD, §0.

| Dónde | Qué pasa hoy | Qué necesita esta HU |
|---|---|---|
| `packages/core/src/tenant-license.ts:57` | Sin una suscripción autorizada, acceso completo para siempre. | El corte a los 30 días. |
| `packages/core/src/tenant-license.ts:72-77` | La fecha de la suspensión cae a la de la autorización si nunca hubo cobertura. | (a) |
| `packages/db/domain/subscriptions.ts:1402` | La gracia se vuelve a juzgar en cada sincronización, con la fecha de débito del último reintento. | (b). Requiere migración. |
| `packages/db/domain/tenant-license-notices.ts:56` y `TenantLicenseNoticeDelivery.subscriptionId` obligatorio | Solo se avisa a consultorios con suscripción. | Los avisos de la prueba sin tarjeta. Requiere migración. |
| `apps/web/src/lib/onboarding-subscription-gate.ts:14-17` | Con el cobro prendido, sin autorización previa no se abre el panel. | Operar durante la prueba, ver los datos al vencer y la exención de los que no son `legacy-tenant`. |
| `apps/web/src/app/(suscripcion)/ajustes/suscripcion/subscription-model.ts:109-132` | La pantalla no mira la licencia: tras una devolución dice "Activa", y de una prueba cancelada no dice cuándo termina. | (c) y (d) |
| `packages/core/src/tenant-license-notices.ts:37-55` | Los textos no llevan fechas. | (d) |
| `apps/web/src/components/shell/license-notice-banner.tsx:9` | La franja es solo para la titular. | (e) |

### 6.2 Mercado Pago

- **Resuelto (2026-12-22): se usa `free_trial` en días enteros, redondeado para arriba** (12,5 días → 13).
  No se usa `auto_recurring.start_date` y no se hacen más pruebas en sandbox.
- Qué se verificó (`docs/mp-suscripciones-sandbox.md`): `7 days`, creado, leído y autorizado, con
  `next_payment_date` = creación + 7 días (S1, S9, S15); y `1 months`, solo creado y leído, contado como 30
  días (S1, S16). Mercado Pago cuenta desde que se **crea** el checkout, no desde que se autoriza.
- Qué no se vio: otros valores en días (1, 13, 30…) ni el primer cobro después de una prueba. Se acepta porque
  la forma del pedido es la misma; la SDD agrega controles para no cobrar antes y revisar el primer caso real.
- La validación actual exige que la prueba informada por MP coincida con la del plan
  (`trial_mismatch`), y un checkout "viejo" se detecta comparando con la duración completa. Las dos
  reglas tienen que tener en cuenta los días redondeados y la fecha fija de fin.

### 6.3 Otras

- Inicio de la prueba: en la misma transacción que completa el registro (`provisionOnboardedClinic`),
  que ya es idempotente.
- La prueba usada tiene que contar junto con las de MP (`trialGranted`) al decidir si corresponde otra. No cuentan
  las suscripciones en las que solo se corrió el primer cobro (D4 y D11).
- La migración marca como exentos a los consultorios con el registro completo. Los que lo dejaron a
  medias cuentan como nuevos cuando lo terminen.
- Los planes son inmutables en lo económico: sacar los 7 días implica crear un plan sin prueba y
  retirar el actual, sin tocar suscripciones existentes.
- Impacta web y bot. Tests con reloj simulado; sin mensajes ni cobros reales.

---

## 7. Orden de publicación

1. Publicar esta HU, en cinco PR (SDD, §7), con el alta y el cobro apagados.
2. Publicar la HU-037 (medios de pago por consultorio,
   [#128](https://github.com/senkuch4n/nutri-bot/issues/128)), que lleva su propia migración.
3. Recién entonces, registrar a Daiana (D1). Requiere habilitar el alta de consultorios.
4. Publicar la HU-038 (mensajes de solo lectura,
   [#134](https://github.com/senkuch4n/nutri-bot/issues/134)), antes de prender el cobro.
5. Configurar los emails de la HU-030 y prender el cobro real (HU-031) al menos 72 horas antes
   de que venza la primera prueba. Si no, rige D3.

Al habilitar el alta, cualquier persona con una cuenta de Google puede usar 30 días sin tarjeta,
incluida la IA, dentro de los topes por consultorio que ya existen.

---

## 8. Decisiones validadas por el usuario

Validadas por `senkuch4n` el 2026-12-22: se aceptaron todas las recomendaciones. El 2026-12-23 cambió D1, D3 y
D5, agregó D10 y D11, y aprobó los textos nuevos de la sección 4: primer cobro rechazado, cancelar cuando ya no queda
prueba, cambio rechazado por solo lectura y los de D11.

**D1. Alta de Daiana.** Se registra **después** de publicar esta HU y la HU-037 (medios de pago por
consultorio, #128), en ese orden, en un consultorio nuevo y vacío, como cualquier clienta. (Orden cambiado el
2026-12-23.) No recibe acceso al original (`legacy-tenant`, hoy con Joel como titular), que queda como
demostración, sin su WhatsApp. **Consecuencia:** carga de nuevo perfil, matrícula, servicios, horarios y
medios de pago, y conecta su WhatsApp, Mercado Pago y Calendar. El alta de consultorios sigue apagada hasta
que estén publicadas las dos: antes de esta HU quedaría exenta y sin contador, y antes de la HU-037 el bot
informa los medios de pago fijos en el código.

**D2. Inicio y fin.** 30 × 24 horas exactas desde que se completa el registro. **Consecuencia:** termina
a la misma hora en que empezó, y por eso los avisos muestran la hora.

**D3. Vencimiento con el cobro global apagado.** No se corta a nadie, sin excepciones: tampoco a quien ya pagó
y se quedó sin cobertura. (Confirmado el 2026-12-23.) La prueba arranca igual y los días corren.
Cuando se prende el cobro, todo consultorio con la prueba vencida **o que termina dentro de las 72 horas
siguientes** tiene 72 horas desde ese momento para suscribirse, con avisos, antes de pasar a solo
lectura. Si le quedan más de 72 horas, conserva su propia fecha. (Ampliada y validada por el usuario:
"dale".) Las 72 horas extienden el acceso, no los 30 días gratis: quien se suscribe antes del día 30
paga al terminar la prueba (D4); quien lo hace después, al autorizar. **Consecuencia:** si el cobro se
apaga por una emergencia, todos los que estaban en solo lectura vuelven a operar, y al prenderlo de nuevo las 72
horas se cuentan otra vez, para todos. Para cobrarle a Daiana al día 30, tiene que estar prendido al menos 72 horas antes.

**D4. Días que no son enteros para Mercado Pago.** Los días que quedan se redondean para arriba al próximo
día entero (12,5 días → 13), con el `free_trial` que ya se usaba. No se usa `start_date`. (Resuelta por el
usuario el 2026-12-22: "dale".) **Consecuencia:** nunca se cobra antes del fin de los 30 días; en el peor
caso hay hasta un día más gratis, con acceso.

**D5. Primer cobro sin confirmar o rechazado.** Quien autorizó antes del vencimiento sigue operando hasta
24 horas mientras se verifica el cobro, sin aviso de suspensión. Si el cobro se rechaza, tiene 48 horas desde
el primer rechazo verificado, con el aviso de rechazo, y recién después pasa a solo lectura. Los reintentos no
reinician ese plazo y, si la fecha límite de D3 es posterior, vale esa. Las 48 horas valen solo si el cobro
rechazado seguía a una prueba o a un período pagado: quien se suscribe ya suspendido recupera el acceso solo con
el cobro verificado. (Ampliada por el usuario el 2026-12-23: "Sí, igual que en una renovación (recomendado)".)
**Consecuencia:** el margen y las 48 horas son los de la HU-030, también para las renovaciones; esta HU los
reutiliza y corrige (b). Cancelar durante las 48 horas las termina, como en una renovación.
A quien se suscribe ya suspendido y le rechazan el primer cobro se le avisa por email, aunque no tenga las 48 horas
(2026-12-23: "Sí, mandarle un mail. Por si cerró la página antes de enterarse.").

**D6. Los 7 días y las promociones.** El plan público queda sin días gratis para todos, incluidos los
exentos que decidan suscribirse. `allowTrial` se conserva como excepción que Arzium asigna a mano, con
tarjeta y siempre después de la prueba de Numa. **Consecuencia:** un exento que se suscribe paga al
autorizar, salvo promoción, y con ese primer cobro deja de ser exento para siempre, aunque después se le devuelva. Las
suscripciones ya autorizadas con 7 días no cambian.

**D7. Extender una prueba.** Arzium puede hacerlo por script, con motivo y registro, también si ya
venció, y solo si no hay una suscripción autorizada. **Consecuencia:** lo hace alguien con acceso al
servidor.

**D8. Quién ve el contador.** Solo la titular, desde el primer día. `STAFF` ve un aviso recién cuando el
consultorio queda en solo lectura, por cualquier motivo (e), sin importes.

**D9. Límite de una prueba.** Alcanza con limitar por consultorio y por cuenta de Google de la titular.
**Consecuencia aceptada:** alguien puede repetir la prueba con otra cuenta de Google.

**D10. Avisos de 72, 48 y 24 horas** (2026-12-23). Solo para quien está en prueba o canceló; nunca para una
suscripción activa y al día. Las 72 horas de D3 cuentan como prueba. Si la titular ya cargó la tarjeta, también
con una promoción, el aviso dice cuándo y cuánto se le cobra, no que su licencia vence. **Consecuencia:** el
criterio ya está en la HU-030; esta HU suma la prueba propia y los textos.

**D11. Volver a suscribirse con días pagos** (2026-12-23). "Cuando terminan los días que ya pagó. No paga dos veces
los mismos días." Quien canceló, todavía tiene días pagos y vuelve a suscribirse paga recién cuando terminan, con
el redondeo de D4. Se usa lo que termine más tarde: la prueba que le quede o lo pagado en cualquiera de sus
suscripciones. Vale también para quien nunca tuvo la prueba de Numa. **Consecuencia:** no es otra prueba. No cuenta
para D9, no gasta una promoción, no suma días por cancelar y volver muchas veces, y se ve como una suscripción
activa. Un pago devuelto no da días. Si se rechaza el primer cobro, rigen las 48 horas de D5.
