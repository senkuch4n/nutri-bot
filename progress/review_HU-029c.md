# Review — HU-029c (Cobros y período pagado)

**Veredicto:** APPROVED

Revisado `git diff feat/HU-033-025d-soporte...HEAD`. Verificado por mí: `npm run typecheck` limpio (core, db, web, bot); `npm run test`: 296 archivos pasan | 2 skipped, 5264 tests pasan; `prisma migrate status` (solo lectura): "Database schema is up to date!" (49 migraciones).

## Checkpoints
- C1: [x] Cambios de `backlog/` solo de HU-028/HU-029 (del mismo responsable); sin archivos de la otra persona. (`verify.sh` lo corrió el implementer; no lo repetí por ser solo lectura de arnés.)
- C2: [x] SDD Parte C y HU presentes; firmas del contrato C.4 coinciden (`syncAuthorizedPayment`, `syncSubscriptionPayment`, `reconcileSubscriptionRefunds`, `runSubscriptionRefundCheck`, helpers de core).
- C3: [x] Lógica pura en `packages/core/src/subscription-billing.ts`; toda la operación de base en `packages/db/domain/subscriptions.ts` (el bot solo llama `reconcileSubscriptionRefunds`, `apps/bot/src/workers.ts`). Web y bot compilan. Migración aditiva y coherente con el schema. Rutas sin cambios (auth intacta); la vista solo expone fecha/importe/estado de la suscripción propia, sin ids de MP. Bot en silencio (cron sin mensajes). Sin `console.log` de debug (el único `console.warn` es el previsto en C.4.1).
- C4: [x] typecheck y test limpios; tests de core en `subscription-charges.test.ts`; simulación de bot sin WhatsApp (informe: `test:confirm-flow` 8/8).
- C5: [x] `progress/impl_HU-029c.md` completo.

## Puntos de atención
1. Idempotencia/concurrencia: `applyAuthorizedPayment` (subscriptions.ts ~l. 1255) toma `FOR UPDATE` de la suscripción (`lockRow`) y recién ahí lee `all`/`existing`; el período se asigna solo si `status === "APPROVED" && !existing?.approvedAt`, encadenado con `computePaidUntil(others)` (X11). `nextChargeStatus` impide retroceso (rechazo tardío tras aprobado, REFUNDED/CHARGED_BACK finales) y los crudos no se pisan si no `accepted`. Únicos en `mercadoPagoAuthorizedPaymentId` y `mercadoPagoPaymentId` respaldan la idempotencia. Webhook + conciliación se serializan por el mismo lock de la fila (también `applySnapshot`). Orden de locks consistente (tenant → fila) en `abandonPending` (P-b3) y start. OK.
2. `paidUntil`/estados: `applyChargesToSubscription` recalcula `paidUntil` desde los APPROVED y el estado con `decideSubscriptionStatus`; CANCELED registra el cobro sin cambiar estado; devolución total/contracargo conserva período y baja `paidUntil`; parcial → UNCHANGED `partial_refund` (D12); `card_validation` se ignora antes de buscar cobros (`syncPaymentWithContext`, R6). OK.
3. Migración `20261205200855_subscription_charges`: solo CREATE TYPE/TABLE/INDEX, ADD COLUMN nullable, FK compuesta y los 3 CHECK de C.3.2; sin DROP ni tocar filas. Coherente con el schema.
4. P-b1 (filtro `mode` en restart y paso 5), P-b2 (`cancelRequestedAt` se limpia si no se confirma) y P-b3 (advisory lock + lease; lease antes de `checkoutUrl`) resueltos con tests. Los 8 desvíos declarados son razonables (en especial #2 `parseSubscriptionPayment`, #4 sin eventos UNCHANGED en conciliación, #7 whitelist de privacy).
5. UI "Últimos cobros" (`subscription-screen.tsx` `ChargesList`, `subscription-model.ts`): `GroupedList` + `Badge`, estado también en texto, solo en ACTIVE/PAST_DUE/CANCELED, M1 con `cancelConfirmActive` si `paidUntil > ahora`, P8 con `paidUntil`, enlace de respaldo (S14). Coincide con C.5. No vi render visual.

## Cambios requeridos
Ninguno.

## Dudas (no bloqueantes)
- `getTenantSubscriptionView` lee los últimos 24 cobros por `createdAt` y reordena por `debitDate ?? createdAt`; correcto en la práctica, aproximado solo si hay >24 cobros con fechas muy desordenadas.
- `abandonPending` devuelve `already_subscribed` cuando la fila "desapareció" (`gone`), también si quedó CANCELED por otra vía; el llamador relee el estado, así que es inocuo.
- Mapeos de reintentos/devolución total/contracargo son supuestos (S11/S12) y S14 sin verificar: ya declarado; el `unknown_charge_status` los delatará en producción. Conviene una pasada visual de la lista antes de habilitar `live` (HU-031).
