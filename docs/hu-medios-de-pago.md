# HU-037 · Medios de pago configurables por consultorio

**Como** nutricionista,
**quiero** cargar qué medios de pago acepto, con sus cuotas y recargos,
**para que** el bot les informe a mis pacientes mis condiciones y no las de otro consultorio.

Origen: [issue #128](https://github.com/senkuch4n/nutri-bot/issues/128). Pedido de la nutricionista
(Daiana), textual: "Como paciente necesito saber los metodos de pago, intereses, cuotas que acepta la
nutricionista para poder abonarle. Ella uso credito/debito. solo acepta 1 cuota con 10% de interes".
Responsable: `senkuch4n`. **Lleva migración.**

Estado: **validada por el usuario (`senkuch4n`) el 2026-12-23.** Las decisiones D1 a D6 están al final.

---

## Contexto

### Qué existe hoy

- **Los medios de pago están fijos en el código** (`packages/core/src/payment-methods.ts`, commit
  `edb3493`, PR #11): débito, crédito y "únicamente en 1 cuota con 10% de interés". Son las condiciones
  de Daiana, pero las informa el bot de cualquier consultorio.
- **Dónde aparecen:** en la lista de precios del bot (opción 3) y en las respuestas de la IA (opción 5),
  que los recibe con la herramienta `datos_consultorio`. El portal y los PDF no los muestran.
- **Las obras sociales ya funcionan como se necesita acá:** cada consultorio las carga en Ajustes →
  General, salen en la lista de precios y las recibe la IA. Si no hay ninguna, la sección no aparece.
- **"Información para el asistente"** (HU-012) es un texto libre que lee solo la IA. Su ejemplo y su
  ayuda invitan a escribir ahí los medios de pago (`apps/web/src/app/(panel)/ajustes/bot-ai-form.tsx:81`
  y `:87`), así que hoy ya puede contradecir el texto fijo (D6).

### Qué es lo nuevo

Lo que aprobó el usuario sobre qué puede configurar cada nutricionista:

> - qué medios acepta: efectivo, transferencia, débito y crédito;
> - cuántas cuotas y con qué recargo;
> - una nota libre, por ejemplo "10% de descuento en efectivo".
>
> El bot mostraría solo lo que ella cargó, y si no cargó nada, no menciona medios de pago. Daiana
> tendría que cargar los suyos al registrarse.

Al validar sumó un campo propio para el **alias o CBU**, que edita solo la dueña del consultorio (D3).

---

## Criterios de aceptación

Los escenarios marcados con (D…) aplican la decisión de ese número.

```gherkin
Feature: Cargar los medios de pago en Ajustes

  Background:
    Given los consultorios A y B, sin medios de pago cargados

  Scenario: Cargar por primera vez
    When la dueña de A prende débito y crédito, agrega 1 cuota con 10% de recargo y guarda
    Then ve "Guardado" y, al volver a entrar, encuentra lo mismo que cargó
    And el resto de sus Ajustes no cambia
    And B sigue sin medios de pago cargados

  Scenario: Cargar el alias o CBU (D3)
    When la dueña de A prende transferencia
    Then aparece el campo opcional "Alias o CBU"
    When escribe "nutri.ejemplo"
    Then ve, antes de guardar, el renglón que va a mandar el bot: "• Transferencia al alias: nutri.ejemplo"
    And el segundo mensaje, que dice solo "nutri.ejemplo"

  Scenario Outline: Datos inválidos
    When la dueña de A guarda <dato>
    Then ve "<mensaje>"
    And no se guarda nada y lo escrito queda en pantalla

    Examples:
      | dato                                           | mensaje                                                         |
      | una cantidad de cuotas vacía, 0 o 25           | Poné la cantidad de cuotas, de 1 a 24.                          |
      | dos veces 3 cuotas                             | Ya cargaste esa cantidad de cuotas.                             |
      | un recargo vacío, -1 o 101                     | Poné el recargo, de 0 a 100.                                    |
      | un CBU de 20 números                           | El CBU tiene 22 números y cargaste 20.                          |
      | un CBU con un número cambiado                  | Ese CBU no es válido: hay un número mal. Copialo otra vez.      |
      | el alias "nutri"                               | El alias tiene entre 6 y 20 caracteres.                         |
      | el alias "nutri ejemplo"                       | El alias lleva solo letras, números, punto y guion.             |
      | una nota de 201 letras                         | La nota no puede pasar de 200 letras.                           |
      | la nota "Mi ALIAS es nutri.ejemplo"            | El alias o CBU va en su campo, en Transferencia, no en la nota. |
      | la nota "Transferí al 99900001-12345678901233" | El alias o CBU va en su campo, en Transferencia, no en la nota. |

  Scenario: Quién puede editarlos (D3)
    Given A tiene transferencia con el alias "nutri.ejemplo"
    When una integrante STAFF de A agrega efectivo y guarda
    Then se guarda efectivo y el alias queda como estaba: lo ve, pero no lo puede editar
    When apaga transferencia y guarda
    Then el bot deja de mostrar el alias, pero no se borra: vuelve al prenderla
    When STAFF o el soporte de Arzium mandan otro alias salteando la pantalla
    Then se rechaza todo el guardado y no cambia nada

  Scenario: Consultorio suspendido
    Given A está en solo lectura por la HU-030 y tiene medios de pago cargados
    When la dueña de A intenta cambiarlos
    Then se rechaza como cualquier otro cambio de Ajustes
    And cuando A se reactiva, el bot vuelve a informar lo que ya estaba cargado

Feature: Lista de precios del bot (opción 3)

  Scenario Outline: El bot muestra solo lo cargado
    Given A tiene cargado <cargado>
    When una paciente de A elige "3"
    Then recibe la lista de precios con el texto <texto> de "Textos de WhatsApp"

    Examples:
      | cargado                                            | texto |
      | los cuatro medios, dos cantidades de cuotas y nota | 1     |
      | solo efectivo                                      | 2     |
      | solo crédito, con dos cantidades de cuotas         | 3     |
      | solo la nota                                       | 4     |
      | nada                                               | 5     |
      | transferencia, con alias o CBU                     | 6     |

  Scenario: El alias o CBU sale también solo, en un segundo mensaje (D3)
    Given A tiene transferencia con el alias "nutri.ejemplo"
    When una paciente de A elige "3"
    Then recibe primero la lista de precios, con "• Transferencia al alias: nutri.ejemplo"
    And después un segundo mensaje que dice solo "nutri.ejemplo"
    When la dueña de A borra el alias, guarda y la paciente vuelve a elegir "3"
    Then recibe un solo mensaje, con "• Transferencia"

  Scenario: El segundo mensaje no sale (D3)
    Given A tiene transferencia con el alias "nutri.ejemplo"
    When la lista de precios sale y el segundo mensaje falla
    Then la paciente ya tiene el alias en la lista y no recibe ningún error
    And el bot no lo reintenta y la conversación sigue en el menú

  Scenario: Cada consultorio informa lo suyo
    Given A tiene cargado débito y B tiene cargado efectivo
    When una paciente de A y una de B piden los precios
    Then la de A ve solo débito y la de B ve solo efectivo

  Scenario: Un cambio se ve en el siguiente mensaje
    Given A tiene cargado débito y una paciente ya pidió los precios
    When la dueña de A agrega transferencia, guarda y la paciente vuelve a elegir "3"
    Then ve transferencia y débito, sin que nadie reinicie el bot
    When la dueña de A apaga todo, guarda y la paciente vuelve a elegir "3"
    Then la lista de precios no menciona medios de pago

Feature: Preguntas al asistente (opción 5)

  Scenario: Responde con lo cargado (D2)
    Given A tiene cargado crédito en 3 cuotas con 20% de recargo
    When una paciente de A pregunta "¿puedo pagar en cuotas?"
    Then el asistente informa 3 cuotas con 20% de recargo
    And no calcula el total ni el valor de cada cuota

  Scenario: Piden los datos para transferir (D3)
    Given A tiene transferencia con el alias "nutri.ejemplo"
    When una paciente de A pregunta "¿a qué alias transfiero?" o "¿el alias es nutri.ejemplo?"
    Then el asistente la manda a la lista de precios (menú, opción 3)
    And no escribe ni confirma ningún alias o CBU
    When pregunta "¿puedo transferir la seña?"
    Then responde que la seña se paga solo con el link de Mercado Pago que manda el bot al reservar

  Scenario: Pregunta por un medio que no está
    Given A tiene cargado solo efectivo
    When una paciente de A pregunta "¿aceptan tarjeta?"
    Then el asistente informa que se paga en efectivo y no ofrece otro medio

  Scenario: Nada cargado
    Given A no cargó medios de pago ni los nombra en "Información para el asistente"
    When una paciente de A pregunta "¿cómo puedo pagar?"
    Then el asistente dice que no tiene ese dato y ofrece la opción 0
    And no nombra medios, cuotas ni recargos, ni afirma que no se aceptan tarjetas

  Scenario: Los dos campos no coinciden (D6)
    Given A tiene cargado solo efectivo y su "Información para el asistente" dice "Acepto débito"
    When una paciente de A pregunta cómo pagar
    Then el asistente informa solo efectivo

Feature: Lo que no cambia y la publicación

  Scenario: Una transferencia no paga la seña
    Given A tiene transferencia con alias y un servicio que pide seña
    When una paciente de A reserva ese servicio
    Then recibe los mismos mensajes y el mismo link de Mercado Pago que hoy
    And si transfiere en vez de usar el link, la reserva se libera a los 15 minutos, como hoy

  Scenario: El día de la publicación (D4)
    Given el consultorio original (legacy-tenant) en uso
    When se publica esta HU
    Then su bot informa débito y crédito en 1 cuota con 10% de recargo
    And todos los demás consultorios arrancan sin medios de pago cargados
```

---

## Datos que se registran

Una configuración por consultorio. Todo es opcional y arranca vacío.

| Dato | Obligatorio | Uso |
|---|---|---|
| Efectivo, transferencia, tarjeta de débito y tarjeta de crédito (sí/no cada uno) | No | Un renglón por medio prendido, siempre en ese orden |
| Alias o CBU (D3), un solo dato. **CBU o CVU:** 22 números, con sus dos dígitos verificadores correctos. **Alias:** de 6 a 20 letras, números, puntos o guiones | No; solo con transferencia prendida | Al final del renglón de Transferencia. Con transferencia apagada no se informa, pero se conserva. Se borra vaciando el campo |
| Cuotas con crédito (D1): hasta 6 cantidades distintas, de 1 a 24, cada una con su recargo de 0 a 100% (hasta dos decimales, con coma) | No | Un renglón por cantidad, de menor a mayor. Si crédito está apagado, no se informan |
| Nota: un solo renglón, hasta 200 letras, sin alias, CBU ni CVU (D3) | No | Último renglón, tal cual la escribió |

**Un dato sin ninguna letra se valida como CBU o CVU**, no como alias: si no, un CBU cortado en 20 números
pasaría por alias válido. Si se pega con espacios o guiones, se guardan solo los números.

**La nota no se guarda** si contiene "alias", "CBU" o "CVU" (palabras enteras, en mayúsculas o minúsculas, con o
sin tilde) o 22 números seguidos, aunque los separen espacios, puntos o guiones. Vale para todos, también para
la dueña.

---

## Diseño UX

### Panel: Ajustes → General

Un grupo nuevo, **Medios de pago**, debajo de "Tus datos", con los avisos de siempre ("Cambios sin guardar",
"Guardado", "No se pudo guardar. Probá de nuevo."). Lo editan `OWNER` y `STAFF`, como el resto de General,
salvo el alias o CBU, que es solo de la dueña (`OWNER`), como las cuentas conectadas.

**Un solo Guardar, dos permisos.** Cuando guarda la dueña, viajan todos los campos. Cuando guarda `STAFF` (o
el soporte con permiso de escritura), el alias o CBU no viaja: se guarda el resto y ese dato queda como
estaba. El servidor no confía en la pantalla: si el alias o CBU llega de alguien que no es la dueña, rechaza
el guardado completo. Si un dato es inválido, tampoco se guarda nada.

| Elemento | Texto |
|---|---|
| Interruptores | Efectivo · Transferencia · Tarjeta de débito · Tarjeta de crédito |
| Alias o CBU (opcional, solo con Transferencia prendida) | Ayuda: "El bot lo muestra a cualquiera que pida los precios. Una transferencia no paga ni confirma la seña: esa se paga con el link de Mercado Pago." |
| Vista previa, apenas el dato es válido | "Así lo manda el bot:" con el renglón y el segundo mensaje exactos (texto 6). Debajo: "Revisalo antes de guardar: no podemos comprobar de quién es la cuenta." |
| El mismo campo para `STAFF` y soporte | El dato como texto, o "Sin cargar", y "Solo la dueña del consultorio puede cambiarlo." |
| Cuotas (solo con crédito prendido) | Renglones "Cuotas [3] · Recargo [20] %", con **Quitar** y **Agregar cuotas**. Ayuda: "Con recargo 0, el bot dice “sin recargo”. Si no agregás cuotas, dice solo “Tarjeta de crédito”." Con 6 cargadas, el botón se deshabilita: "Hasta 6 cantidades de cuotas." |
| Nota (opcional) | Ejemplo: "10% de descuento en efectivo". Ayuda: "Va al final de la lista, tal cual la escribís. El alias o CBU va en su campo, en Transferencia." Con contador hasta 200. Error, sea quien sea la que guarda: "El alias o CBU va en su campo, en Transferencia, no en la nota." |
| Pie del grupo | "El bot los muestra cuando una paciente pregunta precios. Son informativos: no cambian la seña de Mercado Pago." |
| Sin nada cargado (D5) | "Todavía no cargaste medios de pago: el bot no los menciona." |

En Bot de WhatsApp → "Información para el asistente" (D6), el ejemplo deja de nombrar medios de pago y la
ayuda pasa a ser: "Dirección, política de cancelación, preguntas frecuentes. Los medios de pago y el alias o
CBU se cargan en General. No pongas datos de pacientes."

### Textos de WhatsApp

**Antes.** La sección 💳 es la misma en todos los casos y en todos los consultorios:

```text
💲 *Precios*

1. *Antropometría* — $ 40.000 (45 min)

🏥 Obras sociales:
• OSDE
• Swiss Medical

💳 Medios de pago:
• Tarjeta de débito
• Tarjeta de crédito
• Crédito: únicamente en 1 cuota con 10% de interés

Escribí *menú* para volver.
```

**Después.** Cambia solo la sección 💳; el resto del mensaje queda idéntico. "Interés" pasa a "recargo", y el
crédito deja de repetirse en dos renglones.

**1. Todo cargado,** sin alias (texto aprobado por el usuario, D1):

```text
💳 Medios de pago:
• Efectivo
• Transferencia
• Tarjeta de débito
• Tarjeta de crédito en 1 cuota con 10% de recargo
• Tarjeta de crédito en 3 cuotas con 20% de recargo
• 10% de descuento en efectivo
```

**2. Solo efectivo:**

```text
💳 Medios de pago:
• Efectivo
```

**3. Solo crédito con cuotas** (1 cuota con recargo 0 y 3 con 12,5%). Sin cuotas cargadas, el único renglón
es `• Tarjeta de crédito`:

```text
💳 Medios de pago:
• Tarjeta de crédito en 1 cuota sin recargo
• Tarjeta de crédito en 3 cuotas con 12,5% de recargo
```

**4. Solo la nota:**

```text
💳 Medios de pago:
• El pago se coordina en el consultorio
```

**5. Nada cargado.** La sección no aparece; el mensaje completo es:

```text
💲 *Precios*

1. *Antropometría* — $ 40.000 (45 min)

🏥 Obras sociales:
• OSDE
• Swiss Medical

Escribí *menú* para volver.
```

**6. Transferencia con alias o con CBU.** En la lista cambia solo ese renglón. Después sale un segundo mensaje
con el dato solo, para copiarlo sin el resto de la lista:

| Dato cargado | Renglón de la lista (primer mensaje) | Segundo mensaje, completo |
|---|---|---|
| Alias | `• Transferencia al alias: nutri.ejemplo` | `nutri.ejemplo` |
| CBU o CVU | `• Transferencia al CBU/CVU: 9990000112345678901233` | `9990000112345678901233` |
| Ninguno | `• Transferencia` | No se manda |

- En los dos mensajes el dato va sin punto, comillas, negrita ni espacios.
- Salen siempre en ese orden: el segundo, recién cuando salió la lista. Si la lista falla, no se manda.
- Si falla el segundo, no se reintenta ni se le avisa a la paciente, porque la lista ya trae el dato. El error
  queda en el log, sin el alias ni el CBU.

### Respuestas de la IA

Recibe los mismos datos que la lista de precios, **salvo el alias o CBU**: de eso sabe solo que hay datos para
transferir. Como redacta ella, el texto puede variar; el contenido no.

- **Nada cargado** (ni en "Información para el asistente"). No inventa y deriva al consultorio. Fuera de
  horario suma desde qué hora responden, como hoy:

  > No tengo cargados los medios de pago del consultorio. Si querés que se lo pase a la nutricionista,
  > respondé *0*.

- **Con cuotas cargadas** ("¿puedo pagar en cuotas?"):

  > Sí, con *tarjeta de crédito*: en 1 cuota con 10% de recargo o en 3 cuotas con 20% de recargo.

- **Piden el alias o el CBU** ("¿a qué alias transfiero?"). Nunca lo escribe, porque podría cambiarle una
  letra, ni confirma uno que le escriban:

  > Podés pagar por *transferencia*. Los datos están en la lista de precios: escribí *menú* y elegí 3.

- **Transferencia sin alias ni CBU:** dice que se acepta, que no tiene los datos, y ofrece la opción 0.
- **Solo la nota:** la transmite y, para lo que la nota no diga, responde como si no hubiera nada cargado.

---

## Fuera de alcance

- Cobrar por estos medios. **La seña no cambia:** mismos mensajes, monto, link de Mercado Pago y plazo. El
  recargo no se le suma, y el checkout sigue ofreciendo lo que permita esa cuenta.
- **Que una transferencia pague o confirme la seña.** Si la paciente transfiere en vez de usar el link, la
  reserva se libera igual. Lo aclara la ayuda del panel; a la paciente no se le agrega ningún aviso.
- Comprobar que el alias exista o de quién es la cuenta, y relacionar transferencias con turnos o pagos.
- Detectar un alias que la nota no nombre como tal ("transferí a nutri.ejemplo"), o un alias o CBU escrito en
  otro texto libre, como la descripción de un servicio. Esos textos también los edita `STAFF`.
- Registrar con qué medio pagó cada paciente. La pantalla Pagos sigue igual.
- Calcular precios finales (D2).
- Mostrarlos en el portal o en los PDF, y condiciones distintas por servicio o por obra social.
- Pedirlos en el formulario de registro: se cargan después, en Ajustes.
- Controlar si un recargo está permitido por la normativa de tarjetas: el bot informa lo que cargó el
  consultorio.

---

## Notas de implementación

Mínimas; el detalle lo escribe el `architect`.

- **Orden de publicación (D4):** HU-030 (#73) → HU-036 (#124) → HU-037 → registro de Daiana. Es también el
  turno de migración. La sección 7 de la HU-036 se actualiza aparte con este orden.
- No hay dependencia funcional con esas HU. Que un consultorio suspendido no pueda editar sale de las guardas
  de la HU-030, sin código propio de esta.
- El alias o CBU usa la guarda de las cuentas conectadas, `requireOwnerContext`
  (`apps/web/src/lib/tenant-context.ts:147`), que ya rechaza y audita al soporte.
- Se retira la lista fija de `payment-methods.ts`. La lista de precios, la vista previa y la IA salen de la
  misma función. Hoy `packages/db/domain/botAi.test.ts:250` exige que la lista de precios y la IA coincidan:
  ahora difieren en Transferencia, y un test tiene que comprobar que ninguna herramienta de la IA devuelve el
  alias ni el CBU.
- La IA tiene que distinguir "no está cargado" de "no lo acepta": una lista vacía se puede leer como lo
  segundo. Cambian también su prompt (`packages/core/src/bot-ai.ts:173`) y la descripción de la herramienta
  (`packages/core/src/bot-ai-tools.ts:57`). Si el alias está escrito en un texto libre, que no lo repita es
  una instrucción, no una garantía.
- Confirmar con la documentación del BCRA el cálculo de los dígitos verificadores y si el alias admite "ñ".
  `9990000112345678901233` es un CBU inventado con los dos dígitos correctos, para los tests.
- El usuario revisa a mano, pegando el segundo mensaje en un chat propio, que se copie exacto en el celular: un
  alias terminado en `.mp` podría mostrarse como enlace.
- El bot lee los datos de la profesional en cada mensaje (`apps/bot/src/conversation.ts:202`): un cambio no
  requiere reinicio. Dentro de una sesión de preguntas abierta, la IA puede apoyarse en lo que ya contestó.
- Impacta en web y bot. Las pruebas automáticas no usan WhatsApp real ni la IA paga: lo que redacta la IA lo
  revisa el usuario a mano (HU-012, D13).

---

## Decisiones validadas por el usuario (2026-12-23)

**D1. Cuotas y recargos.** Una lista, solo para crédito, con un recargo por cantidad de cuotas. El usuario
aprobó el texto 1 tal cual. **Consecuencia:** un recargo o descuento en efectivo, transferencia o débito va en
la nota, y el sistema no lo valida.

**D2. Precio final.** El bot y la IA informan solo el porcentaje. **Consecuencia:** la cuenta la hace el
paciente, pero el bot no promete un importe que después no coincida con lo que se cobra. En la IA es una
instrucción, no una garantía.

**D3. Alias o CBU.** Tiene un campo propio, que edita solo la dueña. La recomendación era no incluirlo; el
usuario eligió: "Sí, en un campo propio. Más cómodo para el paciente. Habría que permitir que lo edite solo la
dueña". **Consecuencia:** lo ve cualquiera que le escriba al bot, y un error manda la plata a otra persona.
Por eso se valida antes de guardar, la dueña ve cómo sale y la IA nunca lo escribe. El mismo día aceptó dos
agregados:

- **Copiarlo:** el dato sale también solo, en un segundo mensaje. **Consecuencia:** quien pide los precios de un
  consultorio que lo cargó recibe dos mensajes.
- **La nota:** se rechaza si nombra un alias, CBU o CVU o trae 22 números seguidos, también para la dueña, para
  que `STAFF` no muestre otra cuenta por ahí. **Consecuencia:** no se puede usar la palabra "alias" para otra
  cosa, y un alias escrito sin esa palabra no se detecta.

**D4. Publicación.** Antes de registrar a Daiana: "Ella arranca cargando los suyos y después no ve cambios". El
orden es HU-030, HU-036, HU-037 y recién entonces su registro. `legacy-tenant` conserva sus condiciones
actuales, cargadas por la migración; los demás arrancan vacíos. **Consecuencia:** el registro de Daiana espera a
esta HU. Conviene que espere también el de cualquier otra clienta, porque hasta entonces todo consultorio nuevo
informa las condiciones de Daiana.

**D5. Recordatorio.** Solo el texto dentro del grupo, en Ajustes → General, sin avisos en el resto del panel.
**Consecuencia:** quien no entra a Ajustes no se entera; hay que decírselo a cada clienta al registrarse.

**D6. "Información para el asistente".** Si también habla de pagos, manda Medios de pago; lo del otro campo
vale solo si ahí no hay nada cargado. **Consecuencia:** es una instrucción a la IA; el panel no detecta la
contradicción. Un consultorio que los escribió solo en ese campo sigue respondiendo por la IA, pero su lista de
precios no los muestra.
