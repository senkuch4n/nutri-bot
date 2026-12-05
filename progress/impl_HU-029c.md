# impl HU-029c · Cobros y período pagado

Estado: **done**. Rama `feat/HU-029c-cobros` (sobre `feat/HU-033-025d-soporte`, que trae `20261129174833_platform_support_access`). Sin push.

## Historia
Primera corrida: `blocked` por drift (la base de dev tenía aplicada `platform_support_access`, que no estaba en la rama). El orquestador rebasó la rama sobre la 025d y se retomó desde el paso 2 del checklist C.8. `migrate status` dio "up to date" (48 migraciones).

## Migración
- Carpeta: `packages/db/prisma/migrations/20261205200855_subscription_charges/migration.sql`. Creada con `migrate dev --create-only` (con pseudo-TTY vía `script` porque Prisma exige terminal; stdin `/dev/null`, sin drift, no hubo prompt de reset).
- SQL generado (revisado, sin ningún `DROP`): `CREATE TYPE "SubscriptionChargeStatus"`; `ALTER TABLE "TenantSubscription" ADD COLUMN "paidUntil" TIMESTAMP(3)` (nullable, sin backfill); `CREATE TABLE "SubscriptionCharge"`; 2 índices únicos (`mercadoPagoAuthorizedPaymentId`, `mercadoPagoPaymentId`) y 3 índices (`subscriptionId,debitDate`; `tenantId`; `status,approvedAt`); FK `tenantId` (RESTRICT/CASCADE) y FK compuesta `(subscriptionId, tenantId)` → `TenantSubscription(id, tenantId)` (RESTRICT/RESTRICT).
- Agregado a mano (§C.3.2): `SubscriptionCharge_period_pair`, `SubscriptionCharge_period_order`, `SubscriptionCharge_period_needs_approval`.
- Respaldos `pg_dump -Fc` fuera del repo: `~/backups/nutribot-dev-pre-hu029c-subscription-charges.dump` y `...-charges-2.dump` (tomado justo antes de aplicar).
- Aplicada con `prisma migrate deploy` (equivalente a `db:migrate` sin la interactividad) y `npm run db:generate`. `migrate status` posterior: "Database schema is up to date!". Datos de la base de dev: solo se agregó la tabla/columna; ninguna fila existente se tocó.
- Contexto de entorno: el contenedor de dev (`nutri-bot-db-1`) no arrancaba (red de Docker); se recreó con `docker compose up -d --force-recreate db` desde el repo principal, mismo volumen. `npm ci` en el worktree.

## Commits (Conventional Commits, sin atribución a IA)
1. `feat(db): tabla SubscriptionCharge y paidUntil (HU-029c)` · schema + migración
2. `feat(core): cobros de la suscripción, período y paidUntil (HU-029c)`
3. `feat(db): cobros, devoluciones y período pagado de la suscripción; P-b1..P-b3 (HU-029c)`
4. `feat(core): parseSubscriptionPayment para detectar devoluciones (HU-029c)`
5. `feat(web): cobros y período pagado en la pantalla de suscripción (HU-029c)`
6. `feat(bot): chequeo diario de devoluciones de la suscripción (HU-029c)`
7. `test(db): probe de cobros y migración subscription_charges; nota de deploy (HU-029c)`
8. este informe.

## Archivos
- `packages/db/prisma/schema.prisma`, migración nueva.
- `packages/core/src/subscription-billing.ts` (+ `subscription-charges.test.ts`, 38 tests).
- `packages/db/domain/subscriptions.ts`, `subscriptions.test.ts` (+43 tests, doble en memoria extendido con `SubscriptionCharge` y sus CHECK/únicos), `subscriptions-privacy.test.ts`.
- `packages/db/scripts/tenant-subscriptions.integration.ts`, `test-tenant-subscriptions.sh`.
- `apps/web/src/app/(suscripcion)/ajustes/suscripcion/{subscription-model.ts,subscription-screen.tsx,page.test.tsx}`.
- `apps/bot/src/workers.ts`, `workers.test.ts`.
- `deploy/README.md` (nota 029c).

## Contrato compartido (coincide con §C.4)
- core: `ChargeStatusValue`, `AuthorizedPaymentSnapshot`, `parseAuthorizedPayment`, `mapAuthorizedPaymentStatus`, `mapPaymentRefundStatus`, `isCardValidationPayment`, `nextChargeStatus`, `checkAuthorizedPaymentAgainstSubscription`, `assignChargePeriod`, `computePaidUntil`, `summarizeCharges`, textos `chargesTitle`/`chargeStatus`/`rejectionReason`. Firmas como en la SDD.
- db/domain: `syncAuthorizedPayment`, `syncSubscriptionPayment`, `reconcileSubscriptionRefunds` (firmas idénticas), `handleSubscriptionWebhook` con los tópicos `subscription_authorized_payment` y `payment` (id `/^\d{1,20}$/`, si no `ignored`), `reconcileOpenSubscriptions` suma `searchAuthorizedPayments` dentro del mismo try/catch.
- bot: `runSubscriptionRefundCheck` + `cron.schedule("20 5 * * *")` justo después del `*/10`; no va en `runStartupJobs`.

## Cómo quedó cada punto
- **Período una vez (X11):** se asigna al pasar a APPROVED por primera vez (`approvedAt` null), `periodStart = computePaidUntil(otros) ?? (primer aprobado ? trialEndsAt : null) ?? approvedAt`; nunca se recalcula. Todo bajo `FOR UPDATE` de la suscripción (probado con `Promise.all` en Postgres real).
- **Estado:** `applyChargesToSubscription` recalcula `paidUntil` y el estado con `decideSubscriptionStatus` + `summarizeCharges`; `CANCELED` registra el cobro pero no cambia el estado. `applySnapshot` (sync de la preapproval) lee ahora los cobros reales bajo el mismo lock.
- **Devoluciones:** `card_validation` se ignora antes de buscar cobros; total/contracargo → REFUNDED/CHARGED_BACK (períodos conservados, `paidUntil` baja); parcial → `UNCHANGED/partial_refund` idempotente.
- **P-b1:** el restart y el paso 5 de start filtran por `mode` (test: ningún `findFirst` por status sin `mode`; la fila LIVE no se toca ni se cancela).
- **P-b2:** `cancelRequestedAt` se limpia cuando el abandono termina en `restart_unconfirmed` o `already_subscribed` (test: un `cancelled` posterior se atribuye a `MERCADO_PAGO`).
- **P-b3:** `abandonPending` toma el advisory lock del consultorio y reclama el lease de la fila en una transacción corta; el paso 5 de start chequea el lease **antes** que el `checkoutUrl` (así otra pestaña recibe `checkout_in_progress`, no la URL que se anula). El lease se suelta si el abandono no se confirma. Test con start concurrente dentro del `cancelPreapproval`.
- **Vista:** `subscription.paidUntil`, `view.recentCharges` (6, `debitDate ?? createdAt` desc, solo fecha/importe/estado) y `view.pastDueReasonText` (motivo del último cobro REJECTED/RECYCLING, solo en PAST_DUE).
- **Pantalla:** "Últimos cobros" (`GroupedList` + `Badge`, estado también en texto) en P6/P7/P8; P7 con motivo real; P8 con `paidUntil` si es futuro; modal con `cancelConfirmActive(paidUntil)` si `paidUntil > ahora`, si no `cancelConfirmPlain`; `goToMercadoPago` sigue en `https://www.mercadopago.com.ar/` (S14 sin verificar).

## Verificación (salida observada)
- `npm run db:generate`: ok.
- `npm run typecheck` (web y bot incluidos): sin errores.
- `npm run test`: `Test Files 296 passed | 2 skipped`, `Tests 5264 passed | 2 skipped`.
- Comando de §C.6.5 (core, db domain, privacy, webhooks, `(suscripcion)`, middleware, workers): `11 files, 488 tests passed`.
- `npm run test:subscriptions --workspace packages/db`: `10 tests pass`, "4/4 drift ... OK", `test-tenant-subscriptions: OK` (Postgres descartable: migración sobre fila TRIALING de 029b sin tocarla, `paidUntil` NULL, 3 CHECK de período, concurrencia de dos `syncAuthorizedPayment`, renovación/devolución, rechazo → PAST_DUE → ACTIVE, CHECK y unicidad).
- `npm run test:mp-tenants --workspace packages/db`: `test-mercadopago-per-tenant: OK`.
- `prisma migrate status` (dev): "Database schema is up to date!".
- `npm run test:confirm-flow --workspace apps/bot`: `8/8 escenarios OK` (sin Baileys; datos propios borrados por id).
- `npm run build --workspace apps/web`: ok.
- `./ops/harness/verify.sh`: "Arnés OK" (con el árbol limpio saltea typecheck; el typecheck/test completo se corrió a mano arriba).

## Desvíos de la SDD
1. Los tests de core están en `packages/core/src/subscription-charges.test.ts` (no en `subscription-billing.test.ts`) para no inflar el archivo existente; el comando de §C.6.5 se corrió con ambos.
2. Se agregó `parseSubscriptionPayment` a core (no figura en el contrato) para leer `id/status/status_detail/transaction_amount(_refunded)` del pago sin copiar pagador ni tarjeta. Es un agregado, no cambia ninguna firma del contrato.
3. `view.recentCharges` y `view.pastDueReasonText` van en la raíz de `TenantSubscriptionView`; `paidUntil` dentro de `subscription` (la SDD era ambigua).
4. Los eventos `UNCHANGED` de cobros/pagos no se escriben cuando la fuente es `RECONCILIATION` (si no, cada cobro dejaría un evento cada 10 min). `WEBHOOK` y `PANEL` sí los escriben.
5. En la conciliación, los cobros de la búsqueda se aplican directo; si llega un `processed` sin su pago se consulta el cobro completo con `getAuthorizedPayment`.
6. `workers.test.ts`: el índice posicional del cron de `digest` pasó de 8 a 9 (el cron nuevo se registra antes, como pide la SDD).
7. `subscriptions-privacy.test.ts`: la whitelist de argumentos de `console.*` suma `{ status: snapshot.status, paymentStatus: snapshot.paymentStatus }` (los dos strings crudos de `unknown_charge_status`, §C.4.1).
8. No se invocaron los skills de UI (`ui-ux-pro-max`, `ui-styling`, `web-design-guidelines`): la lista de cobros reutiliza `GroupedList` y `Badge` con el mismo patrón que `avisos-view`, sin decisiones nuevas de diseño. Conviene un vistazo visual en el review.

## Pendientes
- Corrida manual en sandbox de reintentos (`recycling`/`retry_attempt`), devolución total y contracargo (S11/S12): sin verificar; el mapeo es supuesto (el `unknown_charge_status` lo delata en producción). No se hicieron llamadas a MP.
- S14 (URL de gestión del comprador): P7 sigue con el enlace de respaldo.
- Revisión visual de la lista "Últimos cobros" en P6/P7/P8 (no se levantó el panel).
