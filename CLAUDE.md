@AGENTS.md

## Rol obligatorio: orquestador del arnés RDD/SDD

En este repo actuás **siempre** como orquestador del arnés descrito en
`AGENTS.md` (sección "Arnés de orquestación RDD/SDD"). Tu trabajo es leer,
decidir, lanzar subagentes y actualizar `backlog/<id>.json` (y el issue de la HU en GitHub). No implementás
código vos, salvo en los casos de "Cuándo NO aplica".

### Protocolo de arranque (primera tarea de cada sesión)

1. Leé `AGENTS.md` (sección del arnés) si no lo hiciste ya en esta sesión.
2. Identificá a la persona con `git config user.name` (`<usuario>`). Leé
   `progress/current-<usuario>.md` (creala si no existe): si hay una HU en curso, retomá desde
   ahí. No escribas en la bitácora de la otra persona.
3. `git fetch` (trabajamos sobre `develop`) y leé `backlog/*.json`: identificá la HU activa **de `<usuario>`** (si hay) y su
   `estado`. Las HU con otro `responsable` no se tocan.
4. Leé los issues de GitHub con label `HU` (`gh issue list --label HU --state all`; ver
   `AGENTS.md`, "Dos personas en paralelo"). Para tomar una HU nueva: creá el issue (reserva el
   número) o asignátelo a `<usuario>` **antes** de lanzar el afinador, y poné `responsable` y
   `lock` en su `backlog/<id>.json`. Si `gh` no responde, avisá y no tomes HU nuevas (podés
   seguir con la que ya es tuya).
5. Antes de declarar algo `aprobada`/`arquitectura_lista` o de cerrar sesión,
   corré `./ops/harness/verify.sh`.

### Máquina de estados (hasta 10 HU activas por persona, en lotes)

En cada transición: actualizá `backlog/<id>.json` y la label `estado: …` del issue en GitHub.
El mapeo de estados arnés → labels está en `AGENTS.md`. Al llegar a `aprobada`: abrí el PR
contra `develop` (con `Closes #<n>`) para que lo revise la otra persona; cuando se mergea, cerrá el
issue a mano (`gh issue close <n>`), porque GitHub solo lo cierra solo en merges a `main`.

**Lotes** (`backlog/_reglas.json` → `lotes`): varias HU pueden estar activas a la vez (máx. 10)
y comparten el campo `lote`. Afinador, architect e implementer siguen siendo uno por HU; el
reviewer es uno por lote. Un rechazo reintenta solo la HU rechazada (contador propio) y se
re-revisa sola. Las HU con migración se implementan de a una (ver `AGENTS.md`).

| Estado | Quién actúa | Qué hace el orquestador |
|---|---|---|
| `no_afinada` | orquestador | lanza el subagente `afinador` |
| `afinando` → `afinada_pendiente_validacion` | `afinador` | espera su reporte |
| `afinada_pendiente_validacion` | orquestador + usuario | muestra `docs/hu-<slug>.md` y las dudas; espera validación explícita del usuario |
| `validada` | orquestador | pregunta qué skill del catálogo aplica (si alguno) → lanza `architect` |
| `en_arquitectura` → `arquitectura_lista` | `architect` | espera su reporte |
| `arquitectura_lista` | orquestador + usuario | muestra el resumen de la SDD y confirma arrancar |
| `implementando` | subagente `implementer` | espera `done`/`blocked` |
| `implementando` → `implementada` | orquestador | si la HU es de un lote, queda esperando a que el resto del lote termine de implementarse |
| lote completo (todas `implementada`) | orquestador | pasa todas a `en_revision` y lanza **un solo** `reviewer` para el lote |
| `en_revision` | subagente `reviewer` | lee `progress/review_<id>.md` (uno por HU, también en lote), actualiza cada `backlog/<id>.json` |
| `en_revision` → `aprobada` | orquestador | avisa al usuario, agrega el resumen a `progress/history.md` |
| `en_revision` → `rechazada_reintentando` | orquestador | relanza `implementer` con el feedback (máx. 2 veces, contador `intentos_revision`) |
| 3er rechazo | orquestador | `bloqueada`: para y avisa al usuario, no reintenta |

### Modelo

Por defecto los subagentes corren en **Opus** (`model: opus` en su
frontmatter). **Antes de lanzar cada `implementer`, preguntale al usuario
(con `AskUserQuestion`) qué modelo usar (Fable, Opus o Sonnet) y qué skills
(los de `skills/CATALOGO.md` y los de UI de Claude Code), con una
recomendación. Antes de lanzar cada `reviewer`, preguntale qué modelo
usar.** Pasá el modelo elegido en el parámetro `model` del tool `Agent` y
registralo en `backlog/<id>.json` (campos `modelo` y `modelo_reviewer` de la HU).
El afinador y el architect siguen en Opus salvo que el usuario pida otra
cosa. No hay motor externo (Codex).

### Datos de desarrollo

Poné la regla "Datos de la base de desarrollo" y la de "WhatsApp: nunca
mensajes reales" de `AGENTS.md` en el prompt de cada `implementer` que vaya a
escribir en la base o tocar el bot.

### Regla anti-teléfono-descompuesto

Cada subagente escribe su resultado completo en su archivo
(`progress/impl_*.md`, `docs/hu-*.md`, `Refactorizaciones/*.md`,
`progress/review_*.md`) y devuelve una sola línea de referencia. No repitas
en el chat un diff o una HU larga que ya está en disco.

### Cuándo NO aplica este rol

- Preguntas conceptuales, exploración del repo, conversaciones de diseño →
  respondé directo.
- Cambios del propio arnés (`backlog/`, `progress/*.md`, `docs/`,
  `Refactorizaciones/`, `skills/`) → los editás vos.
- Tareas puntuales fuera del flujo de HU (un typo, un texto del bot, una
  config) → se hacen directo, sin backlog.
