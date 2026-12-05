# HU-034 · Programar una ausencia por rango de fechas

Alcance validado · [Issue #109](https://github.com/senkuch4n/nutri-bot/issues/109)

## Contexto

Como nutricionista, quiero cargar desde qué día y hasta qué día no voy a atender, para que el bot avise cuándo vuelvo y no ofrezca turnos durante mi ausencia. Hoy la agenda permite bloquear un día por vez ([HU-017b, D17](hu-017b-agenda-gestion.md)).

## Experiencia y datos

- En **Disponibilidad**, la profesional puede cargar, editar o quitar la ausencia como un solo bloque. El inicio y el fin son fechas del calendario de su agenda, ambas inclusive. Un solo día es válido; un fin anterior al inicio no lo es.
- Si el rango incluye turnos existentes, el panel muestra cuáles son antes de guardar y permite confirmar. No cancela ni reprograma turnos, ni avisa automáticamente a esos pacientes.
- Durante la ausencia, el bot agrega un aviso al menú al iniciar la conversación, sin repetirlo en cada mensaje. Sigue ofreciendo los turnos disponibles fuera del rango.
- La ausencia aplica a la agenda del consultorio correspondiente. Al terminar el rango vuelven a aplicar sus reglas habituales, incluidos horarios y excepciones que sigan vigentes.

> ¡Hola! La nutricionista no está atendiendo hasta el 20 de enero inclusive. Retoma la atención a partir del 21 de enero. Mientras tanto, podés consultar los próximos turnos disponibles por acá.

El 21 es el primer día fuera del bloqueo, no una promesa de que haya turnos ese día.

## Cómo cargar una ausencia

1. En el panel, abrí **Disponibilidad → Ausencias → Agregar ausencia**.
2. Elegí **Desde** y **Hasta** y guardá. Si se muestran turnos dentro del rango, revisá la lista antes de confirmar: siguen agendados y no se mandan avisos automáticamente.
3. Para cambiar o quitar el bloqueo, abrí el rango en esa misma sección. El bot toma las fechas guardadas; no tenés que programar el aviso por separado.

## Escenarios de aceptación

```gherkin
Escenario: Programar una ausencia futura
  Dada una ausencia del 1 al 20 de enero
  Cuando alguien consulta turnos antes de que llegue enero
  Entonces no se ofrecen turnos entre el 1 y el 20 inclusive
  Y se pueden ofrecer turnos disponibles fuera del rango
  Y aún no se muestra el aviso de ausencia al iniciar el chat

Escenario: Avisar durante la ausencia sin interrumpir el bot
  Dada una ausencia activa del 1 al 20 de enero
  Cuando el paciente inicia una conversación el 20 de enero
  Entonces el bot muestra el aviso junto al menú
  Y no lo repite al responder los mensajes siguientes de la misma conversación
  Y al iniciar una conversación el 21 de enero ya no muestra ese aviso

Escenario: Dejar una consulta para el regreso
  Dada una ausencia activa
  Cuando el paciente elige hablar con la nutricionista y escribe su consulta
  Entonces el bot le aclara que no debe esperar respuesta antes del regreso
  Y deja la consulta pendiente para la profesional, sin enviar una alerta inmediata

Escenario: Rechazar una hora bloqueada aunque ya se hubiera ofrecido
  Dado que se ofreció un horario antes de guardar la ausencia
  Cuando se intenta reservar ese horario y ahora cae dentro del rango
  Entonces no se crea un turno en ese horario

Escenario: Guardar una ausencia con turnos previos
  Dado que ya hay turnos dentro del rango
  Cuando la profesional intenta guardar
  Entonces el panel identifica los turnos afectados y permite confirmar
  Y al confirmar no modifica esos turnos ni notifica a esos pacientes

Escenario: Editar o quitar una ausencia
  Dada una ausencia guardada
  Cuando la profesional cambia el rango o quita el bloque
  Entonces se aplica la nueva disponibilidad sin alterar otras excepciones
```

## Fuera de alcance

Campañas de aviso, cancelaciones automáticas y reprogramaciones automáticas.

El aviso al iniciar el chat no cambia el menú: si alguien elige hablar con la nutricionista, puede dejar su consulta para el regreso.
