# HU-027 — Migration slot after HU-029b
Continuation on `feat/hu-027-whatsapp-review` after Joel's confirmation in #70.

## Specs
- S1: “@imleticio la 029b ya está en develop (#98, migración `20261127213351_tenant_subscriptions`). El turno de migración es tuyo para la HU-027: traé develop y generá tu migración encima.”
- S2: “actualizar la rama desde `develop`, regenerar la migración y validarla en PostgreSQL descartable antes de tocar una base existente.”

## Tasks
- T1 [S1–S2] Integrate develop, preserving both sets of workers — inline, done in `daf690e` (merge of candidate `286078c` and `48316c4`).
- T2 [S1–S2] Regenerate and verify HU-027 migration against isolated PostgreSQL — author checks passed; awaiting independent PostgreSQL verification; migration prepared for independent review; not approved for merge.

## Log
- L1: “hazlo” (approval of S2).
- L2: Issue #70 assigned to imleticio; remote develop `48316c4`; review candidate `286078c`. Merge preview identified conflicts only in bot worker implementation/tests. Docker daemon unavailable. PostgreSQL 16.16 disposable cluster provisioned with a private Unix socket and no TCP listener.
- L3: The first focused run after conflict resolution reported five failures in cron test wiring (shifted registrations and an unconfigured subscription mock). After correcting the fixture and schedule indexing, Prisma generation, 54 focused tests, all-workspace typecheck, full suite (4,697 passed, 1 skipped) and staged/unstaged whitespace checks passed (job-5).
- L4: Prisma `migrate dev --create-only` generated `20261128132852_bot_status_auto_id` on the full develop migration chain in a throwaway cluster (job-6). The raw SQL failed the upgrade assertion with `legacy session not preserved` (job-7).
- L5: Staged the regenerated migration name after HU-029b, retaining the original transaction, sequence initialization and legacy-only backfill (100% SQL match). Disposable PostgreSQL 16.16 passed upgrade with synthetic rows and fresh replay, `migrate status`, and `migrate diff --exit-code` with no differences (job-8). No existing database was used.
- L6: Independent verifier confirmed ancestry, ordering and identical SQL statically. It did not execute DB probes (`createdb` unavailable; verifier setup limit prohibits retry); stopped its disposable cluster. Migration stays staged pending independent PostgreSQL evidence. No push/PR or production operation. Risk: item 1 (persistent schema and legacy backfill).
- L7: The user authorized sharing the updated candidate with Joel. Include the migration in a review commit so it can be checked on a separate machine. This does not change the independent-verification requirement or authorize a merge or deployment.
