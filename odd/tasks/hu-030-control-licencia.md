# HU-030 — Control centralizado de licencia
Source: [GitHub #73](https://github.com/senkuch4n/nutri-bot/issues/73). Integrated baseline: `6f02206` (#114, HU-029c).

## Specs

- S1 — “Servicio central `getTenantAccess(tenantId, at)` que resuelve permiso de uso a partir de estados y fechas verificadas, no de flags manipulables por frontend.” “`TRIALING` vigente y `ACTIVE` con período cubierto permiten funciones contratadas.” “Finalización de prueba sin cobro autorizado suspende; pago rechazado entra en gracia y luego suspende automáticamente.” “Cancelación, falla de red, webhook duplicado y evento fuera de orden no extienden/recortan licencias indebidamente.” “Un pago aprobado posterior reactiva el tenant correcto sin intervención manual.”
- S2 — “Un tenant suspendido no puede generar reservas, consumir IA, emitir recordatorios ni usar API directamente; otros tenants siguen funcionando.” “El usuario conserva ruta para regularizar y ver estado, sin exponer información de otros consultorios.”
- S3 — “Notificar a titular antes del vencimiento y ante rechazo/suspensión; reactivación idempotente luego del cobro verificado.” “Conservar datos existentes, con retención y exportación definidas por política; jamás borrar automáticamente información clínica por falta de pago.” “Email y aviso en el panel (recomendado)” “pueden ser las 3 opciones ?, es decir, que arranquen de 72hs luegio 48 y 24”
- S4 — “Pruebas con reloj simulado y casos límite de zona horaria, vencimiento, pagos/reembolsos y reinicio del servidor.”

## Tasks

- T1 — S1–S4 | Refine the specification and verify the billing facts needed for a stable grace clock | inline | verified; `fd199bb`.
- T2 — S1, S4 | Central license policy and verified payment facts | implementation and independent verification | verified; `9cb6a5e`.
- T3 — S2, S4 | Panel, patient portal, API and booking enforcement | implementation and independent verification | verified; `84872c2`, `0866dcd`.
- T4 — S2, S4 | Bot, AI, reminders and queued dispatch enforcement | implementation and independent verification | candidate `f458661`; real transactional probe blocked by Docker engine.
- T5 — S3, S4 | Owner notifications and end-to-end criteria | implementation and independent verification | verified; `5381422`, `7a8d78d`, `0c1da6f`, `8d495b8`.

## Log

- L1 — hagamos la hu-30
- L2 — Prior accepted decisions (Engram observation 2094): 48 hours from the first verified renewal rejection without restarting on retries; voluntary cancellation retains paid access without extra grace; after suspension, panel and portal stay read-only and WhatsApp only provides a portal link on request; verified payment restores access; existing clinics remain operational until explicitly enrolled; nonpayment does not delete data, terminate automatically, or send mass notices. Scope and timing of definitive termination and exports were deferred.
- L3 — Email y aviso en el panel (recomendado)
- L4 — pueden ser las 3 opciones ?, es decir, que arranquen de 72hs luegio 48 y 24
- L5 — Updated the branch to `f62a34d` before generating migration `20261205230001_tenant_renewal_rejection`. First verification found a late-approval ordering gap; corrected it with a per-charge observation and a public regression test. Full suite: 5,298 passed, 2 skipped; monorepo typecheck passed. Independent verifier reproduced a passing PostgreSQL probe: 52 disposable migrations, two actual row-lock waiters, same 48-hour deadline after restarting the process, correct tenant reactivated by verified payment, and refunded coverage removed. The T2 slice ending at `9cb6a5e` contains 447 inserted lines, including its durable integration probe.
- L6 — T3 candidate `84872c2` (337 insertions): panel/API write guards and booking, patient diary mutations, preserved read access and regularization, verified historical enrollment without changing onboarding authorization. Monorepo typecheck passed after completing a session fixture. Full test suite: 5,308 passed, 2 skipped. Independent verification is incomplete: linked-worktree preparer unsupported; offline scratch route needs more space than available for an isolated cache and does not support the existing dependency directory symlinks. No independent T3 test executed. Continue independent T4 based on verified T2.
- L7 — T4 inbound gates block operations and AI for suspended clinics; only the explicit portal-link option for an existing tenant patient remains. Bot typecheck and all 163 bot tests passed. Queue policy still needs the decision on already queued reminders after reactivation; queued dispatch and new reminder creation are not yet gated.
- L8 — Reanudar solo los vigentes (recomendado)
- L9 — T4 candidate `f458661` (364 insertions): guards inbound and outbound operations, suppresses scheduled generation while suspended, and revalidates queued notices on resumption. Typecheck passed; full suite 5,322 passed and 2 skipped; independent mocked check 136 passed. Still missing real transactional check for conditional retirement and replacement of attendance prompts. T5 exploration found no existing outbound email provider.
- L10 — Resend
- L11 — T3 closed after an independent 636-test focused run, a Google Calendar callback regression (`0866dcd`, 63 combined focused tests), and eight unchanged baseline/candidate public access cases (stdout, stderr, exit and assertions). Independent adjudication accepts S2/S4 for T3.
- L12 — T5 verified: 51 independent tests and disposable Postgres probe at `8d495b8` passed across 53 migrations, exact UTC thresholds, owner-only selection, concurrent dedupe, stable retry keys, and a fresh-process restart. Latest full monorepo suite: 5,377 passed, 2 skipped; subsequent web focused checks passed, no production credentials or email used. Slice sizes: ledger/core 513 insertions, email 330, panel 188, durable verification 117. Resend deployment instructions are in `deploy/README.md`.
- L13 — T4 real Postgres probe is prepared but unverified in the working tree. Disposable launcher could not start because both Docker local sockets were absent even though Desktop said it was running; no system-wide restart was attempted. When the engine is available, run `bash packages/db/scripts/test-tenant-license-integration.sh` in the HU worktree; confirm conditional retirement, concurrent replacement and other tenant assertions, then close T4.
