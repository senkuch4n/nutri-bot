# HU-026 · PR #97 follow-up
Issue #69 · `fix/hu-026-onboarding-followup` · preserve the original HU specification in `odd/tasks/hu-026-onboarding.md`.
Keep public signup and production billing unchanged. No migration, real WhatsApp messages, or writes to existing business data.

## Specs

- S1 — “Compararlo con el `develop` actual y actualizar solo las correcciones que siguen haciendo falta. Revisaría con especial cuidado el cambio de bloqueo en Postgres: `develop` lo usa para proteger la asignación de IDs cuando hay otras escrituras, así que no lo reemplazaría sin demostrar que esa protección se mantiene.”
- S2 — “Verificar el PR actualizado y pedirle a Joel que lo revise.”
- S3 — “Probar solo el tramo de suscripción que falta: con autorización pendiente no se puede operar el panel; al recibir la confirmación de Mercado Pago, se habilita. No hace falta repetir la prueba del bot ni encender el cobro en producción.” From the preceding verification plan: “Volver del checkout no la habilita: el acceso se abre recién cuando Mercado Pago confirma la autorización.”

## Tasks

- T1 (S1) — Reconcile PR #97 against `develop`; preserve safe ID allocation and HU-029b behavior · bounded worker / Risk: item 2 · commit pending.
- T2 (S2, S3) — Verify the reconciled candidate independently and exercise subscription access in isolated state · independent verification · evidence pending.
- T3 (S2) — Prepare the existing PR for Joel's review · parent · pending verification and publication authorization.

## Log

- L1 — “haganos eso”
- L2 — Issue #69 is open and assigned to `imleticio`; dedicated worktree was clean at `ad33496`. Remote `develop` at `cce1ffc` includes HU-029b and a dry three-way merge reports one conflict in `apps/web/src/lib/onboarding-access-adapter.ts`. `develop` retains the table lock to serialize with explicit-ID writers.
- L3 — Resolved the conflict preserving the pending owner's clinic, tenant ID and time zone for HU-029b, without granting operational access. Restored the two database files byte-for-byte against `cce1ffc`, retaining the table lock. RED: 2 intended failures of 18; GREEN: 554/554 focused and 5/5 provider-gate checks (77 filtered). Parent checkout-return, owner layout, guards and webhook tests: 51/51. Disposable Postgres subscription probe: 6/6 and no schema drift, fake provider only. Independent verifier could inspect the database diff but ran zero tests: its scratch-copy command was blocked by the path guard. Browser / authenticated HTTP remain unevidenced. Full typecheck passed in all workspaces; the monorepo reported 4,724 passing and 1 skipped. The harness's Prisma validation failed with P1012 (missing `DATABASE_URL` in the isolated worktree), not a schema defect; the rerun with a synthetic, non-connectable validation URL passed (exit 0), including typecheck, test suite and `git diff --check`. The candidate introduces no schema or database-code diff against `develop`.
