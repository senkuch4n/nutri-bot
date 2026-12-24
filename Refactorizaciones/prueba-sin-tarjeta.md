# SDD · HU-036 · Prueba gratis de 30 días sin tarjeta

HU: `docs/hu-prueba-sin-tarjeta.md` (validada el 2026-12-22 y ampliada el 2026-12-23). Issue
[#124](https://github.com/senkuch4n/nutri-bot/issues/124) · responsable `senkuch4n` · **lleva migración** ·
**validada sobre `1008e68`** (2026-12-23) · **C1 y C2 escritos** (`ce6b4f8`, `8255208`, `0f4bece`; más tests en `0353d6d`).

## 0. Base: validada sobre `1008e68`

`develop` en `1008e68c3a11cb611b8a6cd6a03868092bacff47` tiene la HU-030 (PR #127), la regla X11 (PR #130) y los
documentos de esta HU (PR #126). El turno de migración es de esta HU desde la aprobación de la PR #127.

**Las citas `path:línea` son de `0f4bece`**, con C1 y C2 ya escritos: es de donde sale C3.

### 0.1 Lo que ya está y se reutiliza

| Qué | Dónde | Qué significa acá |
|---|---|---|
| `TenantLicenseFacts`: `enrolled`, `status`, `authorizedAt`, `canceledAt`, `trialEndsAt`, `paidUntil`, `renewalRejectedAt`, `coverageRevokedAt` | `packages/core/src/tenant-license.ts:7-20` | El tipo no cambia. Lo propio de Numa va aparte, en `OwnAccessFacts` (§4.2). |
| Margen de 24 h (`confirming`) y gracia de 48 h (`grace`) | `tenant-license.ts:45-72` | Son los de D5. Los quitan una devolución total, una baja o haber autorizado después del vencimiento. |
| Un rechazo anterior a la última aprobación no cuenta | `packages/db/domain/subscriptions.ts:1399-1407` | Vale igual para un primer cobro corrido. |
| `resolveAccessEnd` y `tenantSuspendedAt`: fin del acceso y fecha del aviso de suspensión | `tenant-license.ts:60-72,114-126` | Conocen lo mismo que el acceso: la prueba, las 72 h y el cobro apagado (§4.2). |
| Avisos de 72, 48 y 24 h solo en prueba o cancelada | `packages/core/src/tenant-license-notices.ts:13-35` | §4.7 suma la prueba de Numa y las 72 h de D3. |
| Cinco acciones permitidas en suspensión (`"any"`): quitar accesos, desconectar WhatsApp, Google y Mercado Pago, pausar el bot | `ajustes/{team-actions.ts:21,whatsapp/actions.ts:31,actions.ts:188,198,336}` | Siguen permitidas con la prueba vencida. |
| `db` opcional en `readTenantLicenseFacts` y `getTenantAccess` | `subscriptions.ts:1634,1666` | Se conserva: el envío de mensajes del bot pasa su transacción (`apps/bot/src/workers.ts:111`). |
| `tenantLicenseMode()`: `LIVE` o `SANDBOX` según `NODE_ENV` | `subscriptions.ts:1618` | El interruptor del cobro se lee y se escribe con ese modo (§4.4). |
| X11: el mes empieza en el fin anterior hasta 24 h después, y si no, en la confirmación | `packages/core/src/subscription-billing.ts:540-559` | Primer mes pago (§4.5). |

### 0.2 Defectos de la licencia que corrige esta HU

Los dejó la revisión de la PR #127. Nadie los ve hasta que se prenda el cobro.

| # | Defecto | Corrección | Corte |
|---|---|---|---|
| **a** | Quien autoriza un plan sin prueba recibe "Tu licencia está suspendida" hasta que se verifica el primer cobro, y de nuevo con cada baja y alta: `tenantSuspendedAt` cae a `authorizedAt`. | La fecha sale de la prueba y no se mueve al autorizar, cancelar ni volver. El primer cobro se espera 24 h sin avisar; si no llega, se avisa (§4.2, §4.4, §4.7). | C2, C3, C4, C5, C6 |
| **b** | Un rechazo verificado con más de 24 h de atraso pierde las 48 h ya dadas si un reintento corre `debit_date`. | Se guarda la fecha del débito de ese primer rechazo y se juzga siempre con ella (§4.5). | C1 |
| **c** | Después de una devolución total, la pantalla dice "Activa" y solo ofrece cancelar. | Estado propio, que dice qué pasó y cómo volver a operar (§6.3, P9). | C7 |
| **d** | El aviso de rechazo no dice hasta cuándo se puede operar, ni la pantalla cuándo termina una prueba cancelada. | Fecha y hora en los avisos, y fecha en la pantalla (§4.7, §6.3). | C5, C7 |
| **e** | `STAFF` nunca se entera de la solo lectura. | El aviso de D8 sale en cualquier suspensión (§6.2). | C6 |

### 0.3 Límite con la HU-038 (#134)

Los mensajes de cada acción rechazada son de la HU-038, que va después de esta y antes de prender el cobro. Acá quedan
solo los de P3: la franja fija y los 10 usos de `withReauth` (§6.4). No se toca ningún otro mensaje de rechazo: PDF,
planes, plantillas, consultas, conectar cuentas, acciones con "Deshacer" ni portal.

---

## 1. Resumen funcional

Al completar el registro, la misma transacción crea una prueba de 30 × 24 h para el consultorio
(`TenantTrial`), sin tarjeta y sin tocar Mercado Pago. Mientras dura, se usa todo; al vencer, con el cobro
prendido, el consultorio pasa a la solo lectura de la HU-030. Los consultorios que ya existían quedan
marcados como exentos. Si la titular carga la tarjeta antes, el checkout pide a MP un `free_trial` en
**días enteros redondeado para arriba**: el primer cobro nunca es anterior al fin de la prueba y, a lo
sumo, se corre un día, con acceso. El mismo mecanismo corre el primer cobro de quien canceló con días pagos y vuelve a
suscribirse (D11). Con el cobro global apagado no se corta a nadie y, cuando se prende, tampoco
antes de 72 horas.

### 1.1 Decisiones de diseño

| # | Decisión | Motivo |
|---|---|---|
| N1 | Tabla `TenantTrial` (una fila por consultorio, `usedByUserId` único), no columnas sueltas en `Tenant`. | La base garantiza D9: una por consultorio (PK) y una por cuenta de Google (único). |
| N2 | Quien ya usó su prueba también recibe fila, con `endsAt = startedAt` y `usedByUserId = null`. | "Mismo estado que una prueba vencida" sin un caso aparte; D3 y D7 funcionan igual. |
| N3 | Exento = `Tenant.billingExemptAt` no nulo y ninguna cobertura verificada en su historia (P2). Un consultorio sin fila ni marca (alta a medias, fixtures) se comporta **como hoy en la HU-030**. | La exención no se deduce de "no tiene suscripción". |
| N4 | La habilitación del cobro es un dato de la base (`SubscriptionBillingSwitch`). **La escribe solo el bot**; la política de licencia lee solo la base, nunca la variable. | Un único escritor y un único lector: web y bot no pueden discrepar (§4.4). |
| N5 | El primer cobro se corre con `free_trial`. La suscripción se guarda como una prueba de MP común (`trialGranted`, `trialLength = N`, `DAYS`) más `firstChargeNotBefore`: el fin de lo que el consultorio ya tenía. Una fila con esa marca es **alineada**. | Un solo mecanismo para D4 y D11. Esta HU no toca `trial_mismatch`, `resolveTrialEnd`, el estado `TRIALING` ni el cálculo del período pagado. |
| N6 | Un checkout alineado no se recrea mientras ese fin no llegue ni cambie: MP cuenta desde la **creación** (S9), así que la fecha no se mueve. | "Retomar un checkout viejo". Reemplaza a la regla de 1 hora de DP1 solo para estos. |
| N7 | Los días de prueba de un plan se dan **solo** con una oferta `allowTrial` sin usar. | D6 vale aunque el plan de 7 días siga activo; no depende del orden del deploy. |
| N8 | Sin cambios en los puntos de corte de la HU-030 ni en sus excepciones para la titular suspendida: panel, portal, bot, outbox y crons ya consultan `getTenantAccess`. | Alcanza con cambiar lo que devuelve. |
| N9 | El margen de 24 h y la gracia de 48 h (D5) son los de la HU-030, con sus constantes. | Una sola regla para el primer cobro y las renovaciones. |
| N10 | `trialGranted` no se renombra: quiere decir "se pidió `free_trial`", no "tuvo una prueba". Fue una prueba de verdad solo si `firstChargeNotBefore` es nulo. | Existe desde la HU-029 y renombrarla rompería al binario viejo durante el deploy. Con ese filtro, una alineada no cuenta como prueba usada (D9) ni gasta una oferta. |
| N11 | El fin que se usa (`entitledUntil`, §4.4) nunca sale de una alineada. | Cancelar y volver muchas veces no acumula el día de redondeo (D11). |
| N12 | El acceso, la fecha del aviso de suspensión y "hasta cuándo puede operar" salen de la misma cuenta (`tenantAccessEndsAt`, §4.2). | El aviso, la pantalla y el acceso no pueden decir cosas distintas. |
| N13 | Una alineada cancelada cubre hasta lo que ya tenía o hasta la baja, lo que llegue después, sin pasar de su primer cobro: `min(F, max(firstChargeNotBefore, canceledAt))`. | La suspensión empieza siempre en el instante en que dejó de operar, y su fecha no se mueve (defecto a, §4.4). |
| N14 | Un mes que se devuelve cuando ya había terminado cuenta como usado, también por un contracargo. | No quita un acceso que ya pasó, no manda otro aviso de suspensión y no hace pasar por "prueba terminada" a quien pagó una vez (defecto a, §4.4). |

---

## 2. Workspaces afectados

| Workspace | ¿Cambia? | Qué |
|---|---|---|
| `packages/core` | **Sí** | `numa-trial.ts` (nuevo), política de licencia, avisos, elegibilidad de promociones, textos. |
| `packages/db` | **Sí** | Migración, `tenantTrial.ts` (nuevo), registro, `subscriptions.ts`, avisos, `trial-extend`, probes. |
| `apps/web` | **Sí** | Puerta del panel, `/inicio`, franja, pantalla Suscripción, mensaje de solo lectura. |
| `apps/bot` | **Sí, mínimo** | Registrar la habilitación del cobro al arrancar y cada 2 minutos. La conversación no cambia. |

Variables nuevas: ninguna.

---

## 3. Esquema

Una sola migración, `<timestamp>_numa_trials`, inmediatamente después de `20261206002029_tenant_license_notices`, que
es la última de `develop`. El timestamp lo pone `--create-only` y tiene que ser mayor.

### 3.1 Prisma

```prisma
model Tenant {
  // … existente
  /// HU-036: consultorio con el registro completo antes de publicar la prueba. Vale hasta su primera cobertura (P2).
  billingExemptAt        DateTime?
  trial                  TenantTrial?
  licenseNoticeDeliveries TenantLicenseNoticeDelivery[]
}

model User {
  // … existente
  numaTrial        TenantTrial?
  trialExtensions  TenantTrialExtension[]
}

/// HU-036: prueba propia de Numa (30 × 24 h desde que se completa el registro). Nunca se crea en MP.
model TenantTrial {
  tenantId     String   @id
  tenant       Tenant   @relation(fields: [tenantId], references: [id], onDelete: Restrict)
  /// Titular que gastó su única prueba acá (D9). null = ya la había usado: endsAt = startedAt.
  usedByUserId String?  @unique
  usedBy       User?    @relation(fields: [usedByUserId], references: [id], onDelete: Restrict)
  startedAt    DateTime
  /// Solo lo cambia una extensión (D7). Suscribirse, cancelar o prender el cobro no lo tocan.
  endsAt       DateTime
  extensions   TenantTrialExtension[]
}

/// HU-036 (D7): auditoría de extensiones. Solo se inserta.
model TenantTrialExtension {
  id             String      @id @default(cuid())
  tenantId       String
  trial          TenantTrial @relation(fields: [tenantId], references: [tenantId], onDelete: Restrict)
  previousEndsAt DateTime
  newEndsAt      DateTime
  /// Operador de Arzium (PlatformOperator activo al extender).
  actorUserId    String
  actor          User        @relation(fields: [actorUserId], references: [id], onDelete: Restrict)
  reason         String      @db.VarChar(200)
  createdAt      DateTime    @default(now())

  @@index([tenantId, createdAt])
  @@index([actorUserId])
}

/// HU-036 (D3): última habilitación del cobro por modo. La escribe solo el bot.
model SubscriptionBillingSwitch {
  mode      BillingMode @id
  /// null = cobro apagado.
  enabledAt DateTime?
}

model TenantSubscription {
  // … existente
  /// HU-036 (D4, D11): fin de lo que el consultorio ya tenía (prueba o días pagos) al pedir el checkout. MP no puede
  /// cobrar antes. null = el primer cobro no se corrió. trialGranted solo dice que se pidió free_trial.
  firstChargeNotBefore DateTime?
}

model SubscriptionCharge {
  // … existente
  /// HU-036 (defecto b): la fecha de débito más temprana que se conocía del cobro al ver su primer rechazo. Después no
  /// cambia, aunque un reintento corra debitDate. null = sin rechazo, o rechazado antes de esta HU.
  rejectedDebitDate DateTime?
}

model TenantLicenseNoticeDelivery {
  // … existente, salvo:
  tenant         Tenant              @relation(fields: [tenantId], references: [id], onDelete: Restrict)
  /// HU-036: null = aviso de la prueba de Numa, sin suscripción.
  subscriptionId String?
  subscription   TenantSubscription? @relation(fields: [subscriptionId, tenantId], references: [id, tenantId], onDelete: Cascade)
}
```

`onDelete: Restrict` en `usedBy` es intencional: `forget-pending` no puede borrar a quien ya usó la prueba, porque esa
persona podría empezar otra. C9 le da un motivo claro (§4.8).

### 3.2 SQL (generar con `--create-only`, comparar y agregar CHECK y backfill)

Comparado con la salida de `prisma migrate diff` entre el schema de `1008e68` y el de §3.1 (sin base): coincide, salvo
los CHECK y el backfill, que van a mano.

```sql
ALTER TABLE "Tenant" ADD COLUMN "billingExemptAt" TIMESTAMP(3);
ALTER TABLE "TenantSubscription" ADD COLUMN "firstChargeNotBefore" TIMESTAMP(3);
ALTER TABLE "SubscriptionCharge" ADD COLUMN "rejectedDebitDate" TIMESTAMP(3);
ALTER TABLE "TenantLicenseNoticeDelivery" ALTER COLUMN "subscriptionId" DROP NOT NULL;

CREATE TABLE "TenantTrial" (
    "tenantId" TEXT NOT NULL,
    "usedByUserId" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TenantTrial_pkey" PRIMARY KEY ("tenantId")
);
CREATE TABLE "TenantTrialExtension" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "previousEndsAt" TIMESTAMP(3) NOT NULL,
    "newEndsAt" TIMESTAMP(3) NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "reason" VARCHAR(200) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TenantTrialExtension_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "SubscriptionBillingSwitch" (
    "mode" "BillingMode" NOT NULL,
    "enabledAt" TIMESTAMP(3),
    CONSTRAINT "SubscriptionBillingSwitch_pkey" PRIMARY KEY ("mode")
);

CREATE UNIQUE INDEX "TenantTrial_usedByUserId_key" ON "TenantTrial"("usedByUserId");
CREATE INDEX "TenantTrialExtension_tenantId_createdAt_idx" ON "TenantTrialExtension"("tenantId", "createdAt");
CREATE INDEX "TenantTrialExtension_actorUserId_idx" ON "TenantTrialExtension"("actorUserId");

ALTER TABLE "TenantTrial" ADD CONSTRAINT "TenantTrial_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TenantTrial" ADD CONSTRAINT "TenantTrial_usedByUserId_fkey" FOREIGN KEY ("usedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TenantTrialExtension" ADD CONSTRAINT "TenantTrialExtension_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "TenantTrial"("tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TenantTrialExtension" ADD CONSTRAINT "TenantTrialExtension_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TenantLicenseNoticeDelivery" ADD CONSTRAINT "TenantLicenseNoticeDelivery_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A mano: Prisma no modela CHECK.
ALTER TABLE "TenantTrial" ADD CONSTRAINT "TenantTrial_window" CHECK ("endsAt" >= "startedAt");
ALTER TABLE "TenantTrialExtension"
  ADD CONSTRAINT "TenantTrialExtension_forward" CHECK ("newEndsAt" > "previousEndsAt"),
  ADD CONSTRAINT "TenantTrialExtension_reason" CHECK (char_length(btrim("reason")) >= 3);
ALTER TABLE "TenantSubscription" ADD CONSTRAINT "TenantSubscription_deferred_charge_days" CHECK (
  "firstChargeNotBefore" IS NULL OR ("trialGranted" AND "trialUnit" = 'DAYS' AND "trialLength" IS NOT NULL));

-- Backfill: registro completo = tiene agenda principal (misma regla que loadOnboardedClinic).
UPDATE "Tenant" t SET "billingExemptAt" = CURRENT_TIMESTAMP
 WHERE t."id" = 'legacy-tenant'
    OR EXISTS (SELECT 1 FROM "Agenda" a WHERE a."tenantId" = t."id" AND a."isPrimary");
```

- Los registros a medias no tienen agenda principal: no quedan exentos y empiezan la prueba al terminar.
- Ninguna columna `NOT NULL` nueva en tablas con filas. `SubscriptionBillingSwitch` nace vacía = apagado.
- La migración **no toca planes** (§4.6).
- El backfill cambia filas de `Tenant`: la huella de `test-tenant-subscriptions.sh:87`, que compara esa tabla antes y
  después de migrar, tiene que ignorar `billingExemptAt` (C1).

### 3.3 Binario viejo entre `migrate` y `up -d`, y rollback

- Todo es aditivo o relaja un `NOT NULL`; el cliente Prisma viejo no lee las columnas nuevas.
- **Único hueco:** si en esa ventana el binario viejo completa un registro, el consultorio queda sin fila y
  sin marca. No se bloquea nada (N3), pero no tiene contador. Se detecta con la consulta 1 de §9 (tiene que
  dar 0 filas). Por eso se publica con el alta pública y el cobro apagados.
- **Rollback solo de código:** primero apagar el cobro (con él prendido, la HU-030 cierra el panel a los
  consultorios en prueba). Tablas y columnas quedan sin uso. Las suscripciones alineadas siguen siendo
  pruebas de MP válidas. El binario de la HU-030 no pide avisos de consultorios sin suscripción, así que no
  lee las filas con `subscriptionId` nulo.
- **Rollback de la base:** con el `pg_dump` del deploy, junto con el código. No hay `DROP` a mano: borraría
  quién usó la prueba.

---

## 4. Contrato compartido

### 4.1 `packages/core/src/numa-trial.ts` (nuevo, puro)

Importa de `tenant-license.ts`, nunca al revés.

```ts
export const NUMA_TRIAL_MS = 30 * 24 * 3_600_000;        // D2
export const NUMA_TRIAL_MAX_REMAINING_DAYS = 90;         // tope de una extensión (= tope de un plan)

/** ceil((until - now) / 24 h), mínimo 1; null si no hay fin o ya pasó. 12,5 días → 13. */
export function freeDaysUntil(until: Date | null, now: Date): number | null;

/** now + freeDaysUntil × 24 h: primer cobro si se suscribe ahora. null = se cobra al autorizar. */
export function deferredChargeAt(until: Date | null, now: Date): Date | null;

export type NumaTrialStage =
  | { kind: "none" }
  | { kind: "running"; endsAt: Date; daysLeft: number; urgent: boolean }
  | { kind: "card_ready"; endsAt: Date; firstChargeAt: Date }
  | { kind: "confirming_charge" }
  | { kind: "charge_rejected"; endsAt: Date }
  | { kind: "deadline"; trialEndsAt: Date; trialOver: boolean; endsAt: Date }
  | { kind: "ended"; endsAt: Date; alreadyUsed: boolean };

/** Una sola lectura para franja, pantalla y emails. */
export function resolveNumaTrialStage(facts: TenantLicenseFacts | null, own: OwnAccessFacts, at: Date): NumaTrialStage;

export const NUMA_TRIAL_TEXT; // textos exactos de la HU §4, sin variantes
```

`resolveNumaTrialStage`, en este orden (`F`, `T` y `L`, como en §4.2):

1. Exento → `none`.
2. Con la tarjeta cargada y sin rechazo; vale también para una promoción sin prueba de Numa (D10):
   - `TRIALING` y `at < F` → `card_ready` (`endsAt` = `T`; si ya pasó o no hay, `F`);
   - `TRIALING` después de `F` y todavía puede operar → `confirming_charge`;
   - autorizada sin prueba y con el primer cobro sin verificar: si puede operar, o en las 24 h siguientes a la
     autorización aunque esté en solo lectura (defecto a) → `confirming_charge`.
3. Cobro apagado: `at < T` → `running` con `urgent: false`; si no → `none`.
4. Primer cobro rechazado (`own.firstChargeRejectedAt`, o `PAST_DUE` sin `paidUntil` ni `coverageRevokedAt`): si puede
   operar → `charge_rejected` (`endsAt` = `tenantAccessEndsAt`); si no → `none`: rigen los avisos de §4.7.
5. Sin prueba de Numa, o ya pagó (`paidUntil`, `coverageRevokedAt` o `ACTIVE`) → `none`: rige la HU-030.
6. `L` posterior a `T` y `at < L` → `deadline`.
7. `at < T` → `running`, `urgent` si faltan 72 h o menos.
8. Con la licencia en `trial_ended` → `ended` (`alreadyUsed` = `endsAt` igual a `startedAt`); si no → `none`.

### 4.2 Política de licencia (`packages/core/src/tenant-license.ts:83`)

```ts
export const BILLING_ENABLED_GRACE_MS = 72 * 3_600_000;  // D3

/** Lo que Numa sabe del consultorio además de su suscripción. */
export type OwnAccessFacts = {
  /** Marca de exento Y nunca tuvo cobertura verificada de una suscripción (P2). */
  exempt: boolean;
  /** Última habilitación del cobro. null = apagado: no se corta a nadie (P6). Va siempre, haya prueba o no. */
  billingEnabledAt: Date | null;
  trial: null | { startedAt: Date; endsAt: Date };
  /** Autorización de la suscripción abierta que espera su primer cobro sin tener prueba. null = no hay. */
  firstChargePendingSince: Date | null;
  /** C3. Primer rechazo verificado del primer cobro de la suscripción abierta, si no dio las 48 h (P5, P10). null = no hay. */
  firstChargeRejectedAt: Date | null;
};
/** Cobro prendido hace mucho (new Date(0)) y el resto vacío: rige la HU-030. */
export const NO_OWN_ACCESS: OwnAccessFacts;

/** L = max(trial.endsAt, billingEnabledAt + 72 h); sin prueba de Numa, solo lo segundo. null = apagado: sin límite. */
export function numaAccessDeadline(own: OwnAccessFacts): Date | null;

export type TenantLicense =
  | { mode: "full"; reason: "not_enrolled" | "exempt" | "billing_off" }
  | { mode: "full"; reason: "trial" | "paid" | "confirming" | "grace" | "numa_trial" | "billing_deadline"; endsAt: Date }
  | { mode: "read_only"; reason: "suspended" | "trial_ended" };

export function resolveTenantLicense(
  facts: TenantLicenseFacts | null, at: Date, own: OwnAccessFacts = NO_OWN_ACCESS,
): TenantLicense;
/** Hasta cuándo puede operar si no entra otro cobro. null = sin límite. */
export function tenantAccessEndsAt(
  facts: TenantLicenseFacts | null, at: Date, own: OwnAccessFacts = NO_OWN_ACCESS,
): Date | null;
/** Comienzo de la suspensión actual: identifica su aviso. null si puede operar. */
export function tenantSuspendedAt(
  facts: TenantLicenseFacts | null, at: Date, own: OwnAccessFacts = NO_OWN_ACCESS,
): Date | null;
/** El primer cobro todavía puede llegar: menos de CHARGE_CONFIRMATION_MARGIN_MS desde la autorización (P8). */
export function isAwaitingFirstCharge(own: OwnAccessFacts, at: Date): boolean;
```

Con `own` por defecto rige la HU-030 sin diferencias: sus 22 tests pasan sin editarlos. `endsAt` existe en todo acceso
con fin: el bot lo usa para cortar a mitad de envío (`apps/bot/src/workers.ts:112`). `not_enrolled` es la fila 9 y no
la primera salida: arriba, una prueba sin tarjeta nunca vencería.

**`firstChargeRejectedAt` se suma en C3** a lo que ya está escrito. `facts` muestra la suscripción que regía cuando
terminó la cobertura; si después autorizó otra, esa solo se ve en `own`:

| Suscripción abierta y autorizada con la cobertura ya terminada | `firstChargePendingSince` | `firstChargeRejectedAt` |
|---|---|---|
| No hay | nulo | nulo |
| Espera su primer cobro | la autorización | nulo |
| Se lo rechazaron | nulo | el primer rechazo verificado |

Nunca van las dos. Qué cambia del código de C2, todo en C3:

- `tenant-license.ts:29-36`: el campo en el tipo y `firstChargeRejectedAt: null` en `NO_OWN_ACCESS`.
- `tenant-license.ts:101`: `leftWithoutPaying` exige además `!own.firstChargeRejectedAt`. Sin eso, quien canceló,
  volvió y tuvo un rechazo lee `trial_ended` ("Suscribite") con una suscripción abierta.
- `numa-trial.ts:59`: `if (own.firstChargeRejectedAt || (facts?.status === "PAST_DUE" && !paid))`.
- `tenant-license.ts:24`: el comentario de `exempt`, como arriba. Se borra la fila "exempt again after the refund of its
  only payment" de `tenant-license.test.ts:186`: contradice P2, y ese caso ahora se prueba con el lector.
- Tests: una fila en `tenant-license.test.ts` (canceló una alineada, volvió y se rechazó → `suspended`) y dos en
  `numa-trial.test.ts` (dentro de las 72 h → `charge_rejected`; en solo lectura → `none`). En las historias generadas,
  el campo en `randomClinic` y, en la tabla, `another` = la más temprana de las dos fechas.

**Tabla de verdad.** `P` = `paidUntil`; `F` = `trialEndsAt`, los dos según §4.4; `T` = fin de la prueba de Numa; `E` =
habilitación del cobro; `L` = max(`T`, `E` + 72 h) o, sin prueba de Numa, `E` + 72 h. Gana la **primera** fila que se
cumple, salvo entre 6, 7 y 8: ahí gana la que termina más tarde. Todos los finales son excluidos (`at < fin`). Esta HU
agrega las filas 2, 4, 5, 6 y 10.

| # | Condición | Resultado | `endsAt` |
|---|---|---|---|
| 1 | `at < P`, con cualquier estado (también cancelada o con otro checkout) | `full` · `paid` | `P` |
| 2 | Exento: tiene la marca y nunca tuvo cobertura verificada (P2) | `full` · `exempt` | — |
| 3 | `at < F`, también con una promoción cancelada | `full` · `trial` | `F` |
| 4 | `at < T` | `full` · `numa_trial` | `T` |
| 5 | El cobro está apagado, para cualquier consultorio (P6) | `full` · `billing_off` | — |
| 6 | `at < L` | `full` · `billing_deadline` | `L` |
| 7 | Menos de 24 h después de `F` o `P`: autorizada antes de ese fin, sin baja, sin rechazo verificado y sin una devolución total que lo haya cortado | `full` · `confirming` | `F` o `P` + 24 h |
| 8 | Menos de 48 h después del primer rechazo verificado de un cobro que seguía a `F` o `P` (P5), sin baja | `full` · `grace` | rechazo + 48 h |
| 9 | Sin una suscripción autorizada (`enrolled: false`) y sin prueba de Numa | `full` · `not_enrolled` | — |
| 10 | Prueba de Numa y nunca se suscribió, o canceló sin haber pagado, y no tiene otra abierta y autorizada | `read_only` · `trial_ended` | — |
| 11 | El resto | `read_only` · `suspended` | — |

Casos que salen de la tabla (todos con test):

| Caso | Filas | Resultado |
|---|---|---|
| Prueba vencida sin tarjeta (`enrolled: false`) | 10 | `trial_ended`, no `not_enrolled`. |
| Checkout abierto o abandonado durante la prueba | 4 | No cuenta: sigue en prueba. |
| Alineada y cancelada antes de `F` | 3 o 4, 6, 10 | Acceso hasta `T` (o `L`); el día de redondeo no se conserva. |
| Alineada, cancelada y con otro checkout sin autorizar | 3 o 4, 6, 10 | Igual: sin margen de 24 h, porque no hay ningún cobro en camino. |
| Primer cobro sin verificar después de `F` | 7 | Margen de 24 h. Sin noticias al vencer, `suspended`. |
| Primer cobro rechazado después de `F` | 8 (6 si `L` es posterior), después 11 | 48 h desde el primer rechazo verificado, aunque se verifique con el margen ya vencido o un reintento corra el débito (b). |
| Cancela dentro de esas 48 h | 6 o 10 | Cancelar no da gracia (HU-030): solo lectura en el acto, salvo que siga `L`. |
| Autorizada con la prueba vencida, cobro sin verificar | 6 u 11 | Solo lectura, salvo que siga vigente `L`. Sin aviso de suspensión en las primeras 24 h (a). |
| Autorizada con la prueba vencida y cobro rechazado | 6 u 11 | Sin gracia: no seguía a una prueba ni a un período pagado (P5). `suspended`, también si antes había cancelado otra (`firstChargeRejectedAt`). |
| Pago devuelto por completo, con la suscripción activa | 11 | Solo lectura desde la devolución, sin margen (HU-030). También si antes era exento: ese pago terminó la exención (P2). |
| Pagó después de la prueba, canceló, el mes terminó y se lo devuelven o contracargan | 11 | Sigue `suspended`, con la misma fecha. No pasa a `trial_ended`: pagó una vez (N14). |
| Cobro verificado antes que su autorización (`enrolled: false` con `paidUntil`) | 1 | `paid`, y no `not_enrolled` como en la HU-030. Es a propósito: los dos son acceso completo. |
| Exento con autorización y cobro pendiente o rechazado | 2 | Sigue exento hasta la primera cobertura verificada (P2), aunque ya sea `enrolled`. |
| Pagó, canceló y se quedó sin cobertura, también si antes era exento | 5, 6 y después 11 | Con el cobro apagado opera (P6). Al prenderlo, 72 h y después la regla de la HU-030. |
| Canceló con días pagos y volvió a suscribirse (D11) | 1, 7 y 8, después 11 | Como una renovación: sin corte hasta `F`, 24 h de margen y 48 h si se rechaza. |
| La misma, cancelada otra vez antes de `F` | 1, después 11 | Acceso hasta `P`; el día de redondeo no se conserva. |
| La misma, con el pago de esos días devuelto | 11 | `F` deja de contar (§4.4). |
| Cobro apagado y prendido de nuevo | 5 → 6 | `E` cambia; otras 72 h, para todos. |

**Fecha de la suspensión (defecto a).** `tenantAccessEndsAt` es el más tardío entre `L` y `resolveAccessEnd`;
`tenantSuspendedAt`, el más tardío entre eso y `coverageRevokedAt`. Para quien nunca tuvo prueba, cobertura ni exención
es el más tardío entre `L` y su primera autorización; después de esta HU no debería haber ninguno (consulta 1 de §9).
**La fecha es siempre el instante en que dejó de operar, y no cambia mientras dure la suspensión:**

| Recorrido, con el cobro prendido | Avisos de suspensión |
|---|---|
| Vence la prueba, autoriza y el cobro se verifica en una hora | 1, el del vencimiento |
| Vence la prueba, autoriza y cancela tres veces, o el cobro no llega nunca | 1, el mismo |
| Autoriza una hora antes de `L` y el cobro se verifica dos horas después | 0 |
| Igual, pero el cobro no llega nunca | 1, a las 24 h de autorizar |
| Primer cobro rechazado, vence la gracia, cancela y autoriza otra | 1, el del fin de la gracia |
| Devolución total, cancela, vuelve y paga | 1, el de la devolución |

C2 los prueba con hechos armados a mano. C3 y C4 los repiten con el lector y las funciones reales (§8.1).

### 4.3 `packages/db/domain/tenantTrial.ts` (nuevo) y registro

```ts
type Db = Pick<Prisma.TransactionClient, "tenantTrial" | "tenantSubscription">;

/** Prueba usada por el consultorio o la persona: TenantTrial, o MP con trialGranted y authorizedAt, sin las
 *  alineadas (N10). Sin `mode` mira los dos. Reemplaza a priorTrialUsed (subscriptions.ts:330). */
export async function hasUsedTrial(db: Db, who: { userId: string; tenantId?: string; mode?: BillingMode }): Promise<boolean>;

/** Dentro de la transacción del registro. Idempotente por PK. */
export async function startTenantTrial(tx: Prisma.TransactionClient, input: { tenantId: string; userId: string; now: Date }): Promise<void>;

/** Para la puerta del panel: exento o con fila de prueba (vigente o vencida). */
export async function hasOwnPanelAccess(tenantId: string): Promise<boolean>;
```

`provisionOnboardedClinic(input, now = new Date())` (`tenantOnboardingProvisioning.ts:10`): después de crear la
agenda (`:57-60`), en la misma transacción, llama a `startTenantTrial`. No hace falta otro lock: la función ya
toma `FOR UPDATE` sobre `User` (`:18-21`), que serializa dos registros de la misma persona, y sobre el
consultorio (`:26-30`). El reintento sale por `existing` (`:38-42`) sin tocar la prueba. Si falla la prueba,
se revierte el registro entero.

`tenantTrial.ts` no importa `subscriptions.ts` (evita el ciclo).

### 4.4 Hechos de licencia y habilitación del cobro (`packages/db/domain/subscriptions.ts`)

Es de **C3**, salvo lo marcado **C4** o **C8**. Lo de C3 y C4 se armó entero en una copia sobre `0f4bece`: `typecheck`
limpio en los cuatro workspaces y toda la suite en verde con los cambios de tests de §7.

```ts
export type TenantLicenseRecord = {
  subscription: (TenantLicenseFacts & { id: string }) | null; // lo que hoy devuelve readTenantLicenseFacts
  own: OwnAccessFacts;
  /** C4. Fin de lo que puede usar sin pagar otra vez (D4, D11). Puede ser pasado. null = nunca tuvo nada. */
  entitledUntil: Date | null;
};
export async function readTenantLicenseFacts(
  tenantId: string, mode = tenantLicenseMode(), db: Tx = prisma,
): Promise<TenantLicenseRecord>;                                                                          // :1634
/** Pasa a resolveTenantLicense(subscription, at, own). Misma firma. */
export async function getTenantAccess(tenantId: string, at: Date, db: Tx = prisma): Promise<TenantLicense>; // :1666

/** Solo el bot. Escribe si el estado cambió; `enabledAt` no se mueve en un reinicio. */
export async function syncSubscriptionBillingSwitch(deps?: SubscriptionDeps): Promise<"enabled" | "disabled" | "unchanged">;
```

**Lecturas de `readTenantLicenseFacts`.** Una detrás de otra y todas con el `db` recibido: el bot pasa su transacción
(`apps/bot/src/workers.ts:111`). Sin locks. Una falla se propaga: no se interpreta como exento ni como vencido.

1. `tenantSubscription.findMany`, la de hoy (`:1635-1641`). **C4:** suma `firstChargeNotBefore` al `select`.
2. `tenant.findUnique({ where: { id: tenantId }, select: { billingExemptAt: true, trial: { select: { startedAt: true, endsAt: true } } } })`.
   Sin fila: ni exento ni con prueba.
3. `subscriptionBillingSwitch.findUnique({ where: { mode }, select: { enabledAt: true } })`.
4. Las devoluciones, la de hoy (`:1654-1657`), si hay alguna autorizada. Pasa a leerse antes de calcular la cobertura.
5. Solo si la abierta está en `PAST_DUE` y sin `renewalRejectedAt`:
   `subscriptionCharge.findMany({ where: { subscriptionId: abierta.id }, select: { approvedAt: true, firstVerifiedRejectedAt: true } })`.

**`subscription`** es nulo solo si no hay ninguna fila. Se arma como hoy (`:1642-1661`), con dos cambios para que la
fecha de la suspensión no se mueva:

- `paidUntil`: lo más tardío entre el de las filas y el `periodEnd` de los cobros con `refundedAt >= periodEnd` (N14).
  Sin eso, devolver un mes viejo correría la fecha, mandaría otro aviso y, si canceló, pasaría de `suspended` a
  `trial_ended`. `coverageRevokedAt` sigue mirando `refundedAt < periodEnd`.
- `authorizedAt`: si no hay ninguna cobertura, el de la **primera** autorizada, no el de la última. Solo lo usa la
  fecha de quien nunca tuvo prueba ni exención.

**`own`:**

- `exempt`: `billingExemptAt` no nulo y nunca tuvo cobertura verificada: ninguna fila con `paidUntil` ni con
  `trialEndsAt` (**C4:** sin contar el de las alineadas), y ningún cobro en la lectura 4. Termina para siempre con la
  primera (P2): una devolución o un contracargo no la recuperan.
- `billingEnabledAt`: el de la lectura 3, o nulo. Va siempre, haya prueba o no (P6).
- `trial`: el de la lectura 2.
- `firstChargePendingSince`: `authorizedAt` de la autorizada en `PENDING`, o en `TRIALING` sin `trialEndsAt` (autorizó
  tarde, §4.5).
- `firstChargeRejectedAt`: con la lectura 5, el menor `firstVerifiedRejectedAt`, si ningún cobro tiene `approvedAt`;
  si no, nulo. No se mueve: la columna se escribe una vez por cobro (`:1302-1311`), y un reintento que llegue como
  otro cobro es posterior.

**`applyRejectionGrace` (`:1386`) usa la misma cobertura.** `covered` (`:1390-1394`) se reemplaza por
`readTenantLicenseFacts(row.tenantId, row.mode, tx)` y `coverageEnd` = lo más tardío entre su `paidUntil` y su
`trialEndsAt`. Si cada una usara la suya, un reintento posterior a una devolución vieja quitaría una gracia ya dada y
movería la fecha.

**C4 · `entitledUntil`:** lo más tardío entre el fin de la prueba de Numa y el `trialEndsAt` de las **no alineadas**
(por ejemplo, una promoción cancelada). C8 suma `paidUntil`. Las 72 h de D3 no cuentan: extienden el acceso, no lo
gratis.

**C4 · Hasta cuándo cubre una alineada.** `deferredCoverageEnd(row)` reemplaza su `trialEndsAt` al calcular la cobertura
(`:1646`). `F` = su `trialEndsAt`; `B` = su `firstChargeNotBefore`.

| Alineada | Cubre hasta |
|---|---|
| Sin autorizar, o autorizada tarde | Nada: `trialEndsAt` es nulo. |
| Autorizada y sin cancelar | `F` |
| Cancelada | `min(F, max(B, canceledAt))` |
| **C8:** se devolvió el pago que la respaldaba (`B` posterior a `entitledUntil`) | Nada. Para volver antes de ese cobro tiene que cancelarla y suscribirse de nuevo. |

| Cuándo cancela | La suspensión empieza en (o en `L`, si es posterior) |
|---|---|
| Hasta `B`, inclusive | `B`: conserva lo que ya tenía |
| Después de `B` y antes de `F` + 24 h | La baja: el día de redondeo y el margen no se conservan |
| Desde `F` + 24 h, con el cobro sin verificar | `F` + 24 h, la que ya se avisó |
| Rechazada: en la gracia, o después | La baja, o rechazo + 48 h, la que ya se avisó |

Con `B` a secas, cancelar desde `F` + 24 h llevaba la fecha hasta un día para atrás y mandaba otro aviso. Con "nada"
pasaría lo mismo al autorizar otra: dejaría de ser la suscripción de referencia (`inForce`, `:1650-1651`).

Verificado en la copia, con el lector y la política reales: 88 bajas (en cada límite y 1 ms antes y después, con y sin
rechazo, con y sin `L` posterior), cada una seguida de otra alta rechazada, y 12.000 historias al azar en cada corte,
de consultorios con prueba, sin ella, exentos y con la prueba ya usada. **Límite hasta C8**, heredado de la HU-030: a
quien se suscribe con días pagos se le cobra en el acto; si ese cobro se rechaza y además se devuelve el período
anterior, la fecha puede correrse. Con C8 no quedó ninguna. En ningún corte, quien pagó una vez leyó `trial_ended` ni
volvió a ser exento.

**C8 · Días pagos (D11).** La alineada al fin de días pagos (su `B` no coincide con el fin de ninguna prueba) aporta
esa cobertura a `paidUntil`, no a `trialEndsAt`, y se informa como `ACTIVE`; la base guarda `TRIALING`. Con eso, la
política, los avisos y la pantalla la tratan como una renovación sin código propio.

**Interruptor (`syncSubscriptionBillingSwitch`).** `mode = tenantLicenseMode()`; prendido =
`billingConfig(deps?.env ?? process.env).status === "enabled"`: mal configurado cuenta como apagado; hora =
`deps?.now?.() ?? new Date()`. Sin transacción ni lock:

- Prendido: `createMany({ data: [{ mode, enabledAt }], skipDuplicates: true })` y, si no insertó,
  `updateMany({ where: { mode, enabledAt: null }, data: { enabledAt } })`. Si alguna escribió, `"enabled"`.
- Apagado: `updateMany({ where: { mode, enabledAt: { not: null } }, data: { enabledAt: null } })` → `"disabled"`.
- Sin cambios, `"unchanged"`. Un reinicio o dos corridas a la vez no mueven la hora.

**Modo.** La licencia y el interruptor usan `tenantLicenseMode()` (`:1618`), que sale de `NODE_ENV`, no de la base ni de
`ARZIUM_MERCADOPAGO_MODE`. No pueden discrepar: `resolveSubscriptionBillingConfig` solo acepta `live` con
`NODE_ENV=production` y `sandbox` sin él (`subscription-billing.ts:28-33`), y las dos imágenes lo fijan
(`apps/bot/Dockerfile:4`, `apps/web/Dockerfile:26`).

**Por qué no hay carrera entre web y bot.** La variable `ARZIUM_SUBSCRIPTIONS_ENABLED` la leen los dos procesos, pero
solo el bot la traduce a la base y la licencia consulta solo la base:

- Hasta que el bot lo registra, el cobro cuenta como apagado: nadie se corta antes de tiempo.
- El instante de D3 es el del registro (arranque del bot, con reintento cada 2 minutos).
- **Límite aceptado:** apagar y prender sin que el bot arranque en el medio no cuenta como un ciclo. La
  variable se cambia siempre con `docker compose up -d` de web y bot (§9).

`getTenantSubscriptionGate` (`:1673`) y la pantalla siguen usando la variable: deciden si se puede **pagar**,
no si se puede **usar**.

### 4.5 Checkout y sincronización (`packages/db/domain/subscriptions.ts`)

Es de **C4**, salvo lo marcado. `free_trial` verificado en sandbox (`docs/mp-suscripciones-sandbox.md`):

| Valor | Qué se vio |
|---|---|
| `7 days` | Creación, lectura y autorización; `next_payment_date` = creación + 7 días (S1, S9, S15). |
| `1 months` | Solo creación y lectura, `first_invoice_offset: 30` (S1, S16). |
| Otros (1, 13, 30 días…) | **No hay resultado registrado.** El paso 8 preveía `1 days`, pero el informe no trae evidencia. |

Tampoco se vio nunca un primer cobro **después** de una prueba. El usuario decidió no correr más sandbox:
se aceptan los enteros por la misma forma (`frequency` entero + `days`), con las defensas de abajo y la
revisión del primer caso real (§9).

Lo que sigue vale igual para la prueba (D4) y para los días pagos (D11): cambia solo de dónde sale `entitledUntil`.

**Funciones nuevas, privadas:**

```ts
/** entitledUntil si es futuro. null = si se suscribe ahora, se cobra al autorizar. */
async function remainingAccess(tenantId: string, mode: BillingMode, now: Date): Promise<Date | null>;
/** Ya pidió un checkout (checkoutUrl o firstChargeNotBefore) y es para otra fecha que la que corresponde ahora. */
function asksForAnotherDate(row: Pick<Row, "checkoutUrl" | "firstChargeNotBefore">, notBefore: Date | null): boolean;
/** MP informa el primer cobro más de 60 s antes de firstChargeNotBefore (relojes). Sin alguna de las dos fechas, false. */
function chargesTooEarly(row: Pick<Row, "firstChargeNotBefore">, snapshot: PreapprovalSnapshot): boolean;
/** Guarda los días gratis que se van a pedir. null = la fila dejó de estar pendiente. */
async function deferFirstCharge(ctx: Ctx, row: Row): Promise<Row | null>;
/** §4.4 */
function deferredCoverageEnd(row: Pick<Row, "status" | "canceledAt" | "trialEndsAt" | "firstChargeNotBefore">): Date | null;
```

**Alta:**

1. El `input` de `startTenantSubscription` (`:454`) y `startWithContext` (`:465`) suma
   `expectsDeferredCharge?: boolean`: la pantalla mostró un primer cobro futuro. Solo puede rechazar; las fechas salen
   de la base.
2. Después de validar el plan (`:486`): `notBefore = await remainingAccess(t.tenantId, mode, now)`. Con
   `expectsDeferredCharge` y sin `notBefore` → `{ ok: false, error: "first_charge_changed" }`, sin escribir ni llamar
   a MP. `StartSubscriptionError` (`:106`) suma ese código.
3. Paso 4 (`:488-497`): la búsqueda de la `PENDING` sin autorizar se hace siempre. Se abandona con `restart`, o si
   `asksForAnotherDate(pending, notBefore)`; el motivo es `restartReason` o `"stale_checkout"`. Una fila que todavía
   no le pidió nada a MP no se abandona: la reusa el paso 5.
4. Paso 5 (`:522-527`): `isTrialEligible({ planHasTrial, offer })` (§4.6). Se borra `priorTrialUsed` (`:330`).
5. `createOrAdoptCheckout` (`:567`) recibe un quinto parámetro, `expectsDeferredCharge: boolean`. Si la búsqueda no
   trajo nada vivo (`:584`), y antes de mirar el email (`:587`) y del `POST`, llama a `deferFirstCharge(ctx, row)`:
   - `null` → `already_subscribed`;
   - sin `firstChargeNotBefore` y con `expectsDeferredCharge` → `releaseLease(row.id)` y `first_charge_changed`:
     terminó en el medio;
   - si no, el resto usa la fila devuelta, también `handleCreateError` y `finalizeCheckout`. `free_trial` sale de
     `trialLength` y `trialUnit`, como hoy (`:604-606`).

`deferFirstCharge` es una transacción: `lockRow` (`FOR UPDATE`); si ya no está `PENDING` sin autorizar, `null`;
`readTenantLicenseFacts(row.tenantId, row.mode, tx)`; y según `freeDaysUntil(entitledUntil, ctx.now())`:

- un número → `trialGranted: true`, `trialLength`, `trialUnit: "DAYS"`, `firstChargeNotBefore: entitledUntil`;
- nulo y la fila venía alineada → `trialGranted: false` y los otros tres en nulo. Los cuatro juntos: lo exige el CHECK
  `TenantSubscription_deferred_charge_days`;
- nulo y no venía alineada → no escribe. Una promoción conserva su prueba.

Va justo antes del `POST` porque MP cuenta desde la creación. La fila guarda lo que se pidió: `trial_mismatch`
(`subscription-billing.ts:336-348`) sigue exacto y valida también lo que se adopta por búsqueda después de un `POST`
ambiguo.

**`finalizeCheckout` (`:687`):** si `chargesTooEarly(row, snapshot)`, sale por la misma rama que los otros rechazos
(`:695-706`), con motivo `first_charge_mismatch`, y después de la transacción hace `cancelQuietly(ctx, snapshot.id)`.
Devuelve `mp_unavailable`. El próximo intento ya no la encuentra viva y crea otra.

**Retomar** (`resumePendingCheckout`, `:853`), después de `not_found` (`:863`):

- `asksForAnotherDate(row, await remainingAccess(…))` → `{ ok: false, error: "first_charge_changed" }`. No se recrea
  en silencio un checkout que cobra en otra fecha: la pantalla se refresca con la nueva.
- Alineada y vigente → la URL guardada, sin `isCheckoutStale` (`:865`) ni llamar a MP (N6).
- El resto, como hoy. `isCheckoutStale` queda para las promociones.

El tipo de retorno suma `first_charge_changed`, y también el de `continueCheckoutAction`
(`apps/web/src/app/(suscripcion)/ajustes/suscripcion/actions.ts:68`): sin eso no pasa el `typecheck` de web.

**Primera autorización** (`applySnapshot`, `:1031-1045`), si la fila es alineada y antes de escribirla (`:1064`):

- **Autorizó tarde:** el menor entre `snapshot.lastModified` y ahora no es anterior a `firstChargeNotBefore` →
  `trialEndsAt: null`. Queda `TRIALING`, y `firstChargePendingSince` la toma: el acceso vuelve con el cobro
  verificado. Se usa el menor para que un webhook demorado no castigue a quien llegó a tiempo.
- **A tiempo:** lee `readTenantLicenseFacts(row.tenantId, row.mode, tx)`. Si `entitledUntil` no es exactamente
  `firstChargeNotBefore`, o `chargesTooEarly` → `afterCommit.cancel.push(snapshot.id)`,
  `event("REJECTED", "first_charge_mismatch")` y `return "REJECTED"`, sin tocar la fila. Pasa a `CANCELED` sin autorizar
  cuando MP avisa la baja; si la baja falla, la conciliación de 10 minutos lo repite.
- Si está todo bien, `resolveTrialEnd` ya devuelve `F` = `next_payment_date`.

**Cancelar y volver muchas veces (D11).** `entitledUntil` no se mueve con cada vuelta (N11): el primer cobro queda
siempre entre ese fin y un día después. El redondeo regala, como mucho, un día por cada mes pagado.

**Rechazos y reintentos (defecto b, ya en C1).** Junto con `firstVerifiedRejectedAt` (`:1306-1311` y `:1367-1368`) se
guarda `rejectedDebitDate`: la fecha de débito más temprana que se conocía del cobro en ese momento, entre la guardada
y la que informa MP; sin ninguna, el `createdAt` de la fila o el instante del rechazo. La gracia se juzga con esa
(`:1408-1409`). Un reintento sigue corriendo `debitDate`, que es la que se muestra y la que ordena los cobros, pero no
cambia la decisión.

**Primer mes pago** (`assignChargePeriod`, sin cambios):

| Cuándo se confirma el primer cobro | El mes empieza en |
|---|---|
| Hasta `F` + 24 h: dentro del margen, o un reintento aprobado en ese plazo | `F` |
| Más tarde, durante las 48 h de gracia | la confirmación; los días desde `F` no se cobran |
| Con el consultorio ya en solo lectura | la confirmación: vuelve con un mes completo por delante |
| Suscripción autorizada con la prueba vencida (`trialEndsAt` nulo) | la confirmación |

| Cuándo autoriza | Se pide a MP | Primer cobro | Acceso |
|---|---|---|---|
| Quedan 12,5 días, de prueba o pagos | 13 días | ese fin + 12 h | sin corte |
| Quedan 2 h | 1 día | 24 h después de crear el checkout | sin corte hasta `F`, más el margen de la HU-030 |
| Terminó, dentro de las 72 h de D3 | sin prueba | al autorizar | hasta `L` |
| Terminó la prueba o lo pagado | sin prueba | al autorizar | con el cobro verificado |

**Vista** (`getTenantSubscriptionView`, `:358`):

- **C4:** `trialUsed` = `hasUsedTrial(prisma, { userId: actor.userId, tenantId: t.tenantId, mode })`. `trialEligible`
  (`:395-399`) = `isTrialEligible({ planHasTrial, offer })` y `remainingAccess` nulo: una promoción no se suma (P1, P7).
  El `used` de la oferta ya no mira `trialUsed`: es `offerUsed(offer.id)` si tiene `allowTrial`. `offerUsed` (`:343`)
  agrega `firstChargeNotBefore: null` a su `where`: una alineada no gasta la oferta.
- **C7**, campos nuevos:
  - `numaTrial: NumaTrialStage`;
  - `suspended: null | { refunded: boolean }`: si está en solo lectura; `refunded` cuando lo último que tuvo se devolvió
    (`coverageRevokedAt` posterior a `paidUntil` y a `trialEndsAt`), también por un contracargo;
  - `firstChargeAt: Date | null`: si se suscribe ahora, `deferredChargeAt(entitledUntil, now)`;
  - `accessUntil: Date | null`, para confirmar la cancelación: lo más tardío entre `entitledUntil` y, con el cobro prendido,
    `L`; `null` si ya pasó. Con `null`, la confirmación avisa que queda en solo lectura; con `stage` `none`, valen los textos
    de hoy.
- **C8:** `subscription.status` sale de §4.4 (una alineada a días pagos se ve `ACTIVE`) y el "pagado hasta" es el del
  consultorio, no el de la última suscripción: hoy un checkout abandonado lo esconde.

**C9 · `abandonClaimed`** (`:825-844`): se extrae la escritura final, sin cambiar su efecto:

```ts
export async function markCheckoutAbandoned(
  tx: Prisma.TransactionClient, row: Pick<TenantSubscription, "id" | "tenantId" | "mercadoPagoPreapprovalId">,
  input: { now: Date; topic: "panel_restart" | "trial_extension"; reason: string },
): Promise<void>;
```

### 4.6 Promociones y plan público (D6)

`isTrialEligible({ planHasTrial, offer })` (`subscription-billing.ts:221`): pierde `priorTrialUsed`; `true` solo con
prueba en el plan y `offer.allowTrial && !offer.used`. Ningún exento recibe días sin oferta. Casi todos los tests de
la HU-029 suponen los 7 días automáticos: el doble pasa a tener una oferta `allowTrial` por defecto (§7, C4).

El plan se reemplaza por script, sin código nuevo: `list`, `create … --default` sin `--trial` y con otro
`code`, y `deactivate --code mensual`. Las suscripciones existentes tienen copia de sus términos y no cambian.

### 4.7 Avisos

`pickTenantLicenseNotices(facts: TenantLicenseFacts | null, at, own = NO_OWN_ACCESS)`
(`packages/core/src/tenant-license-notices.ts:13`). De la HU-030 quedan el criterio de los avisos previos (solo en
prueba o cancelada), el silencio durante el margen, el aviso de rechazo y el de suspensión después de la gracia. Esta
HU suma:

- Exento, cobro apagado, o sin suscripción autorizada ni prueba → `[]`.
- La prueba de Numa y las 72 h de D3 cuentan como "en prueba", también sin suscripción pero nunca con una activa:
  los avisos previos se miden contra `L`. `SUSPENDED` no sale antes de `L` en ningún caso.
- **Primer cobro en camino (defecto a):** mientras `isAwaitingFirstCharge`, no sale `SUSPENDED`. Si a las 24 h de
  autorizar no se verificó, sale con la fecha de §4.2: a quien ya se le había avisado no le llega otro; a quien
  autorizó antes de `L`, le llega recién ahí.
- **Primer cobro rechazado sin las 48 horas (P10):** con `own.firstChargeRejectedAt` sale `RENEWAL_REJECTED` con esa
  fecha. Es el mismo `kind` que el rechazo con gracia: si la gracia se vuelve a juzgar, el aviso es el mismo y no sale
  dos veces. Si el rechazo llegó con el consultorio ya suspendido (no antes de `tenantSuspendedAt`), ocupa el lugar de
  `SUSPENDED`, que diría lo mismo; no le cambia la fecha ni lo repite. Un exento no lo recibe: sigue operando (P2).
- Con la tarjeta cargada (`TRIALING`) los avisos previos se miden contra `F`, aunque `L` sea posterior, y dicen
  cuándo y cuánto se le cobra. Vale también para una promoción sin prueba de Numa (D10).
- Con el primer cobro en verificación o rechazado no sale "suscribite": ya cargó la tarjeta.
- Quien volvió con días pagos (D11) llega como `ACTIVE` y con `F` en `paidUntil`: sin avisos previos ni textos de
  prueba. Si se le rechaza el primer cobro, sale el aviso de renovación de la HU-030.
- Los `kind` y la forma del aviso no cambian: la deduplicación `(tenant, mode, kind, effectiveAt, recipient)`
  sigue igual. Extender o prender el cobro cambia `effectiveAt`, así que los avisos se recalculan solos.

```ts
/** Sin `detail`, los textos de hoy: los tests de la HU-030 no cambian. */
export function describeTenantLicenseNotice(notice: TenantLicenseNotice, detail?: {
  stage: NumaTrialStage; accessEndsAt: Date | null; priceText: string | null; timeZone: string;
  /** Hay own.firstChargeRejectedAt (P10). */
  firstChargeRejected: boolean;
}): { subject: string; message: string };                                                        // :37
```

Con `stage` distinto de `none`, los textos de la HU §4.4. El rechazo de un primer cobro es el mismo `RENEWAL_REJECTED`
con el texto de `charge_rejected`: el de la HU-030 habla de una renovación. Sin plan por defecto, `priceText` es
`null` y se omite "de {precio}".

Con `firstChargeRejected` y `stage` `none`, el rechazo usa el texto de P10: ya está en solo lectura. Si todavía puede
operar (72 h de D3), el `stage` ya es `charge_rejected`. Simulado cada 15 minutos:

| Recorrido, con el primer cobro rechazado y sin las 48 horas | Qué sale |
|---|---|
| Ya suspendida; autoriza, se rechaza y Mercado Pago reintenta | Un aviso de rechazo. El de suspensión, ya enviado, no se repite. |
| Cancela, vuelve a suscribirse y se rechaza otra vez | Otro de rechazo: es otro cobro. |
| Autoriza antes de `L` y se rechaza después de `L` | Solo el de rechazo. |
| Autoriza y se rechaza antes de `L` (72 h de D3) | El de rechazo, con la fecha límite; en `L`, el de suspensión. |

**Fechas (defecto d).** Con `stage` `none` se suman al texto de la HU-030, con frases que ya están aprobadas:

- rechazo: "Podés seguir usando Numa hasta el {fecha} a las {hora}." (`accessEndsAt`; si ya pasó, sin la frase);
- 72, 48 y 24 horas de quien canceló: "Termina el {fecha} a las {hora}." (`effectiveAt` más las horas del aviso).

`packages/db/domain/tenant-license-notices.ts`:

```ts
/** Franja, pantalla y emails. */
export async function getTenantTrialStatus(tenantId: string, at: Date): Promise<{
  stage: NumaTrialStage;
  /** En solo lectura por cualquier motivo (defecto e). */
  readOnly: boolean;
  /** tenantAccessEndsAt mientras puede operar; si no, null. */
  accessEndsAt: Date | null;
  firstChargeRejected: boolean;
  /** De la suscripción abierta o del plan público por defecto. */
  priceText: string | null;
  timeZone: string;
}>;
```

El barrido de titulares (`:56`) pasa a
`tenant: { OR: [{ subscriptions: { some: { mode } } }, { trial: { isNot: null } }] }` y guarda
`subscriptionId: record.subscription?.id ?? null` (`:79`). La relectura antes de enviar (`:104-113`) usa los hechos
nuevos: si cargó la tarjeta o se extendió la prueba, el aviso viejo queda `STOPPED`.

### 4.8 Extender una prueba (D7): subcomando de `packages/db/scripts/tenant-access.ts`

```
trial-extend --email <operador> --tenant <id> --days <1-90> --reason "<texto>" [--apply]
```

Mismo patrón que `support-grant`: dry-run por defecto, `DATABASE_URL` explícita, `requireActiveOperator`,
`validateSupportReason` y salida en una línea (`previousEndsAt`, `newEndsAt`, `pending_checkout`). Entra en `USAGE`
(`:14`), `FLAGS` (`:51`) y `PLATFORM_COMMANDS` (`:69`, que toma el lock de los operadores). En una transacción:

1. Lock consultivo `tenant-subscription:<id>` y `FOR UPDATE` de `TenantTrial` y de la suscripción abierta (un
   webhook puede estar autorizándola). Sin fila → `Tenant has no Numa trial.`
2. Suscripción abierta y autorizada → `Tenant has an authorized subscription.`; nada cambia.
3. `PENDING` con lease vigente → `Checkout in progress; retry in a minute.`
4. Nuevo fin = max(`endsAt`, ahora) + días × 24 h. Si faltan más de 90 días → rechazo.
5. Con `--apply`: `PENDING` sin autorizar → `markCheckoutAbandoned` (`trial_extension`); actualiza `endsAt` e
   inserta `TenantTrialExtension`.

El checkout viejo no se cancela en MP (el contenedor `migrate` no tiene el token). Si igual se autoriza, la
regla actual `authorized_after_abandon` (`subscriptions.ts:993-998`) lo cancela. Queda un caso extremo: un
checkout **sin** prueba, abierto antes de la extensión y autorizado después, cobra al autorizar; ese pago se
registra y da su mes.

El operador no puede tener membresía (regla de la HU-025): no sirve la cuenta de Google de una titular.

**`forget-pending` (`:261`), también en C9.** Hoy, con quien ya usó su prueba, el ensayo dice `users_deleted=1` y
`--apply` falla con el mensaje genérico, por la clave foránea. Después de los dos controles que ya tiene (`:263-269`)
suma `hasUsedTrial(tx, { userId: user.id })`, de `../domain/tenantTrial`: si es verdadero, tira
`TenantAccessScriptError` con `User already used a free trial; forgetting them would allow another.` Corre antes de
mirar `apply`: el ensayo y `--apply` rechazan igual y no se borra nada.

---

## 5. Llamadores afectados

"Sin cambios" = hereda el resultado nuevo de `getTenantAccess`.

**`apps/web`**

| Dónde | Efecto |
|---|---|
| `src/lib/onboarding-subscription-gate.ts:7-17` | **Cambia (C3):** `pending` y `hasOwnPanelAccess` → `verified`, además del `hasVerifiedTenantEnrollment` de hoy. |
| `src/middleware.ts:44`, `src/lib/tenant-context.ts:59` | Sin cambios: usan esa puerta. En prueba, vencida o exento → `operational`, también `STAFF` y soporte. |
| `src/lib/onboarding-access-adapter.ts:44,54` | Sin cambios. |
| `src/lib/tenant-context.ts:134-137` (y sus guardas `:155`, `:169`, `:182`) | Mismo corte. **Cambia** el mensaje al rechazar (§6.4). |
| `src/app/(panel)/ajustes/{team-actions.ts:21,whatsapp/actions.ts:31,actions.ts:188,198,336}` | Sin cambios: las cinco acciones que la HU-030 exceptúa siguen permitidas con la prueba vencida. |
| `src/app/inicio/actions.ts:6,61,68,82-83,98-99` | **Cambia (C3):** usa `getPanelSubscriptionGate`; si queda en solo lectura, va a `/ajustes/suscripcion`. |
| `src/lib/onboarding-server.ts:46` | Sin cambios: llama a `provisionOnboardedClinic(input)`. |
| `src/components/access-gate-screen.tsx:26-37`, `onboarding-signup-form.tsx:20-27` | **Cambia:** texto de los 30 días. |
| `src/components/shell/license-notice-banner.tsx:8-37` | **Cambia** (§6.2). |
| `src/app/(panel)/layout.tsx:11`, `src/app/(suscripcion)/layout.tsx:22` | Sin cambios: ya muestran la franja. |
| `src/app/(suscripcion)/ajustes/suscripcion/{page.tsx:19,actions.ts:42,subscription-model.ts:54-140,subscription-screen.tsx:79-139}` | **Cambia** en C7 (§6.3); en C4, solo el tipo de error de `actions.ts:68`. |
| `src/app/(panel)/ajustes/page.tsx:90-95,113` | **Cambia** (c): activa pero en solo lectura, el resumen dice "Suspendida". |
| `src/app/(portal)/portal/diario/actions.ts:19` | Sin cambios: el diario se bloquea con la solo lectura. |

**`apps/bot`**

| Dónde | Efecto |
|---|---|
| `src/workers.ts:201` (`startCron`) y `:300-302` (arranque) | **Cambia (C3):** `runSubscriptionBillingSwitch` al arrancar, antes que el resto, y cada 2 minutos, antes de los avisos. |
| `src/workers.ts:111-113` (envío), `:354` (recordatorios), `:361` (instrucciones previas) | Sin cambios. |
| `src/conversation.ts:229,897` | Sin cambios: solo responde al pedido del enlace al portal. |
| `src/license-notice-worker.ts:35` | Sin cambios: el dominio arma los textos. |

**`packages/db`**

| Dónde | Efecto |
|---|---|
| `domain/tenant-license-notices.ts:34-41,56,71-81,104-113` | **Cambia:** en C3, solo al tipo nuevo; en C5, §4.7. |
| `domain/subscriptions.ts` | **Cambia:** C3 en `:1386-1394` y `:1634-1668`; C4 en `:106-114`, `:330-349`, `:369-399`, `:454-549`, `:563-606`, `:687-706`, `:853-872`, `:1031-1064` y el lector (§4.4, §4.5). |
| `domain/tenantOnboardingProvisioning.ts:10-12,61-62` | Hecho en C1 (§4.3). |
| `scripts/{tenant-license,tenant-onboarding,tenant-subscriptions,tenant-access}.integration.ts` | Sumar casos (§8.2). |
| `scripts/test-tenant-subscriptions.sh:87` | Hecho en C1: la huella de `Tenant` ignora `billingExemptAt` (§3.2). |

---

## 6. Pantallas

Los textos exactos están en la HU (§4.1 a §4.6): van a `NUMA_TRIAL_TEXT` sin reescribirlos. Fechas con
`formatDate` y `formatTime` en la zona del consultorio.

### 6.1 Registro (`/inicio`)

`AccessGateScreen` consulta `hasUsedTrial(prisma, { userId })` con el usuario de la sesión y pasa
`trialAvailable` al formulario. Si la lectura falla, no se muestra el texto: no se promete lo que no se sabe.

### 6.2 Franja

`getLicenseNoticeBanner(ctx)`, siempre una sola franja:

| Quién / `stage` | Qué muestra |
|---|---|
| `OWNER`, `running` | Contador; con `urgent`, el texto del último tramo y tono de aviso. |
| `OWNER`, `card_ready` | Fecha e importe del primer cobro. |
| `OWNER`, `deadline` | Texto de D3, según `trialOver`. |
| `OWNER`, `ended` | "Tu prueba gratis terminó…". |
| `OWNER`, `confirming_charge` | Si puede operar, nada. En solo lectura (defecto a), que está en solo lectura y que se espera el primer cobro (P8). |
| `OWNER`, `charge_rejected` | "No pudimos cobrar tu suscripción…", con la fecha y hora en que pierde el acceso y tono de aviso. |
| `OWNER`, `none` | Los avisos de la HU-030, con sus fechas, y el del primer cobro rechazado de P10 (§4.7). |
| `STAFF` | Con `readOnly`, sea cual sea el motivo (defecto e): el aviso sin importes de D8. Hoy la función corta antes, en `:9`. |
| Soporte | Nada (igual que hoy). |

Ícono y texto en todos los casos; tono neutro cuando no es urgente. Quien volvió con días pagos (D11) está en `none` y
sin avisos: no ve franja.

### 6.3 Ajustes → Suscripción

`buildScreenModel` recibe la vista ampliada. No hay componentes nuevos: se suman textos a los estados actuales y un solo
estado, `suspended`, que se pinta como `past_due` sin el enlace a Mercado Pago.

| Suscripción | `stage` | Estado de pantalla |
|---|---|---|
| Ninguna, abandonada o cancelada | `running` / `deadline` sin vencer | `offer` · **Cargar tarjeta** · `expectsDeferredCharge: true` |
| Ninguna, abandonada o cancelada | `deadline` vencida / `ended` | `offer` · **Suscribirme** |
| `PENDING` sin autorizar | `running` / `deadline` sin vencer | `pending_checkout` con "Tu prueba sigue hasta…" |
| `PENDING` alineada y vieja | cualquiera | `offer` · **Suscribirme** (el alta abandona la vieja) |
| `PENDING` sin prueba | prueba terminada | `pending_checkout` actual |
| `TRIALING` | `card_ready` | `trialing`; cancelar informa `accessUntil` |
| `TRIALING` o `PENDING` autorizada | `confirming_charge`, y puede operar | "Tu prueba terminó y estamos confirmando…", sin botón |
| `TRIALING` o `PENDING` autorizada | otro, o en solo lectura (cobro sin verificar) | `awaiting_first_charge` actual, con el título "Pendiente" |
| `ACTIVE` | `none`, con `suspended.refunded` (defecto c) | `suspended`: título "Suspendida", qué pasó y cómo volver a operar (P9) · **Cancelar suscripción** |
| `ACTIVE` | `none`, con `suspended` y sin devolución (una renovación que no se verificó en 24 h) | `suspended`: título "Suspendida" y que se espera la confirmación. No sugiere cancelar: podría pagar dos veces (P9) |
| `PAST_DUE` | `charge_rejected` | `past_due` actual, más hasta cuándo conserva el acceso |
| Cancelada o abandonada, con días pagos (D11) | `none` | `offer` con la fecha del primer cobro (sin "Cancelaste…" si lo último fue un checkout abandonado) · **Volver a suscribirme** · `expectsDeferredCharge: true` |
| Cancelada, con una prueba de Mercado Pago sin terminar (promoción o los 7 días de antes) | `none` | `offer` con el texto "En prueba, sin tarjeta", que dice cuándo termina (defecto d; hoy no lo dice) · **Cargar tarjeta** · `expectsDeferredCharge: true` |
| `PENDING` alineada a días pagos | `none` | `pending_checkout` con "Tenés pagado hasta…" |
| `TRIALING` alineada a días pagos | `none` | `active` actual: llega como `ACTIVE` |
| El resto | `none` | Como hoy |

Debajo del botón, durante la prueba o con días pagos, el texto de la validación de $ 0. Error nuevo en
`SUBSCRIPTION_TEXT.errors`: `first_charge_changed`, con el texto de §4.6 de la HU.

### 6.4 Cambio rechazado por solo lectura

`TenantAccessError` (`tenant-context.ts:108-115`) suma un texto opcional para la persona, en un campo aparte:
`message` sigue siendo el código. `requireWritableLicense` (`:134-137`) lo completa según `reason`: `trial_ended` o
`suspended`, los dos textos de §4.6 de la HU; para `STAFF`, el de D8 en los dos casos. `withReauth`
(`src/lib/reauth.ts:12-14`) lo usa como `error` y, en ese caso, no pone `reauth`: la persona no salta a `/inicio`.

**Hasta acá llega esta HU (P3).** Vale para los 10 usos de `withReauth`, en 9 acciones: siete de Ajustes
(`ajustes/actions.ts:83,114,138,158,213,227,269,294`), registrar un pago (`pagos/actions.ts:33`) y marcar una consulta
(`mensajes/actions.ts:21`). Las otras unas 80 guardas de escritura muestran lo mismo que hoy: son de la HU-038 (#134),
que puede usar ese campo. Las cinco acciones exceptuadas por la HU-030 no llegan a este rechazo.

### 6.5 Mensajes del bot

Ninguno nuevo.

---

## 7. Checklist por cortes y PR

Nueve cortes de 350 a 500 líneas cambiadas, más de la mitad tests, un commit por corte (C5, dos), en cinco PR a
`develop`. En orden: cada PR sale de `develop` con el anterior ya mergeado.

| PR · rama | Cortes | Qué deja andando | Por qué `develop` queda publicable con el cobro apagado |
|---|---|---|---|
| **1** · `feat/HU-036-prueba-base` | C1, C2 (hechos: 1.123, dos tercios tests) | Cada registro nuevo guarda su prueba, los existentes quedan exentos y un reintento ya no quita la gracia (b). | La política nueva está probada, pero nadie le pasa la prueba todavía: el acceso no cambia. La migración entra primero, así no se cruza con otra. |
| **2** · `feat/HU-036-acceso` | C3, C4 (~950) | La prueba decide el acceso y el primer cobro espera a que termine. | Sin una fila prendida en `SubscriptionBillingSwitch` opera todo el mundo (fila 5) y no se puede abrir un checkout. |
| **3** · `feat/HU-036-avisos` | C5, C6 (~800) | Emails, también el de un primer cobro rechazado (P10), franja de la titular y de `STAFF`, texto del registro y mensaje de solo lectura (a, d, e). | Con el cobro apagado no sale ningún aviso. El contador lo ve solo quien se registró con prueba. |
| **4** · `feat/HU-036-pantalla` | C7, C8 (~700) | La pantalla Suscripción completa: prueba, devolución (c), baja en la prueba (d) y días pagos (D11). | La pantalla sigue diciendo que la suscripción no está disponible. |
| **5** · `feat/HU-036-extension` | C9 (~350) | Extender una prueba, guía de deploy y recorrido completo. | Un script y documentación. |

**No prender el cobro antes del PR 4:** desde el PR 2 el primer cobro se corre, pero hasta el 4 la pantalla dice que
se cobra al autorizar. En producción, además, falta la HU-038 (§9).

### C1 · Esquema y comienzo de la prueba — hecho (`ce6b4f8`, `8255208`)

- [x] `packages/db/prisma/schema.prisma` y `20261224041027_numa_trials`: §3.1 y §3.2.
- [x] `packages/core/src/numa-trial.ts`: constantes.
- [x] `packages/db/domain/tenantTrial.ts`: `hasUsedTrial`, `startTenantTrial`, `hasOwnPanelAccess`.
- [x] `packages/db/domain/tenantOnboardingProvisioning.ts`: iniciar la prueba.
- [x] `packages/db/domain/subscriptions.ts`: `rejectedDebitDate` (defecto b).
- [x] Tests, `tenant-onboarding.integration.ts` y la huella de `test-tenant-subscriptions.sh`.

### C2 · Política pura — hecho (`0f4bece`)

- [x] `packages/core/src/tenant-license.ts`: `OwnAccessFacts`, límite de D3, filas 2, 4, 5, 6 y 10 de §4.2, `tenantAccessEndsAt`, `tenantSuspendedAt` con la prueba e `isAwaitingFirstCharge` (defecto a). `resolveAccessEnd` no se tocó.
- [x] `numa-trial.ts`: `freeDaysUntil`, `deferredChargeAt` y `resolveNumaTrialStage`.
- [x] Tests: cada fila de la tabla, bordes de ±1 ms, casos derivados, recorridos de la fecha de suspensión y 5.000 casos generados contra la tabla.

### C3 · Hechos, habilitación del cobro y puerta (~450)

No cambia ningún aviso: hasta C5 siguen las reglas de la HU-030, sin mirar `own`. Con el cobro apagado en producción
no hay a quién mandarle uno.

- [ ] `packages/core/src/tenant-license.ts` y `numa-trial.ts`: `firstChargeRejectedAt` y sus dos usos, con los tests de §4.2.
- [ ] `packages/db/prisma/schema.prisma:1836-1837`: solo el comentario de `rejectedDebitDate` (§3.1). Sin migración.
- [ ] `packages/db/domain/subscriptions.ts`: `TenantLicenseRecord` (sin `entitledUntil`, que es de C4), `readTenantLicenseFacts`, `getTenantAccess`, `applyRejectionGrace` y `syncSubscriptionBillingSwitch` (§4.4).
- [ ] `packages/db/domain/tenant-license-notices.ts`: `:39-40`, `:71` y `:104` leen `subscription` del registro. Nada más.
- [ ] `apps/bot/src/workers.ts`:
  - `export async function runSubscriptionBillingSwitch(): Promise<void>`: llama a `syncSubscriptionBillingSwitch()`; si no es `"unchanged"`, `logger.info({ result }, "Cobro de suscripciones")`; si tira, `logger.error("Error registrando si el cobro está prendido")`, sin el error. Sin candado: dos corridas a la vez no mueven la hora.
  - `runStartupJobs` (`:300`): es lo primero, antes de `reconcilePayments`.
  - `startCron` (`:201`): el mismo job de `*/2 * * * *` corre primero el interruptor y después `runLicenseNotices`. No se agrega otro cron: los tests fijan la posición de los que hay.
- [ ] `apps/web/src/lib/onboarding-subscription-gate.ts`: si el gate no es `pending`, igual que hoy; si lo es, `verified` con `hasVerifiedTenantEnrollment` o `hasOwnPanelAccess`, en ese orden. Se borra el re-export de `getTenantSubscriptionGate` (`:10`), que queda sin uso.
- [ ] `apps/web/src/app/inicio/actions.ts`: `getTenantSubscriptionGate: getPanelSubscriptionGate` (`:61`). Después de cada `submit` (`:82-83` y `:98-99`), si `resolve()` da `operational`, lee `getTenantAccess(access.grant.tenantId, new Date())` del dominio: con `read_only` va a `/ajustes/suscripcion`; si no, o si esa lectura falla, a `/`. Una falla ahí no puede decir que el registro no se guardó. Los demás casos no cambian.
- [ ] Tests que hay que tocar, y solo estos:
  - `domain/subscriptions.test.ts`: el doble de `prisma` suma `tenant.findUnique` (`billingExemptAt` y `trial` nulos por defecto) y `subscriptionBillingSwitch.findUnique` (`enabledAt: new Date(0)`); `readTenantLicenseFacts` (`:1499`) pasa a mirar `.subscription`.
  - `domain/tenant-license-notices.test.ts` y `apps/web/src/components/shell/license-notice-banner.test.tsx`: los mismos dos dobles.
  - `apps/bot/src/workers.test.ts`: `syncSubscriptionBillingSwitch` en el mock del dominio.
  - `apps/web/src/app/inicio/actions.test.ts`: `getPanelSubscriptionGate` en lugar del otro y `getTenantAccess` del dominio.
  - `middleware.test.ts`, `tenant-context.test.ts` y `onboarding-guard-enforcement.test.ts`: `hasOwnPanelAccess` en `false`. Sin el mock pasan igual, pero porque el error se lee como `pending`.
- [ ] Tests nuevos: los de §8.1 marcados C3.
- [ ] `packages/db/scripts/tenant-license.integration.ts`:
  - en `write()`, antes que nada, dos `syncSubscriptionBillingSwitch({ env, now })` simultáneas con `now` = 2026-01-01: una fila, `enabled` y `unchanged`. Sin esa fila, la 5 deja operando a todos y los casos de la HU-030 fallan;
  - al final de `write()`, un tercer consultorio con `TenantTrial`: 1 ms antes y justo en `T`; apagar (`ARZIUM_SUBSCRIPTIONS_ENABLED: "false"`) → `billing_off`; prender en `E` → opera hasta 1 ms antes de `E` + 72 h y ahí `trial_ended`; prender de nuevo no mueve la hora. Los otros dos consultorios, igual;
  - con ese mismo consultorio, lo marcado `p-lic` en las filas 16, 23 y 37 de §8.1: checkout abandonado, autorizada con la prueba vencida y cobro aprobado, y `suspended` 72 h después de prender;
  - al final, volver el `enabledAt` a 2026-01-01: la fase `restart` usa las mismas fechas.

### C4 · Checkout alineado y D6 (~500)

- [ ] `packages/core/src/subscription-billing.ts`: `isTrialEligible({ planHasTrial, offer })` (`:221`) y `SUBSCRIPTION_TEXT.errors.first_charge_changed`: "Cambió la fecha del primer cobro. Revisala y volvé a tocar el botón."
- [ ] `packages/db/domain/subscriptions.ts`: todo lo **C4** de §4.4 y §4.5. `hasUsedTrial` se importa de `./tenantTrial`.
- [ ] `apps/web/src/app/(suscripcion)/ajustes/suscripcion/actions.ts:68`: `first_charge_changed` en el tipo. La acción empieza a mandar `expectsDeferredCharge` en C7.
- [ ] Tests que hay que tocar:
  - `domain/subscriptions.test.ts`: el doble suma `tenantTrial.findFirst`, y `beforeEach` da a `tenant-a` y `tenant-b` una oferta `allowTrial` de `plan-mensual`. Con eso, de 142 tests solo cambian cuatro: "plan privado sin oferta" (vaciar las ofertas), "planes ofrecidos" (`trialEligible: false`), "re-alta después de una CANCELED autorizada" (le quedan días: pide 7 y `firstChargeNotBefore` es el fin de esa prueba) y "la misma OWNER en otro consultorio" (sin oferta, sin prueba). "Con oferta `allowTrial`" sigue en verde por otro motivo: adelantar el reloj 8 días.
  - `core/subscription-billing.test.ts`: la tabla de `isTrialEligible` y la lista de códigos con texto (`:563`).
- [ ] Tests nuevos: los de §8.1 marcados C4.
- [ ] `packages/db/scripts/tenant-subscriptions.integration.ts`:
  - ofertas `allowTrial` para `subs-a`, `subs-b`, `subs-d` y `subs-e` en los dos `before`;
  - el caso de `:201`: la re-alta de A pide lo que le queda (`firstChargeNotBefore` = `trialEndsAt` de la cancelada); C, sin oferta, sin prueba; con `now` después del fin, la oferta ya usada no da otra. Se borra el `create` de la oferta (`:217`): choca con la única por consultorio y plan;
  - dos consultorios nuevos con `TenantTrial` a 12,5 días. En uno: dos altas simultáneas → una fila y un `POST` de 13 días; autorización; con `now` = `F` + 1 h, primer cobro aprobado → el mes empieza en `F`. En el otro, sin cobro: `tenantSuspendedAt` es `F` + 24 h antes y después de cancelar 1 ms más tarde. El modo es `SANDBOX`: hace falta la fila de `SubscriptionBillingSwitch` prendida desde antes;
  - el CHECK: `firstChargeNotBefore` con `trialGranted` en falso → `/TenantSubscription_deferred_charge_days/`.

### C5 · Avisos (~420, en dos commits)

Primer commit, puro (~230):

- [ ] `packages/core/src/tenant-license-notices.ts`: lo que suma §4.7, con la espera del primer cobro (a), las fechas (d) y el rechazo sin las 48 horas (P10, con el `firstChargeRejectedAt` de C3); textos de email en `NUMA_TRIAL_TEXT`; tests.

Segundo commit, lectura y envío (~190):

- [ ] `packages/db/domain/tenant-license-notices.ts`: `getTenantTrialStatus`, barrido y `subscriptionId` nulo; tests.
- [ ] `tenant-license.integration.ts`: aviso sin suscripción guardado y deduplicado; autorizar, cancelar y volver no manda otro.

### C6 · Registro, franja y mensaje de solo lectura (~370)

- [ ] `access-gate-screen.tsx`, `onboarding-signup-form.tsx` y tests (`access-screens`, `onboarding-signup-form`).
- [ ] `license-notice-banner.tsx` y test: titular, `STAFF` en cualquier suspensión (e) y primer cobro en camino (a).
- [ ] `tenant-context.ts` (`TenantAccessError`, `requireWritableLicense`), `reauth.ts` y tests. Ninguna otra acción: el resto es de la HU-038.

### C7 · Pantalla Suscripción (~400)

- [ ] `subscriptions.ts`: campos nuevos de la vista.
- [ ] `subscription-model.ts`, `subscription-screen.tsx`, `actions.ts` (`expectsDeferredCharge`) y tests (`page.test.tsx`, `actions.test.ts`), con el estado `suspended` (c) y el fin de una prueba cancelada (d).
- [ ] `ajustes/page.tsx`: "Suspendida" en el resumen.
- [ ] `SUBSCRIPTION_TEXT`: borrar lo que deje de usarse; las promociones conservan `offerTrial`.

### C8 · Volver a suscribirse con días pagos, D11 (~300)

Va aparte para que C4 y C7 no pasen de 400. El mecanismo ya está en C4: acá se suma lo pagado a `entitledUntil`. Hasta
este corte, quien canceló con días pagos paga al autorizar, como hoy.

- [ ] `packages/db/domain/subscriptions.ts`: en `readTenantLicenseFacts`, lo pagado, la alineada sin respaldo y la de días pagos como `ACTIVE` y en `paidUntil`; en la vista, el "pagado hasta" del consultorio; tests.
- [ ] `subscription-model.ts`, `subscription-screen.tsx` y `SUBSCRIPTION_TEXT`: oferta y checkout a medias con días pagos; tests.
- [ ] `packages/db/scripts/tenant-subscriptions.integration.ts`: pagar, cancelar, volver, primer cobro, varias vueltas y devolución.

### C9 · Extensión, documentación y recorrido (~350)

- [ ] `packages/db/scripts/tenant-access.ts` (uso y ayuda), `tenant-access.test.ts`, `tenant-access.integration.ts`; `markCheckoutAbandoned`.
- [ ] `packages/db/scripts/tenant-access.ts:261`: `forget-pending` rechaza a quien ya usó una prueba (§4.8). En `tenant-access.integration.ts`, sin y con `--apply`: el ayudante `rejects` solo corre con `--apply`.
- [ ] `deploy/README.md`: §9, cómo extender una prueba y que `forget-pending` (`:66`) no borra a quien ya usó la suya.
- [ ] Verificación de §8.3 y §8.4 completa, con `progress/recorrido_HU-036.md`.

---

## 8. Tests y verificación

### 8.1 Matriz: cada escenario de la HU

Reloj simulado siempre (`now` o `at` por parámetro; `vi.setSystemTime` en web). Gateway de MP falso, sin red.
Archivos: `trial` = `numa-trial.test.ts`; `lic` = `tenant-license.test.ts`; `pick` =
`core/tenant-license-notices.test.ts`; `mail` = `domain/tenant-license-notices.test.ts`; `subs` =
`domain/subscriptions.test.ts`; `p-onb`, `p-lic`, `p-subs`, `p-acc` = probes en Postgres descartable.

| # | Escenario | Test | Corte |
|---|---|---|---|
| 1 | La prueba arranca al completar el registro | `p-onb`: fila con 30 × 24 h exactas. `inicio/actions`: va a `/`. `banner`: "te quedan 30 días" | C1, C3, C6 |
| 2 | Registro a medias | `p-onb`: sin fila antes; 3 días después cuenta desde ahí | C1 |
| 3 | Reintentar no reinicia | `p-onb`: 5 llamadas simultáneas y una posterior, mismas fechas | C1 |
| 4 | Con el cobro prendido también entra | `onboarding-guard-enforcement`: `pending` + prueba → página y API operan | C3 |
| 5 | Una sola prueba por titular | `p-onb`: segundo consultorio con fin = inicio. `tenantTrial`: cuenta una prueba autorizada de MP. `inicio/actions`: en solo lectura va a Suscripción; si esa lectura falla, a `/` | C1, C3 |
| 6 | Avisos previos | `pick`: 72, 48 y 24 h, ±1 ms. `mail`: solo a la titular, `subscriptionId` nulo | C5 |
| 7 | Vence sin suscripción | `lic` filas 4 y 10. `p-lic`: B sigue igual y no se borra nada. `onboarding-guard-enforcement`: puerta abierta; las cinco acciones exceptuadas funcionan y agregar o editar no | C2, C3 |
| 8 | Justo en el límite | `lic`: 15:39:59,999 y 15:40 | C2 |
| 9 | Vence con el cobro apagado | `lic` fila 5; `pick`: `[]`. `p-lic`: prende el 1/3 10:00 → límite 4/3 10:00 | C2, C3, C5 |
| 10 | Quedan 5 horas al habilitar | `lic` y `trial`: límite `E` + 72 h; `endsAt` intacto | C2 |
| 11 | Límite de 72 horas (3 ejemplos) | `trial`: `it.each` con los tres | C2 |
| 12 | Suscribirse entre la habilitación y el día 30 | `subs`: pide 1 día, cobro ≥ fin. `trial`: `card_ready`, no `deadline` | C2, C4 |
| 13 | Suscribirse en las horas extra | `subs`: sin `free_trial`. `lic` fila 6 con `PENDING` autorizada | C2, C4 |
| 14 | Cancelación o rechazo dentro de las 72 h | `lic`: `CANCELED` conserva `L`; `PAST_DUE`, lo más tardío entre `L` y rechazo + 48 h | C2 |
| 15 | Autoriza antes del día 30 | `subs`: 12 → 12 y 12,5 → 13 días. `page`: fecha e importe antes y después. `p-subs`: confirmado hasta 24 h después, el primer mes empieza en `F` | C4, C7 |
| 16 | Abrir y abandonar el checkout | `subs`: `PENDING` sin autorizar no es un hecho. `p-lic`: mismo fin | C3 |
| 17 | Retomar un checkout viejo | `subs`: 7 días después, misma URL y fecha, sin llamar a MP; con la prueba terminada, `first_charge_changed`, y un alta nueva abandona el viejo (`stale_checkout`) | C4 |
| 18 | Cancelar antes del primer cobro | `subs`: sin cobros. `lic`: acceso hasta `T`, no hasta `F` | C2, C4 |
| 19 | Volver a suscribirse | `subs`: con 5 días pide 5, no 30 | C4 |
| 20 | Se suscribe en las últimas horas | `subs`: con 2 h pide 1 día. `lic` fila 3 entre `T` y `F` | C2, C4 |
| 21 | El primer cobro tarda | La regla se prueba en la HU-030. Acá, con prueba de Numa: `lic` fila 7 (23:59:59,999 y 24:00) y `pick` sin avisos en el margen | C2, C5 |
| 22 | El primer cobro es rechazado | La regla se prueba en la HU-030. Acá, con prueba de Numa: `lic` fila 8 (47:59:59,999 y 48:00) y después 11. `trial`: `charge_rejected` y después `none`. `pick` y `mail`: rechazo con fecha y hora; a las 48 h, `SUSPENDED` | C2, C5 |
| 23 | Regularizar | `page`: "se hace al autorizar", sin días. `p-lic`: autorizada = solo lectura, sin otro aviso; cobro aprobado = completo, con el mes desde la confirmación | C3, C7 |
| 24 | Existente sigue exento | Migración sobre base con consultorio completo, a medias y `legacy-tenant`. `lic` fila 2; `pick`: `[]` | C1, C2 |
| 25 | Un exento mira la suscripción | `subs`: `PENDING` y abandonada → `exempt`; autorizada, y también con el cobro rechazado, sigue `exempt` | C3 |
| 26 | No se acumulan pruebas | `subs`: plan de 7 días y prueba usada → sin `free_trial` | C4 |
| 27 | Un exento se suscribe | `subs`: sin oferta → sin `free_trial`; con `allowTrial` → sí, una vez. Una promoción usada durante la prueba queda sin gastar | C4 |
| 28 | No se extiende con autorizada | `p-acc`: error y ninguna fila cambia | C9 |
| 29 | Arzium extiende una prueba | `p-acc`: dry-run no escribe; `--apply` deja auditoría, abandona la `PENDING` y no toca a otros. `pick`: fechas nuevas | C5, C9 |
| 30 | Integrante que no es titular | `banner`: `STAFF` sin contador; en solo lectura, aviso sin importes. `actions`: no puede iniciar ni cancelar | C6, C7 |
| 31 | El navegador no decide | `actions`: ignora fechas y días extra. `subs`: `expectsDeferredCharge` sin nada por usar → `first_charge_changed`, sin escribir ni llamar a MP | C4, C7 |
| 32 | El primer cobro se redondea a días enteros (3 ejemplos) | `trial` y `subs`: `it.each` con 12, 12,5 días y 2 h; `F` entre `T` y `T` + 24 h | C2, C4 |
| 33 | Avisos previos con la tarjeta ya cargada | `pick`: 72, 48 y 24 h antes de `F`, aunque `L` sea posterior. `mail` y `banner`: fecha e importe, sin "vence" ni "suscribite"; igual con una promoción sin prueba de Numa | C5, C6 |
| 34 | Sin avisos previos con la suscripción al día | `pick`: `ACTIVE` con una prueba de Numa vieja → `[]` a 72, 48 y 24 h | C5 |
| 35 | Regulariza dentro de las 48 h | `p-lic`: cobro aprobado → `paid`, sin corte, y el aviso de rechazo desaparece. El mes empieza en `F` hasta 24 h después; pasado ese plazo, en la confirmación | C5 |
| 36 | Cancela dentro de las 48 h | `lic`: fila 10 y, con `L` vigente, fila 6. `page`: la confirmación avisa que queda en solo lectura | C2, C7 |
| 37 | Con el cobro apagado no se corta a nadie | `lic` fila 5: cancelada con el período vencido, ex exento y renovación rechazada hace más de 48 h. `pick`: `[]`. `p-lic`: al prender, 72 h y después `suspended` | C2, C3, C5 |
| 38 | Canceló, se arrepiente y todavía tiene días pagos | `subs`: con 12 días pide 12 y el cobro no es anterior a `P`. `page`: fecha e importe antes de autorizar. `p-subs`: el recorrido entero, sin corte, y el mes nuevo empieza en `F` | C8 |
| 39 | Se usa lo que termine más tarde (3 ejemplos) | `subs`: `it.each`, con los pagos en otra suscripción y en un consultorio que nunca tuvo la prueba de Numa | C4, C8 |
| 40 | Cancelar y volver muchas veces | `p-subs`: cinco vueltas, siempre `P` ≤ `F` ≤ `P` + 24 h, y acceso hasta `P` al cancelar. `tenantTrial`: `hasUsedTrial` da falso. `subs`: la oferta `allowTrial` sigue sin usar | C8 |
| 41 | Se ve como una suscripción activa | `subs`: hechos y vista `ACTIVE`. `pick`: `[]` a 72, 48 y 24 h. `page` y `banner`: nada de la prueba | C8 |
| 42 | Un pago devuelto no da días | `subs`: devuelto antes → sin `free_trial`; con el checkout abierto → se cancela en MP; ya autorizada → deja de dar acceso. Una devolución parcial no cambia nada | C8 |
| 43 | Casos límite, como en la prueba (3 ejemplos) | `subs`: con 2 h pide 1 día; retomar da la misma URL y fecha; autorizada tarde, sin acceso hasta el cobro | C8 |
| 44 | Se rechaza el primer cobro después de los días pagos | `lic` filas 1, 7, 8 y 11. `p-subs`: 48 h y aviso de rechazo de la HU-030 | C8 |
| 45 | (a) Se suscribe con la prueba vencida y ya avisada | `lic`: `tenantSuspendedAt` no cambia al autorizar, rechazarse, cancelar ni volver. `subs`: los mismos recorridos **con el lector real** (abajo). `pick`: sin `SUSPENDED` en las 24 h. `p-lic`: un solo email de suspensión en todo el recorrido. `banner`: primer cobro en camino | C2, C3, C4, C5, C6 |
| 46 | (a) Se suscribe justo antes del límite y paga | `pick`: `[]` desde la autorización hasta el cobro verificado, también con `L` vencido | C5 |
| 47 | (a) El primer cobro no se verifica nunca | `pick`: 23:59:59,999 sin aviso y 24:00 con `SUSPENDED`. `mail`: una vez a quien no se le había avisado; ninguna a quien sí | C5 |
| 48 | (b) Un reintento no quita las 48 horas | `subs`: rechazo verificado a las 30 h, reintento con otro `debit_date` → misma hora de fin | C1 |
| 49 | (c) Devolución total con la suscripción activa | `subs`: `suspended.refunded`. `page`: "Suspendida", qué pasó y cómo volver; nunca "Suscripción activa". Igual con un contracargo. `ajustes/page`: "Suspendida" | C7 |
| 50 | (d) Dice hasta cuándo puede operar (2 ejemplos) | `pick` y `banner`: el rechazo de una renovación trae fecha y hora, y la pierde al vencer. `page`: una prueba cancelada dice cuándo termina | C5, C7 |
| 51 | (e) `STAFF` se entera de cualquier suspensión (4 ejemplos) | `banner`: `it.each` con prueba vencida, cobro rechazado, período vencido y devolución: mismo aviso, sin importes ni motivo. Soporte: nada | C6 |
| 52 | (a, P10) Se suscribe ya suspendida y se rechaza el primer cobro | `subs`: licencia `suspended`, no `trial_ended`; `firstChargeRejectedAt` no cambia con un reintento ni con otro cobro rechazado; nulo si dio las 48 h, si hubo un cobro aprobado o si canceló. `pick`: `RENEWAL_REJECTED` con esa fecha en lugar de `SUSPENDED`; rechazado dentro de las 72 h de D3, `SUSPENDED` sale en `L`; exento, `[]`. `mail`: un email por el rechazo y ninguno repetido de suspensión | C3, C5 |
| 53 | Un exento deja de serlo con su primer pago (P2) | `subs`: cobro aprobado y devuelto por completo o contracargado, con el mes en curso o ya terminado → `suspended`, nunca `exempt`, también si canceló; con el cobro solo rechazado, sigue `exempt` | C3 |

**Recorridos con el lector real.** Los de C2 usan hechos armados a mano. En `subscriptions.test.ts` se repiten con las
funciones reales (`startTenantSubscription`, `syncSubscriptionByPreapprovalId`, `syncAuthorizedPayment`,
`cancelTenantSubscription`, `syncSubscriptionPayment`) y el doble de `prisma`. En cada paso se mira la licencia y
`tenantSuspendedAt`: tiene que ser el instante en que dejó de operar, y el mismo hasta que vuelva a operar.

| Corte | Recorridos |
|---|---|
| C3 | Los cinco primeros de §4.2, con el alta después de `T`. Canceló, volvió tarde y se rechazó: `suspended` y `firstChargeRejectedAt`. Prueba vencida, paga un mes, cancela, el mes termina y se lo devuelven o contracargan: sigue `suspended`, no `trial_ended`, con la misma fecha. Lo mismo sin cancelar, también dentro de las 24 h de margen. Sin prueba ni exención: cancela y vuelve, la misma fecha. Un reintento después de esa devolución no quita la gracia. |
| C4 | Los dos que faltan (primer cobro corrido y rechazado; devolución total). La tabla de bajas de §4.4: en `B`, `F`, `B` + 24 h, `F` + 24 h y rechazo + 48 h, justo y 1 ms antes y después, con y sin rechazo, con y sin `L` posterior; cada una seguida de otra alta que se rechaza. |

Si se generan historias al azar, no mezclar una devolución con un alta hecha con días pagos: eso lo cierra C8.

Además (no son escenarios de la HU):

- `lic`: prueba vencida con `enrolled: false` → `trial_ended`, nunca `not_enrolled` (§4.2).
- `lic` y `subs`: alineada cancelada más un checkout sin autorizar → sin margen de 24 h.
- `subs`: autoriza con la prueba vencida, dentro del día de redondeo de una alineada cancelada, y se rechaza → sin
  gracia (P5).
- `subs` (C4): MP informa un primer cobro anterior al fin, al crear y al autorizar → se cancela en MP y queda
  `first_charge_mismatch`; con 60 s justos de diferencia, no. Al crear, el próximo intento hace otra.
- `subs` (C4): `entitledUntil` cambió entre el checkout y la autorización → lo mismo.
- `subs` (C4): autorizada con la prueba vencida desde una pestaña vieja → `TRIALING` sin `trialEndsAt`, sin acceso
  hasta el cobro.
- `subs` (C4): `POST` ambiguo: si MP la creó, se adopta con los días pedidos; si no, otro día se recalculan. Una fila
  que no llegó a pedir nada no se abandona.
- `subs` (C3): `syncSubscriptionBillingSwitch` dos veces no mueve la hora; mal configurado = apagado.
- `subs` (C3): cobro verificado antes que la autorización → `paid`.
- `p-acc` (C9): `forget-pending` de quien ya usó una prueba, sin y con `--apply` → el mismo rechazo; la persona y su
  `TenantTrial` siguen.
- Falla de lectura de la prueba → error; nunca exento ni vencido.
- `getTenantAccess` con una transacción: todas las lecturas nuevas usan ese `db`.
- **Preservar:** los tests de la HU-029 y la HU-030 pasan sin cambios, salvo los que nombran C3 y C4 en §7. La lista
  salió de correr la suite entera sobre la copia.

### 8.2 Probes en Postgres descartable

Requieren Docker local y `postgres:16-alpine`; nunca usan la base de desarrollo.

```bash
bash packages/db/scripts/test-tenant-onboarding.sh
bash packages/db/scripts/test-tenant-license-integration.sh
npm run test:subscriptions --workspace packages/db
bash packages/db/scripts/test-tenant-access.sh
```

### 8.3 Comandos por corte (desde la raíz)

```bash
npm run db:generate          # C1
npm run typecheck
npm run test
bash ops/harness/verify.sh
git diff --check
```

C1 y todo corte que toque `packages/` exige `typecheck` limpio en `apps/web` **y** `apps/bot`.

### 8.4 Recorrido manual (base local, sin MP ni emails reales)

1. Registrar un consultorio de prueba: sin pedir tarjeta, "te quedan 30 días".
2. Registrar otro con la misma cuenta (después de quitarle la membresía): sin prueba.
3. Mover `endsAt` **solo en el consultorio creado para esto** y ver las franjas: más de 3 días, último tramo,
   vencida con el cobro apagado y con el cobro prendido.
4. Entrar como `STAFF` antes y después del vencimiento. Como titular con la prueba vencida: quitar un acceso y
   pausar el bot funcionan; agregar o editar, no.
5. Con el dominio y un Mercado Pago simulado, como en el recorrido de la PR #127: autorizar sin prueba, primer cobro
   rechazado, devolución total y baja durante la prueba. Mirar la franja y Suscripción de la titular y de `STAFF` (a,
   c, d, e).
6. `trial-extend` sin y con `--apply`.
7. Celular (375 px), teclado y tema oscuro en la franja y en Suscripción.
8. Borrar por id lo creado.

---

## 9. Notas de deploy

1. Alta pública (`NUTRIBOT_PUBLIC_ONBOARDING_ENABLED`) y cobro (`ARZIUM_SUBSCRIPTIONS_ENABLED`) **apagados** durante
   todos los deploys de esta HU. Se pueden publicar juntos o PR por PR (§7); la migración va con el primero.
2. Deploy habitual (respaldo, `migrate`, `up -d`). Después, solo lectura:

   ```sql
   -- 1. Completos sin exención ni prueba: 0 filas.
   SELECT t.id FROM "Tenant" t
    WHERE t."billingExemptAt" IS NULL
      AND EXISTS (SELECT 1 FROM "Agenda" a WHERE a."tenantId" = t.id AND a."isPrimary")
      AND NOT EXISTS (SELECT 1 FROM "TenantTrial" x WHERE x."tenantId" = t.id);
   -- 2. Exentos: los consultorios que ya operaban, con legacy-tenant.
   SELECT id, "billingExemptAt" FROM "Tenant" WHERE "billingExemptAt" IS NOT NULL;
   -- 3. Cobro apagado: 0 filas o enabledAt nulo.
   SELECT * FROM "SubscriptionBillingSwitch";
   ```

   Si la 1 trae filas, parar y decidir con el usuario caso por caso.
3. Planes: `list --mode live`; crear el mensual sin prueba **con el precio vigente** y `--default`; después
   `deactivate --mode live --code mensual`.
4. Con los cinco PR de esta HU publicados, publicar la HU-037 (medios de pago por consultorio, #128), con su propia
   migración. **El alta sigue apagada hasta acá** (D1): sin esa HU, el bot de cualquier consultorio nuevo informa los
   medios de pago fijos en el código.
5. Habilitar el alta y `docker compose up -d`. Registrar a Daiana (D1) y comprobar su `TenantTrial`.
6. Emails de la HU-030: `ARZIUM_RESEND_API_KEY` y `ARZIUM_LICENSE_NOTICE_FROM`. **Antes** del paso 8: si no,
   los avisos de 72 h no salen.
7. Publicar la HU-038 (#134): sin ella, casi ninguna acción rechazada explica que el consultorio está en solo lectura.
8. **Al menos 72 horas antes** del fin de la primera prueba (`SELECT min("endsAt") FROM "TenantTrial";`),
   HU-031 habilita el cobro: primero las variables de MP, `ARZIUM_SUBSCRIPTIONS_ENABLED=true` al final, y
   `docker compose up -d` recrea web **y** bot juntos. Comprobar la consulta 3. Si se hace más tarde, no se
   corta a nadie: rige D3 y el primer cobro se demora.
9. **Primer checkout real:** en la base, `trialLength` = días redondeados y
   `nextPaymentDate >= firstChargeNotBefore`. Buscar `trial_mismatch` y `first_charge_mismatch` en
   `SubscriptionEvent`. El día del cobro, confirmar que llega `APPROVED` antes de las 24 h; si se rechaza, que salga el
   aviso y corran las 48 h. Repetirlo con la primera titular que vuelva con días pagos (D11).
10. **Emergencia:** `ARZIUM_SUBSCRIPTIONS_ENABLED=false` y `up -d` de los dos. Todos vuelven a operar, sin
   excepciones; al prender, otras 72 h para todos.

---

## 10. Decisiones validadas

El usuario aceptó P1–P4 el 2026-12-22 y P5–P10 el 2026-12-23. El diseño ya las sigue. Las D1–D11 están en la HU,
sección 8. El 2026-12-23 también aprobó los textos nuevos de la HU: primer cobro rechazado, cancelar cuando ya no
queda prueba, cambio rechazado por solo lectura, los de D11, la franja de P8 y los dos de P9.

| # | Tema | Decisión |
|---|---|---|
| **P1** | Si una titular con una promoción (`allowTrial`) carga la tarjeta **durante** la prueba de Numa, ¿se suman los días? D6 dice "siempre después de la prueba". | **No.** Paga al terminar la prueba; la promoción queda sin usar para un alta posterior. Afecta C4. |
| **P2** | ¿Cuándo deja de ser exento un consultorio existente que se suscribe? | **Con la primera cobertura verificada** (cobro aprobado o prueba de promoción), no al autorizar: si la tarjeta falla, no pierde el acceso que tenía. Es para siempre: si después cancela o se le devuelve el pago, rige la HU-030. |
| **P3** | El texto "Tu prueba gratis terminó. Suscribite…" al rechazar un cambio: ¿en todas las acciones? Hoy hay unas 90 guardas de escritura y solo 10 usos del mensaje común (`withReauth`, 9 acciones). | **En esos 10, más la franja fija en todo el panel.** El resto conserva su mensaje de hoy: es la HU-038 (#134), que el usuario decidió hacer después de esta y antes de prender el cobro. |
| **P4** | Cobro apagado con un consultorio que ya pagó y se quedó sin cobertura: ¿opera? | **Sí, siempre:** tampoco puede pagar. P6 quitó la excepción que había para el exento que se suscribió y se dio de baja. |
| **P5** | ¿Qué cobros rechazados dan las 48 horas de gracia? | **Solo los que seguían a una prueba o a un período pagado.** Quien se suscribe ya suspendido recupera el acceso solo con el cobro verificado. Aclarado a `imleticio` en la PR #127. |
| **P6** | Con el cobro global apagado, ¿se corta a alguien? | **A nadie, sin excepciones** (fila 5 de §4.2). Por lo mismo, las 72 horas al prenderlo valen para todos (fila 6). |
| **P7** | Si Arzium le asigna una promoción (`allowTrial`) a quien canceló y todavía tiene días pagos, ¿se suma a esos días (D11)? | **No, como en P1.** Paga cuando terminan los días pagos y la promoción queda sin usar. Si espera a que terminen, usa las dos cosas enteras. |
| **P8** | Quien se suscribe con el consultorio ya en solo lectura (a): ¿cuánto se espera el primer cobro antes de avisarle, y qué ve mientras tanto? | **24 horas desde que autoriza**, como el margen de D5. La franja dice: "**El consultorio está en solo lectura.** Mercado Pago autorizó la suscripción. Estamos esperando la confirmación del primer cobro." |
| **P9** | Después de una devolución total (c), ¿cómo vuelve a operar? La suscripción sigue viva en Mercado Pago y no hay forma de pedirle un cobro ya. | **Dos pasos con los botones que ya existen:** cancelar y volver a suscribirse, que cobra al autorizar. La pantalla lo explica y dice que, si no hace nada, el acceso vuelve con el próximo cobro. |
| **P10** | Si a quien se suscribe ya suspendida le rechazan ese primer cobro, ¿le llega un email? El rechazo no da las 48 horas (P5). | **Sí**, contra la recomendación: "Sí, mandarle un mail. Por si cerró la página antes de enterarse." Uno por primer cobro, sin repetirlo en los reintentos y sin tocar el de suspensión (§4.7). Vale también si se rechaza dentro de las 72 horas de D3, con el texto que ya estaba aprobado. |

### 10.1 A confirmar

Solo el texto del email de P10 (HU, §4.4), antes del PR 3.

---

## 11. Riesgos

- **Primer cobro después de una prueba, y valores de `free_trial` distintos de 7 días:** nunca se vieron en
  sandbox (§4.5). Lo cubren el rechazo por `trial_mismatch`, el control de primer cobro anticipado, el margen y
  la gracia de la HU-030 y el paso 9 de §9.
- **Muchos días pagos (D11):** con el plan mensual son 31 o 32 como mucho. Con un plan de 3, 6 o 12 meses el
  `free_trial` podría ser de meses, y eso nadie lo probó. Si MP lo rechaza no se cobra nada y conserva el acceso, pero
  no puede volver a suscribirse hasta que falte menos. Verificarlo antes de ofrecer esos planes.
- **Autorizar días después de crear el checkout:** S9 se midió con 5 minutos de diferencia. Si MP contara
  distinto y adelantara el cobro, se cancela al detectarlo.
- **Falla de la base al leer la puerta:** hoy el gate falla cerrado y muestra "Suscripción pendiente" hasta el
  próximo pedido (`onboarding-subscription-access.ts:19-21`, HU-026). No se cambia: sin base tampoco cargan los
  permisos. Las escrituras, en cambio, devuelven el error habitual.
- **Un cobro que Mercado Pago confirma más de 24 h después de autorizar:** la titular puede recibir el aviso de
  suspensión aunque haya pagado (defecto a). Se corrige solo al verificarlo; el paso 9 de §9 mide cuánto tarda de
  verdad.
- **Devolución con el cobro siguiente rechazado:** la gracia se vuelve a juzgar recién en la próxima sincronización de
  cobros (10 minutos), como en la HU-030. En ese rato puede operar aunque se haya devuelto todo.
- **Otra rama que cambie `readTenantLicenseFacts` o los avisos antes del PR 3:** C3 cambia lo que devuelve esa
  función. Traer `develop` antes de cada PR y correr `typecheck` en web y bot.
- **Bot caído al prender el cobro:** nadie se corta y no corren los avisos hasta que arranque.
- **Una consulta más por escritura del panel y por mensaje enviado** (consultorio e interruptor, por clave
  primaria). Sin caché a propósito: un pago o una extensión valen en el acto.

## 12. Fuera de alcance

Lo de la HU §5. Tampoco: `auto_recurring.start_date`, pantalla de extensiones, historial de encendidos del
cobro, ni cambios en los planes por migración.
