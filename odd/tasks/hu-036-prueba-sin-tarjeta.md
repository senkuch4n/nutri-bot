# HU-036 — Prueba gratis de 30 días sin tarjeta
Source: [GitHub #124](https://github.com/senkuch4n/nutri-bot/issues/124). Baseline: develop `1008e68` (HU-030 merged).
Full requirements: `docs/hu-prueba-sin-tarjeta.md` (D1–D11 and scenarios). Design: `Refactorizaciones/prueba-sin-tarjeta.md` (P1–P10, slices C1–C9). They win over this summary.

## Specs

- S1 — "a daiana le quiero ofrecer una prueba gratuita de 1 mes, despues ya le cobraria". "sisi quiero esto: Si después querés ofrecerles a todas un mes sin tarjeta, ahí sí conviene que el sistema cuente los días y corte solo."
- S2 — "Me gustaria que al finalizar los 30 dias se le pida la tarjeta, asi ya tenemos el cobro prendido".
- S3 — Card added before the 30 days end: charged "Al terminar los 30 días". Whole free days, rounded up; no `start_date` and no more sandbox runs: "eso ya lo hicimos mi hermano".
- S4 — Global billing off: "A nadie, sin excepciones (recomendado)". When it is switched on, at least 72 hours to subscribe.
- S5 — Rejected first charge: "Sí, igual que en una renovación (recomendado)" (48 hours), "Solo a quien venía con acceso (recomendado)".
- S6 — Cancel and come back with paid days: "Cuando terminan los días que ya pagó (recomendado)". Promotions: "No se suman (recomendado)".
- S7 — While the first charge of a suspended clinic is being confirmed: "Que se está confirmando (recomendado)", told by email only after 24 hours. After a full refund: "Cancela y se suscribe de nuevo (recomendado)". Rejected first charge while suspended: "Sí, mandarle un mail".
- S8 — Order: HU-036, HU-037, then Daiana signs up. HU-038 (#134) before billing is switched on.

## Tasks

- T1 — S1, S5 | C1: schema, start of the trial, retry that moved the debit date | writer + independent verification | PR 1 (#138), verified; `ce6b4f8`, `8255208`.
- T2 — S1–S5, S7 | C2: pure policy | writer + independent verification | PR 1 (#138), verified; `0f4bece`, `0353d6d`.
- T3 — S1, S2, S4 | C3: facts, billing switch, panel gate | writer + independent verification | PR 2, written in WIP commit `bd226d4`, NOT verified (L8).
- T4 — S3 | C4: checkout aligned with the trial | writer + independent verification | PR 2, pending.
- T5 — S2, S4, S7 | C5: notices, including the email for a rejected first charge | writer + independent verification | PR 3, pending.
- T6 — S1, S7 | C6: sign-up, banner (owner and STAFF), read-only message | writer | PR 3, pending.
- T7 — S7 | C7: subscription screen | writer | PR 4, pending.
- T8 — S6 | C8: subscribe again with paid days | writer + independent verification | PR 4, pending.
- T9 — S1, S8 | C9: trial extension, deploy notes, browser walkthrough | writer + independent verification | PR 5, pending.

## Log

- L1 — "por otro lado a daiana le quiero ofrecer una prueba gratuita de 1 mes, despues ya le cobraria"
- L2 — 2026-12-22/23: D1–D11 and P1–P10 validated by the user, one by one (HU section 8, SDD section 10).
- L3 — 2026-12-23: HU-030 merged as `1008e68`. Its review and browser walkthrough left defects a–e to this story (SDD section 0); the message of each refused action went to HU-038.
- L4 — 2026-12-23: delivery as five pull requests to `develop`, each reviewed by imleticio and publishable with billing off.
- L5 — 2026-12-24, T1 `ce6b4f8`: 3379 core and db tests, four typechecks, and the onboarding (14/14), subscriptions (10/10) and license probes against disposable Postgres, rerun by the parent. A registration finished by the old code between `migrate` and `up -d` gets neither trial nor exemption: deploy with sign-up closed (SDD section 9).
- L6 — 2026-12-24, T2 `0f4bece`: 3490 core and db tests, the 22 HU-030 policy tests unedited, 5000 generated cases against an oracle. Findings for the design: canceling after the deferred first charge date moves the suspension (C4); a canceled clinic that subscribes late with a rejected card reads as `trial_ended` (C3).
- L7 — 2026-12-24: independent verification of T1 and T2 without blockers (14M generated instants against its own oracle, 40 concurrent registrations, the baseline code on the new schema); its four surviving mutants closed in `0353d6d`. Native review approved in two parts. Kept for T7: with billing off, `confirming_charge` has no time limit.
- L8 — 2026-12-24, session closed by the user ("cerremos sesion te parece? continuemos otro dia"). T3 is fully written in `bd226d4` on `feat/HU-036b-acceso`, stacked on PR #138, local only.
  - Passed: focused tests (core 136, subscriptions 172, notices and banner 19, workers 68, web 590), typecheck of core and db, every HU-036 case of the license probe.
  - Pending, on an idle Mac: typecheck of web and bot, full vitest, `test-tenant-license-integration.sh` (it exited 1 only because Prisma's 5 s transaction limit expired under load), `test-tenant-onboarding.sh`, `test-tenant-subscriptions.sh`, `verify.sh`, and the random histories against the real reader: follow the header of `packages/db/scripts/hu036-histories.py`, expect `NO PROBLEMS` and no `UNEXPLAINED`. Delete that script before the PR.
  - To decide when resuming: `applyRejectionGrace` now makes 4 or 5 reads inside a transaction with a 5 s limit, instead of 1; and section 4.4 already changes the date of some suspension notices in C3, although the slice says notices do not change.
  - Then: independent verification of T3, T4 in the same branch, and PR 2.
