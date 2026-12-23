# SDD · HU-036 · Prueba gratis de 30 días sin tarjeta

HU: `docs/hu-prueba-sin-tarjeta.md` (validada 2026-12-22; el 2026-12-23 cambiaron D1, D3 y D5 y se agregaron D10 y
D11).
Issue [#124](https://github.com/senkuch4n/nutri-bot/issues/124) · responsable
`senkuch4n` · **lleva migración** · **bloqueada para implementar hasta que la HU-030 (#73) esté en
`develop`**.

## 0. Base del diseño y qué revalidar

| Ref | Commit | Uso |
|---|---|---|
| `origin/feat/hu-030-control-licencia` | `730367b75551ee16505b3dae598abe04b3c9bd96` | Base del diseño, **desactualizada**. Todas las citas `path:línea` de esta SDD son de este commit: sirven para encontrar la función, no la línea. |
| La misma rama, PR [#127](https://github.com/senkuch4n/nutri-bot/pull/127) | `9573ce5e800b5a8f2cc36b6ce1488ef70b69a1af` | Última versión leída (2026-12-23). Tiene cambios pedidos: se va a seguir moviendo. |
| `origin/develop` | `5935a97b963693dae42e103a5793850f102eb9ae` | El resto. Lo que tiene de más sobre la base de la HU-030 (`ce4adb1`) no toca archivos de esta HU. |

**No se rediseñó sobre la rama nueva.** Se revalida una sola vez, antes de C1, con la HU-030 y
`fix/cobro-mes-impago-y-portal` ya en `develop`.

### 0.1 Cambios conocidos

| # | Cambio | Estado | Qué significa acá |
|---|---|---|---|
| 1 | `TenantLicenseFacts` suma `enrolled` (`6c0f6b9`): sin una suscripción autorizada, `resolveTenantLicense` devuelve `not_enrolled` **antes de mirar ninguna prueba**. | En `9573ce5` | La exención y la prueba de Numa se evalúan **primero** (§4.2). Si no, ninguna prueba sin tarjeta vence. Reemplaza el filtro por `authorizedAt` de §4.4. |
| 2 | Cancelar conserva la prueba de MP (`9c5120e`). `trialEndsAt` es ahora el más tardío de **todas** las suscripciones y `status` puede ser el de un checkout sin autorizar. | En `9573ce5` | Dejar afuera a las alineadas canceladas (§4.4). El margen y la gracia salen de la suscripción autorizada, nunca de un checkout abierto después de cancelar (aclarado en la PR #127). |
| 3 | **Margen de 24 h** después de `paidUntil` y de `trialEndsAt`, sin `SUSPENDED`, si no está cancelada ni hay un rechazo verificado. | Pedido en la PR #127 | Es el de D5 y ahora vale también para las renovaciones. **Se reutiliza.** |
| 4 | **Gracia de 48 h también en el primer cobro**, desde el primer rechazo verificado y con aviso (hoy `applyRenewalGrace` exige un cobro aprobado antes). | Pedido y aclarado en la PR #127 | Es la de D5. **Se reutiliza.** Solo si el cobro rechazado seguía a una prueba o a un período pagado (P5). |
| 5 | **Avisos de 72, 48 y 24 h** solo en prueba o cancelada. Con la suscripción activa, solo rechazo y suspensión. `SUSPENDED` sale también si no queda ninguna fecha de cobertura. | Pedido en la PR #127 | §4.7 suma la prueba de Numa, las 72 h de D3 y el texto del cobro si ya cargó la tarjeta (D10). |
| 6 | **La titular suspendida puede** quitar accesos, desconectar y pausar: `removeTeamMemberAction`, `disconnectWhatsAppAction`, `disconnectGoogleAction`, `disconnectMercadoPagoAction` y `setBotPausedAction`. Agregar, conectar y editar siguen bloqueados. | Pedido en la PR #127 | Vale igual con la prueba vencida (§5). |
| 7 | **Regla X11 de la HU-029c** (el usuario, 2026-12-23: "desde que se cobra"). Un cobro confirmado hasta 24 h después del fin de la cobertura anterior, o de la prueba, encadena el mes exacto a ese fin. Confirmado más tarde, el mes empieza en la confirmación (`approvedAt`). Antes encadenaba siempre y pagaba el mes viejo. | En curso, rama `fix/cobro-mes-impago-y-portal` | Primer mes pago (§4.5). El fin de la prueba es el `trialEndsAt` de la suscripción (`F`), no el de la prueba de Numa. |

**Si al mergear falta 3, 4, 5 o 6, parar y avisar.** No se construyen en esta HU.

### 0.2 Antes de empezar C1

1. `git diff 730367b origin/develop -- packages/core/src/tenant-license.ts packages/core/src/tenant-license-notices.ts packages/core/src/subscription-billing.ts packages/db/domain/subscriptions.ts packages/db/domain/tenant-license-notices.ts packages/db/prisma apps/bot/src/workers.ts apps/web/src/lib/onboarding-subscription-gate.ts apps/web/src/lib/tenant-context.ts apps/web/src/components/shell/license-notice-banner.tsx`.
2. Confirmar: forma de `resolveTenantLicense` y `readTenantLicenseFacts`; nombre del motivo del margen; que la gracia
   mire el `trialEndsAt` de la suscripción (así vale también para D11); unicidad
   `TenantLicenseNoticeDelivery_dedupe_key`; última migración (la nueva va después); quién llama a
   `getTenantAccess` (§5).
3. Ajustar C2, C3 y C5 a lo mergeado y actualizar las citas.

### 0.3 Lo que cambia la HU-036

Prueba propia y su registro, exención, límite de 72 h (D3), avisos sin suscripción y texto del cobro (D10),
primer cobro al terminar la prueba (D4) o los días pagos (D11), días gratis solo por promoción (D6), puerta del
panel, textos y extensión (D7).
La PR #127 le deja dos cosas más: el mensaje claro cuando se rechaza un cambio por solo lectura (§6.4) y no
cortar a nadie con el cobro global apagado (§4.2, fila 5; P6).

**No** construye el margen de 24 h, la gracia de 48 h ni el criterio de los avisos previos: son de la HU-030.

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
| N3 | Exento = `Tenant.billingExemptAt` no nulo. Un consultorio sin fila ni marca (alta a medias, fixtures) se comporta **como hoy en la HU-030**. | La exención no se deduce de "no tiene suscripción". |
| N4 | La habilitación del cobro es un dato de la base (`SubscriptionBillingSwitch`). **La escribe solo el bot**; la política de licencia lee solo la base, nunca la variable. | Un único escritor y un único lector: web y bot no pueden discrepar (§4.4). |
| N5 | El primer cobro se corre con `free_trial`. La suscripción se guarda como una prueba de MP común (`trialGranted`, `trialLength = N`, `DAYS`) más `firstChargeNotBefore`: el fin de lo que el consultorio ya tenía. Una fila con esa marca es **alineada**. | Un solo mecanismo para D4 y D11. Esta HU no toca `trial_mismatch`, `resolveTrialEnd`, el estado `TRIALING` ni el cálculo del período pagado. |
| N6 | Un checkout alineado no se recrea mientras ese fin no llegue ni cambie: MP cuenta desde la **creación** (S9), así que la fecha no se mueve. | "Retomar un checkout viejo". Reemplaza a la regla de 1 hora de DP1 solo para estos. |
| N7 | Los días de prueba de un plan se dan **solo** con una oferta `allowTrial` sin usar. | D6 vale aunque el plan de 7 días siga activo; no depende del orden del deploy. |
| N8 | Sin cambios en los puntos de corte de la HU-030 ni en sus excepciones para la titular suspendida: panel, portal, bot, outbox y crons ya consultan `getTenantAccess`. | Alcanza con cambiar lo que devuelve. |
| N9 | El margen de 24 h y la gracia de 48 h (D5) son los de la HU-030. Acá no hay constantes ni cálculos propios. | Una sola regla para el primer cobro y las renovaciones. |
| N10 | `trialGranted` no se renombra: quiere decir "se pidió `free_trial`", no "tuvo una prueba". Fue una prueba de verdad solo si `firstChargeNotBefore` es nulo. | Existe desde la HU-029 y renombrarla rompería al binario viejo durante el deploy. Con ese filtro, una alineada no cuenta como prueba usada (D9) ni gasta una oferta. |
| N11 | El fin que se usa (`entitledUntil`, §4.4) nunca sale de una alineada. | Cancelar y volver muchas veces no acumula el día de redondeo (D11). |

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

Una sola migración: `numa_trials` (después de `20261206002029_tenant_license_notices`).

### 3.1 Prisma

```prisma
model Tenant {
  // … existente
  /// HU-036: consultorio con el registro completo antes de publicar la prueba. No vence.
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

model TenantLicenseNoticeDelivery {
  // … existente, salvo:
  tenant         Tenant              @relation(fields: [tenantId], references: [id], onDelete: Restrict)
  /// HU-036: null = aviso de la prueba de Numa, sin suscripción.
  subscriptionId String?
  subscription   TenantSubscription? @relation(fields: [subscriptionId, tenantId], references: [id, tenantId], onDelete: Cascade)
}
```

`onDelete: Restrict` en `usedBy` es intencional: `forget-pending` no puede borrar a quien ya usó la prueba.

### 3.2 SQL (generar con `--create-only`, comparar y agregar CHECK y backfill)

Comparado con la salida de `prisma migrate diff` entre los dos schemas (sin base): coincide, salvo los CHECK y
el backfill, que van a mano.

```sql
ALTER TABLE "Tenant" ADD COLUMN "billingExemptAt" TIMESTAMP(3);
ALTER TABLE "TenantSubscription" ADD COLUMN "firstChargeNotBefore" TIMESTAMP(3);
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

```ts
export const NUMA_TRIAL_MS = 30 * 24 * 3_600_000;        // D2
export const BILLING_ENABLED_GRACE_MS = 72 * 3_600_000;  // D3
export const NUMA_TRIAL_MAX_REMAINING_DAYS = 90;         // tope de una extensión (= tope de un plan)

export type OwnAccessFacts = {
  /** Marca de exento Y todavía sin cobertura verificada de una suscripción. */
  exempt: boolean;
  /** Última habilitación del cobro. null = apagado: no se corta a nadie (P6). Va siempre, haya prueba o no. */
  billingEnabledAt: Date | null;
  trial: null | { startedAt: Date; endsAt: Date };
};
/** { exempt: false, billingEnabledAt: new Date(0), trial: null }: cobro prendido hace mucho; rige la HU-030. */
export const NO_OWN_ACCESS: OwnAccessFacts;

/** max(trial.endsAt, billingEnabledAt + 72 h); sin prueba de Numa, solo lo segundo. null = apagado: sin límite. */
export function numaAccessDeadline(own: OwnAccessFacts): Date | null;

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

`resolveNumaTrialStage`, en este orden. El margen y la gracia salen de lo que exporte la HU-030 (N9):

1. Exento → `none`.
2. Con la tarjeta cargada y sin rechazo; vale también para una promoción sin prueba de Numa (D10):
   - `TRIALING` con `F = facts.trialEndsAt` y `at < F` → `card_ready` (`endsAt` = fin de la prueba de Numa; si ya
     pasó o no hay, `F`);
   - `TRIALING` después de `F`, o autorizada sin prueba, con el cobro sin verificar y el acceso vigente (margen o
     límite de D3) → `confirming_charge`.
3. Cobro apagado: con prueba de Numa y `at < endsAt` → `running` con `urgent: false`; si no → `none`.
4. Primer cobro rechazado (`PAST_DUE` y `paidUntil` nulo): dentro de la gracia o del límite de D3 →
   `charge_rejected` (`endsAt` = el más tardío); después → `none`: rige la suspensión de la HU-030.
5. Sin `trial`, o ya pagó (`paidUntil` no nulo o `ACTIVE`): rige la HU-030 → `none`.
6. Límite de D3 posterior al fin de la prueba y `at < límite` → `deadline`.
7. `at < endsAt` → `running`, `urgent` si faltan 72 h o menos.
8. `ended` (`alreadyUsed` = `endsAt` igual a `startedAt`).

### 4.2 Política de licencia (`packages/core/src/tenant-license.ts:17`)

```ts
export type TenantLicense =
  | { mode: "full"; reason: "not_enrolled" | "exempt" | "billing_off" }
  | { mode: "full"; reason: "numa_trial" | "billing_deadline"; endsAt: Date }
  // HU-030. "charge_pending" es el margen de 24 h: usar el nombre que le ponga esa HU.
  | { mode: "full"; reason: "trial" | "paid" | "grace" | "charge_pending"; endsAt: Date }
  | { mode: "read_only"; reason: "suspended" | "trial_ended" };

export function resolveTenantLicense(
  facts: TenantLicenseFacts | null, at: Date, own: OwnAccessFacts = NO_OWN_ACCESS,
): TenantLicense;
```

`TenantLicenseFacts` es el de la HU-030, con su `enrolled`. Con `own` por defecto rige la HU-030 sin
diferencias. `endsAt` sigue existiendo en todo acceso con fin: el outbox lo usa para cortar a mitad de envío
(`apps/bot/src/workers.ts:112`).

**Orden obligatorio:** en `9573ce5` la función empieza por `enrolled` y, si es falso, devuelve `not_enrolled`. Esa
salida pasa a la fila 9: si queda primera, un consultorio sin tarjeta nunca vence.

**Tabla de verdad.** `P` = `paidUntil`; `F` = `trialEndsAt`, los dos según §4.4; `T` = fin de la prueba
de Numa; `E` = habilitación del cobro; `L` = max(`T`, `E` + 72 h) o, sin prueba de Numa, `E` + 72 h. Gana la
**primera** fila que se cumple; todos los finales son excluidos (`at < fin`). Esta HU agrega las filas 2, 4, 5, 6 y
10; el resto es de la HU-030.

| # | Condición | Resultado | `endsAt` |
|---|---|---|---|
| 1 | `at < P`, con cualquier estado (también cancelada o con otro checkout) | `full` · `paid` | `P` |
| 2 | Exento (y nunca tuvo cobertura verificada) | `full` · `exempt` | — |
| 3 | `at < F`, también con una promoción cancelada | `full` · `trial` | `F` |
| 4 | `at < T` | `full` · `numa_trial` | `T` |
| 5 | El cobro está apagado, para cualquier consultorio (P6) | `full` · `billing_off` | — |
| 6 | `at < L` | `full` · `billing_deadline` | `L` |
| 7 | No cancelada, sin rechazo verificado y dentro de las 24 h posteriores a `F` o `P` | `full` · `charge_pending` | `F` o `P` + 24 h |
| 8 | No cancelada y con el primer rechazo verificado hace menos de 48 h: de una renovación **o del primer cobro después de una prueba** (P5) | `full` · `grace` | rechazo + 48 h |
| 9 | Sin una suscripción autorizada (`enrolled: false`) y sin prueba de Numa | `full` · `not_enrolled` | — |
| 10 | Prueba de Numa, nunca pagó y sin un cobro rechazado (`PAST_DUE`) | `read_only` · `trial_ended` | — |
| 11 | El resto | `read_only` · `suspended` | — |

Casos que salen de la tabla (todos con test):

| Caso | Filas | Resultado |
|---|---|---|
| Prueba vencida sin tarjeta (`enrolled: false`) | 10 | `trial_ended`, no `not_enrolled`. |
| Checkout abierto o abandonado durante la prueba | 4 | No cuenta: sigue en prueba. |
| Alineada y cancelada antes de `F` | 4, 6, 10 | Acceso hasta `T` (o `L`); el día de redondeo no se conserva. |
| Alineada, cancelada y con otro checkout sin autorizar | 4, 6, 10 | Igual: sin margen de 24 h, porque no hay ningún cobro en camino. |
| Primer cobro sin verificar después de `F` | 7 | Margen de 24 h. Sin noticias al vencer, solo lectura. |
| Primer cobro rechazado después de `F` | 8 (6 si `L` es posterior), después 11 | 48 h desde el primer rechazo verificado, aunque se verifique con el margen ya vencido. Después `suspended`, como una renovación. |
| Cancela dentro de esas 48 h | 6 o 10 | Cancelar no da gracia (HU-030): solo lectura en el acto, salvo que siga `L`. |
| Autorizada sin prueba, cobro sin verificar | 6 o 10 | Solo lectura, salvo que siga vigente `L`. |
| Autorizada con la prueba ya vencida y cobro rechazado | 6 u 11 | Sin gracia: no seguía a una prueba ni a un período pagado (P5). |
| Exento con autorización y cobro pendiente o rechazado | 2 | Sigue exento hasta la primera cobertura verificada (P2), aunque la HU-030 ya lo cuente como `enrolled`. |
| Exento con su único pago devuelto por completo | 2 | Vuelve a exento: la HU-030 recalcula `paidUntil` a nulo. |
| Pagó, canceló y se quedó sin cobertura, también si antes era exento | 5, 6 y después 11 | Con el cobro apagado opera (P6). Al prenderlo, 72 h y después la regla de la HU-030. |
| Canceló con días pagos y volvió a suscribirse (D11) | 1, 3, 7 y 8, después 11 | Como una renovación: sin corte hasta `F`, 24 h de margen y 48 h si se rechaza. |
| La misma, cancelada otra vez antes de `F` | 1, después 11 | Acceso hasta `P`; el día de redondeo no se conserva. |
| La misma, con el pago de esos días devuelto | 11 (2 si era exento) | `F` deja de contar (§4.4). |
| Cobro apagado y prendido de nuevo | 5 → 6 | `E` cambia; otras 72 h, para todos. |

### 4.3 `packages/db/domain/tenantTrial.ts` (nuevo) y registro

```ts
type Db = Pick<Prisma.TransactionClient, "tenantTrial" | "tenantSubscription">;

/** Prueba usada por el consultorio o la persona: TenantTrial, o MP con trialGranted y authorizedAt, sin las
 *  alineadas (N10). Sin `mode` mira los dos. Reemplaza a priorTrialUsed (subscriptions.ts:329). */
export async function hasUsedTrial(db: Db, who: { userId: string; tenantId?: string; mode?: BillingMode }): Promise<boolean>;

/** Dentro de la transacción del registro. Idempotente por PK. */
export async function startTenantTrial(tx: Prisma.TransactionClient, input: { tenantId: string; userId: string; now: Date }): Promise<void>;

/** Para la puerta del panel: exento o con fila de prueba (vigente o vencida). */
export async function hasOwnPanelAccess(tenantId: string): Promise<boolean>;
```

`provisionOnboardedClinic(input, now = new Date())` (`tenantOnboardingProvisioning.ts:9`): después de crear la
agenda (`:55-58`), en la misma transacción, llama a `startTenantTrial`. No hace falta otro lock: la función ya
toma `FOR UPDATE` sobre `User` (`:16-19`), que serializa dos registros de la misma persona, y sobre el
consultorio (`:24-28`). El reintento sale por `existing` (`:40`) sin tocar la prueba. Si falla la prueba,
se revierte el registro entero.

`tenantTrial.ts` no importa `subscriptions.ts` (evita el ciclo).

### 4.4 Hechos de licencia y habilitación del cobro (`packages/db/domain/subscriptions.ts`)

```ts
export type TenantLicenseRecord = {
  subscription: (TenantLicenseFacts & { id: string }) | null;
  own: OwnAccessFacts;
  /** Hasta cuándo puede usar Numa sin pagar otra vez (D4, D11). null = no le queda nada. */
  entitledUntil: Date | null;
};
/** `db` permite leer dentro de una transacción. */
export async function readTenantLicenseFacts(tenantId: string, mode?: BillingMode, db?: Prisma.TransactionClient): Promise<TenantLicenseRecord>; // :1617
export async function getTenantAccess(tenantId: string, at: Date): Promise<TenantLicense>;                        // :1633, misma firma

/** Solo el bot. Escribe si el estado cambió; `enabledAt` no se mueve en un reinicio. */
export async function syncSubscriptionBillingSwitch(deps?: SubscriptionDeps): Promise<"enabled" | "disabled" | "unchanged">;
```

`readTenantLicenseFacts`: a los hechos de la HU-030 (solo cuentan las suscripciones autorizadas; hoy lo resuelve
`enrolled`, §0.1) les suma `tenant.findUnique` (`billingExemptAt`, `trial`) y
`subscriptionBillingSwitch.findUnique({ mode })`. Después:

- `entitledUntil` = lo más tardío entre el fin de la prueba de Numa, el `trialEndsAt` de las suscripciones **no
  alineadas** (por ejemplo, una promoción cancelada) y el `paidUntil` de todas. Un pago devuelto ya no está en
  `paidUntil`: no da días. Las 72 h de D3 no cuentan: extienden el acceso, no lo gratis.
- `exempt` = marca no nula **y** ninguna suscripción con `paidUntil`, ni con `trialEndsAt` si no es alineada.
- `billingEnabledAt` se completa siempre, haya prueba de Numa o no (P6).
- Una alineada aporta su `trialEndsAt` solo si no está cancelada (no conserva el día de redondeo) y
  `firstChargeNotBefore <= entitledUntil`. Si se devolvió el pago que la respaldaba, deja de dar acceso; para volver
  antes de ese cobro tiene que cancelarla y suscribirse de nuevo.
- Una `TRIALING` alineada a **días pagos** se informa como `ACTIVE`; la base guarda `TRIALING`. Es la que tiene un
  `firstChargeNotBefore` que no coincide con el fin de ninguna prueba. Con eso, la política, los avisos y la pantalla
  la tratan como una renovación sin código propio (D11).
- Una falla de lectura se propaga: no se interpreta como exento ni como vencido.

**Por qué no hay carrera entre web y bot.** La variable la leen los dos procesos, pero solo el bot la
traduce a la base y la licencia consulta solo la base:

- Prender: `createMany({ skipDuplicates: true })` y `updateMany({ where: { mode, enabledAt: null } })`. Un
  reinicio o dos corridas simultáneas no mueven la hora.
- Apagar, o quedar mal configurado: `updateMany({ where: { mode, enabledAt: { not: null } }, data: { enabledAt: null } })`.
- Hasta que el bot lo registra, el cobro cuenta como apagado: nadie se corta antes de tiempo.
- El instante de D3 es el del registro (arranque del bot, con reintento cada 2 minutos).
- **Límite aceptado:** apagar y prender sin que el bot arranque en el medio no cuenta como un ciclo. La
  variable se cambia siempre con `docker compose up -d` de web y bot (§9).

`getTenantSubscriptionGate` (`:1640`) y la pantalla siguen usando la variable: deciden si se puede **pagar**,
no si se puede **usar**.

### 4.5 Checkout y sincronización (`packages/db/domain/subscriptions.ts`)

`free_trial` verificado en sandbox (`docs/mp-suscripciones-sandbox.md`):

| Valor | Qué se vio |
|---|---|
| `7 days` | Creación, lectura y autorización; `next_payment_date` = creación + 7 días (S1, S9, S15). |
| `1 months` | Solo creación y lectura, `first_invoice_offset: 30` (S1, S16). |
| Otros (1, 13, 30 días…) | **No hay resultado registrado.** El paso 8 preveía `1 days`, pero el informe no trae evidencia. |

Tampoco se vio nunca un primer cobro **después** de una prueba. El usuario decidió no correr más sandbox:
se aceptan los enteros por la misma forma (`frequency` entero + `days`), con las defensas de abajo y la
revisión del primer caso real (§9).

Lo que sigue vale igual para la prueba (D4) y para los días pagos (D11): cambia solo de dónde sale `entitledUntil`.

**Alta** (`startWithContext`, `:464`; `createOrAdoptCheckout`, `:566`):

1. `startTenantSubscription` recibe además `expectsDeferredCharge?: boolean` (la pantalla mostró un primer cobro
   futuro). Si es `true` y ya no le queda nada → error nuevo `first_charge_changed`, sin tocar MP. Solo puede
   rechazar: las fechas salen de la base. Evita un cobro inmediato a quien dejó la pantalla abierta.
2. Paso 4 (`:488`): se abandona la `PENDING` con `restart` **o** si es alineada y está vieja: llegó
   `firstChargeNotBefore`, o `entitledUntil` ya es otro (una devolución o un cobro que entró tarde). Misma
   `abandonPending`.
3. Paso 5 (`:521-526`): la prueba del plan se decide solo por la oferta (N7).
4. **Inmediatamente antes del `POST`** (entre `:583` y `:586`, con el lease tomado y sin nada vivo en MP),
   `deferFirstCharge(ctx, row)` relee `entitledUntil`:
   - futuro → guarda `trialGranted: true`, `trialLength: freeDaysUntil(...)`, `trialUnit: "DAYS"`,
     `firstChargeNotBefore: entitledUntil`;
   - pasado o nulo, y la fila venía alineada → la deja sin prueba;
   - otro caso → no cambia nada.

   Va ahí, y no al crear la fila, porque una `PENDING` sin `checkoutUrl` puede reintentarse días después. La
   fila guarda lo que se pidió: `trial_mismatch` (`subscription-billing.ts:330-341`) sigue exacto y también
   valida lo que se adopta por búsqueda.
5. Una promoción no se suma a lo que le queda (P1 con la prueba; P7 con días pagos). `offerUsed` (`:342`) ignora las
   filas alineadas para no gastarla.

**Retomar** (`resumePendingCheckout`, `:852`), si la fila es alineada (se decide antes de `isCheckoutStale`):

- Vigente → la URL guardada, sin llamar a MP (N6).
- Vieja (punto 2) → `not_found`. La pantalla se refresca con la fecha nueva o con el cobro al autorizar. No se
  recrea en silencio un checkout que cobra en otra fecha.

`isCheckoutStale` no cambia: queda para las promociones.

**Primera autorización** (`applySnapshot`, `:1030-1044`), si la fila es alineada:

- **Nunca antes:** si `entitledUntil` ya no es `firstChargeNotBefore`, o MP informa un primer cobro anterior
  (`nextPaymentDate < firstChargeNotBefore`, con 60 s de tolerancia por relojes), se cancela en MP después del commit y
  queda `REJECTED` / `first_charge_mismatch`. El control de la fecha de MP va también en `finalizeCheckout` (`:686`),
  antes de dar la URL, y no aplica si la autorización ya es posterior al fin.
- **Autorizada después del fin** (pestaña de MP que quedó abierta): `trialEndsAt: null`. El acceso vuelve con
  el cobro verificado, como toda suscripción con la prueba vencida. "Cuándo autorizó" = el menor entre
  `lastModified` y ahora, para que un webhook demorado no castigue a quien llegó a tiempo.
- En los demás casos `resolveTrialEnd` ya devuelve `F` = `next_payment_date`.

**Cancelar y volver muchas veces (D11).** `entitledUntil` no se mueve con cada vuelta (N11): el primer cobro queda
siempre entre ese fin y un día después. El redondeo regala, como mucho, un día por cada mes pagado.

**Primer mes pago** (regla nueva de X11, §0.1; esta HU no la implementa):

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

**Vista** (`getTenantSubscriptionView`, `:357`): agrega `numaTrial: NumaTrialStage`, `firstChargeAt: Date | null`
(si se suscribe ahora: `deferredChargeAt(entitledUntil, now)`) y `accessUntil: Date | null` (para confirmar la
cancelación: el límite de D3; con el cobro apagado, el fin de la prueba; en una promoción, `F`; `null` si ya pasó).
Con `null`, la confirmación avisa que queda en solo lectura; con `stage` `none`, valen los textos de hoy. Si le queda
algo por usar, `trialEligible` es `false` en todos los planes. `trialUsed` pasa a usar `hasUsedTrial`. `subscription.status` sale de §4.4 (una alineada a
días pagos se ve `ACTIVE`) y el "pagado hasta" es el del consultorio, no el de la última suscripción: hoy un
checkout abandonado lo esconde.

Se extrae de `abandonClaimed` (`:824-843`) la escritura final, sin cambiar su efecto:

```ts
export async function markCheckoutAbandoned(
  tx: Prisma.TransactionClient, row: Pick<TenantSubscription, "id" | "tenantId" | "mercadoPagoPreapprovalId">,
  input: { now: Date; topic: "panel_restart" | "trial_extension"; reason: string },
): Promise<void>;
```

### 4.6 Promociones y plan público (D6)

`isTrialEligible({ planHasTrial, offer })` (`subscription-billing.ts:215`): pierde `priorTrialUsed`; `true`
solo con prueba en el plan y `offer.allowTrial && !offer.used`. Ningún exento recibe días sin oferta.

El plan se reemplaza por script, sin código nuevo: `list`, `create … --default` sin `--trial` y con otro
`code`, y `deactivate --code mensual`. Las suscripciones existentes tienen copia de sus términos y no cambian.

### 4.7 Avisos

`pickTenantLicenseNotices(facts: TenantLicenseFacts | null, at, own = NO_OWN_ACCESS)`
(`tenant-license-notices.ts:11`). De la HU-030 vienen (§0.1) el criterio de los avisos previos (solo en prueba o
cancelada), el silencio durante el margen, el aviso de rechazo del primer cobro y `SUSPENDED` después de la
gracia. Esta HU suma solo:

- Exento, cobro apagado, o sin suscripción autorizada ni prueba → `[]`.
- La prueba de Numa y las 72 h de D3 cuentan como "en prueba", también sin suscripción pero nunca con una activa:
  los avisos previos se miden contra `L`. `SUSPENDED` no sale antes de `L` en ningún caso.
- Con la tarjeta cargada (`TRIALING`) los avisos previos se miden contra `F`, aunque `L` sea posterior, y dicen
  cuándo y cuánto se le cobra. Vale también para una promoción sin prueba de Numa (D10).
- Con el primer cobro en verificación o rechazado no sale "suscribite": ya cargó la tarjeta.
- Quien volvió con días pagos (D11) llega como `ACTIVE`: sin avisos previos ni textos de prueba. Si se le rechaza el
  primer cobro, sale el aviso de renovación de la HU-030.
- Los `kind` y la forma del aviso no cambian: la deduplicación `(tenant, mode, kind, effectiveAt, recipient)`
  sigue igual. Extender o prender el cobro cambia `effectiveAt`, así que los avisos se recalculan solos.

`describeTenantLicenseNotice(notice, trial?: { stage: NumaTrialStage; priceText: string | null; timeZone: string })`:
sin `trial`, o con `stage` `none`, los textos de la HU-030; si no, los de la HU §4.4. El rechazo del primer cobro
es el `RENEWAL_REJECTED` de la HU-030 con el texto de `charge_rejected`: el de esa HU habla de una renovación. Sin
plan por defecto, `priceText` es `null` y se omite "de {precio}".

`packages/db/domain/tenant-license-notices.ts`:

```ts
/** Franja, pantalla y emails. priceText: suscripción abierta o plan público por defecto. */
export async function getTenantTrialStatus(tenantId: string, at: Date): Promise<{
  stage: NumaTrialStage; readOnly: boolean; priceText: string | null; timeZone: string;
}>;
```

El barrido de titulares (`:54`) pasa a `tenant: { OR: [{ subscriptions: { some: { mode } } }, { trial: { isNot: null } }] }`
y guarda `subscriptionId: record.subscription?.id ?? null` (`:77`). La relectura antes de enviar (`:102-108`)
usa los hechos nuevos: si cargó la tarjeta o se extendió la prueba, el aviso viejo queda `STOPPED`.

### 4.8 Extender una prueba (D7): subcomando de `packages/db/scripts/tenant-access.ts`

```
trial-extend --email <operador> --tenant <id> --days <1-90> --reason "<texto>" [--apply]
```

Mismo patrón que `support-grant`: dry-run por defecto, `DATABASE_URL` explícita, `requireActiveOperator`,
`validateSupportReason` y salida en una línea (`previousEndsAt`, `newEndsAt`, `pending_checkout`). En una
transacción:

1. Lock consultivo `tenant-subscription:<id>` y `FOR UPDATE` de `TenantTrial` y de la suscripción abierta (un
   webhook puede estar autorizándola). Sin fila → `Tenant has no Numa trial.`
2. Suscripción abierta y autorizada → `Tenant has an authorized subscription.`; nada cambia.
3. `PENDING` con lease vigente → `Checkout in progress; retry in a minute.`
4. Nuevo fin = max(`endsAt`, ahora) + días × 24 h. Si faltan más de 90 días → rechazo.
5. Con `--apply`: `PENDING` sin autorizar → `markCheckoutAbandoned` (`trial_extension`); actualiza `endsAt` e
   inserta `TenantTrialExtension`.

El checkout viejo no se cancela en MP (el contenedor `migrate` no tiene el token). Si igual se autoriza, la
regla actual `authorized_after_abandon` (`subscriptions.ts:993-997`) lo cancela. Queda un caso extremo: un
checkout **sin** prueba, abierto antes de la extensión y autorizado después, cobra al autorizar; ese pago se
registra y da su mes.

El operador no puede tener membresía (regla de la HU-025): no sirve la cuenta de Google de una titular.

---

## 5. Llamadores afectados

Citas en `730367b`. "Sin cambios" = hereda el resultado nuevo de `getTenantAccess`.

**`apps/web`**

| Dónde | Efecto |
|---|---|
| `src/lib/onboarding-subscription-gate.ts:14-16` | **Cambia:** `pending` + `hasOwnPanelAccess` → `verified`. |
| `src/middleware.ts:44`, `src/lib/tenant-context.ts:59` | Sin cambios: usan esa puerta. En prueba, vencida o exento → `operational`, también `STAFF` y soporte. |
| `src/lib/onboarding-access-adapter.ts:44,54` | Sin cambios. |
| `src/lib/tenant-context.ts:134-137` (y sus guardas `:149`, `:163`, `:176`) | Mismo corte. **Cambia** el mensaje al rechazar (§6.4). |
| `src/app/(panel)/ajustes/{team-actions.ts:18,whatsapp/actions.ts:30,actions.ts:187,197,334}` | Sin cambios: las cinco acciones que la HU-030 exceptúa siguen permitidas con la prueba vencida. |
| `src/app/inicio/actions.ts:6,61,82-83,98-99` | **Cambia:** usa `getPanelSubscriptionGate`; si queda en solo lectura, va a `/ajustes/suscripcion`. |
| `src/lib/onboarding-server.ts:46` | Sin cambios: llama a `provisionOnboardedClinic(input)`. |
| `src/components/access-gate-screen.tsx:26-37`, `onboarding-signup-form.tsx:20-27` | **Cambia:** texto de los 30 días. |
| `src/components/shell/license-notice-banner.tsx:8-37` | **Cambia** (§6.2). |
| `src/app/(panel)/layout.tsx:11`, `src/app/(suscripcion)/layout.tsx:22` | Sin cambios: ya muestran la franja. |
| `src/app/(suscripcion)/ajustes/suscripcion/{page.tsx:19,actions.ts:42,subscription-model.ts,subscription-screen.tsx}` | **Cambia** (§6.3). |
| `src/app/(panel)/ajustes/page.tsx:89-94,113` | Sin cambios de lógica: el estado ya llega resuelto por la vista. |
| `src/app/(portal)/portal/diario/actions.ts:19` | Sin cambios: el diario se bloquea con la solo lectura. |

**`apps/bot`**

| Dónde | Efecto |
|---|---|
| `src/workers.ts:185-201` y `:300-302` | **Cambia:** `runSubscriptionBillingSwitch` al arrancar (antes que el resto) y cada 2 minutos. |
| `src/workers.ts:111-113` (outbox), `:354` (recordatorios) | Sin cambios. |
| `src/conversation.ts:218,886` | Sin cambios: solo responde al pedido del enlace al portal. |
| `src/license-notice-worker.ts:35` | Sin cambios: el dominio arma los textos. |

**`packages/db`**

| Dónde | Efecto |
|---|---|
| `domain/tenant-license-notices.ts:37-38,54,69-79,102-108` | **Cambia** (§4.7). |
| `domain/subscriptions.ts:329-348,377,394-398,416-443,464-526,566-586,686-705,824-843,852-871,1030-1044,1617-1634` | **Cambia** (§4.4, §4.5). |
| `domain/tenantOnboardingProvisioning.ts:9,55-59` | **Cambia** (§4.3). |
| `scripts/{tenant-license,tenant-onboarding,tenant-subscriptions,tenant-access}.integration.ts` | Sumar casos (§8.2). |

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
| `OWNER`, `confirming_charge` | Nada. |
| `OWNER`, `charge_rejected` | "No pudimos cobrar tu suscripción…", con la fecha y hora en que pierde el acceso y tono de aviso. |
| `OWNER`, `none` | Los avisos de la HU-030, sin cambios. |
| `STAFF` | Solo con `readOnly`: el aviso sin importes (D8). |
| Soporte | Nada (igual que hoy). |

Ícono y texto en todos los casos; tono neutro cuando no es urgente. Quien volvió con días pagos (D11) está en `none` y
sin avisos: no ve franja.

### 6.3 Ajustes → Suscripción

`buildScreenModel` recibe la vista ampliada. No hay componentes nuevos: se suman textos a los estados actuales.

| Suscripción | `stage` | Estado de pantalla |
|---|---|---|
| Ninguna, abandonada o cancelada | `running` / `deadline` sin vencer | `offer` · **Cargar tarjeta** · `expectsDeferredCharge: true` |
| Ninguna, abandonada o cancelada | `deadline` vencida / `ended` | `offer` · **Suscribirme** |
| `PENDING` sin autorizar | `running` / `deadline` sin vencer | `pending_checkout` con "Tu prueba sigue hasta…" |
| `PENDING` alineada y vieja | cualquiera | `offer` · **Suscribirme** (el alta abandona la vieja) |
| `PENDING` sin prueba | prueba terminada | `pending_checkout` actual |
| `TRIALING` | `card_ready` | `trialing`; cancelar informa `accessUntil` |
| `TRIALING` o `PENDING` autorizada | `confirming_charge` | "Tu prueba terminó y estamos confirmando…", sin botón |
| `TRIALING` o `PENDING` autorizada | otro (sin acceso y cobro sin verificar) | `awaiting_first_charge` actual |
| `PAST_DUE` | `charge_rejected` | `past_due` actual, más hasta cuándo conserva el acceso |
| Cancelada o abandonada, con días pagos (D11) | `none` | `offer` con la fecha del primer cobro (sin "Cancelaste…" si lo último fue un checkout abandonado) · **Volver a suscribirme** · `expectsDeferredCharge: true` |
| Cancelada, con una promoción sin terminar | `none` | `offer` con el texto "En prueba, sin tarjeta" · **Cargar tarjeta** · `expectsDeferredCharge: true` |
| `PENDING` alineada a días pagos | `none` | `pending_checkout` con "Tenés pagado hasta…" |
| `TRIALING` alineada a días pagos | `none` | `active` actual: llega como `ACTIVE` |
| El resto | `none` | Como hoy |

Debajo del botón, durante la prueba o con días pagos, el texto de la validación de $ 0. Error nuevo en
`SUBSCRIPTION_TEXT.errors`: `first_charge_changed`, con el texto de §4.6 de la HU.

### 6.4 Cambio rechazado por solo lectura

`TenantAccessError` acepta un mensaje opcional para la persona. `requireWritableLicense` lo completa según
`reason`: `trial_ended` o `suspended`, los dos textos de §4.6 de la HU; para `STAFF`, el de D8 en los dos casos.
`withReauth` (`src/lib/reauth.ts:13`) lo usa como `error` y, en ese caso, no manda a `/inicio`. Alcance: P3
(§10). Las cinco acciones exceptuadas por la HU-030 no llegan a este rechazo.

### 6.5 Mensajes del bot

Ninguno nuevo.

---

## 7. Checklist por cortes

Nueve cortes de hasta unas 400 líneas cambiadas, en este orden, un commit o PR por corte. Con el cobro
apagado, `develop` queda publicable después de cada uno. **Prerrequisito:** §0 revalidado y turno de
migración tomado.

### C1 · Esquema y comienzo de la prueba (~350)

- [ ] `packages/db/prisma/schema.prisma`: §3.1.
- [ ] `packages/db/prisma/migrations/<ts>_numa_trials/migration.sql`: §3.2, SQL revisado; `pg_dump` antes de aplicar en dev.
- [ ] `packages/core/src/numa-trial.ts` + `.test.ts`: constantes; export en `index.ts`.
- [ ] `packages/db/domain/tenantTrial.ts` + `.test.ts`: `hasUsedTrial`, `startTenantTrial`, `hasOwnPanelAccess`; export en `domain/index.ts` y en `package.json` (`./domain/tenantTrial`).
- [ ] `packages/db/domain/tenantOnboardingProvisioning.ts`: iniciar la prueba.
- [ ] `packages/db/scripts/tenant-onboarding.integration.ts`: prueba única, reintento, concurrencia, reversión, segunda clínica y backfill.

### C2 · Política pura (~350)

- [ ] `numa-trial.ts`: límite, `freeDaysUntil`, `deferredChargeAt` y `resolveNumaTrialStage`.
- [ ] `packages/core/src/tenant-license.ts`: filas 2, 4, 5, 6 y 10 de §4.2, antes de la salida `not_enrolled`; la 5 vale para todos (P6). El margen y la gracia no se tocan: son de la HU-030.
- [ ] Tests: una prueba por fila de la tabla, bordes de ±1 ms y casos derivados. Los tests de la HU-030 pasan sin editarlos.

### C3 · Hechos, habilitación del cobro y puerta (~400)

- [ ] `packages/db/domain/subscriptions.ts`: `readTenantLicenseFacts` (suma `own` y `entitledUntil`, todavía sin lo pagado), `getTenantAccess`, `syncSubscriptionBillingSwitch`; tests.
- [ ] `packages/db/domain/tenant-license-notices.ts`: solo adaptar al tipo nuevo (sin avisos nuevos).
- [ ] `apps/bot/src/workers.ts` + `.test.ts`: `runSubscriptionBillingSwitch` (no se solapa, no loguea errores crudos). El resumen fuera de horario sigue siendo el último cron.
- [ ] `apps/web/src/lib/onboarding-subscription-gate.ts`, `src/app/inicio/actions.ts` y sus tests (`onboarding-guard-enforcement`, `tenant-context`, `middleware`, `inicio/actions`).
- [ ] `packages/db/scripts/tenant-license.integration.ts`: prueba, 72 h, ciclo apagado/prendido y otro consultorio intacto. Los casos de la HU-030 necesitan una fila de `SubscriptionBillingSwitch` prendida desde antes: sin ella, la fila 5 los deja operando.

### C4 · Checkout alineado y D6 (~400)

- [ ] `packages/core/src/subscription-billing.ts`: `isTrialEligible`, error `first_charge_changed`; tests.
- [ ] `packages/db/domain/subscriptions.ts`: `deferFirstCharge`, abandono de la vieja, `resumePendingCheckout`, controles de la primera autorización, `offerUsed`, `expectsDeferredCharge`; `subscriptions.test.ts`.
- [ ] `packages/db/scripts/tenant-subscriptions.integration.ts`: alta, autorización y primer cobro alineados.

### C5 · Avisos (~350)

- [ ] `packages/core/src/tenant-license-notices.ts` (solo lo que §4.7 suma; el criterio, el margen y el aviso de rechazo son de la HU-030) y textos de email en `NUMA_TRIAL_TEXT`; tests.
- [ ] `packages/db/domain/tenant-license-notices.ts`: `getTenantTrialStatus`, barrido y `subscriptionId` nulo; tests.
- [ ] `tenant-license.integration.ts`: aviso sin suscripción guardado y deduplicado.

### C6 · Registro, franja y mensaje de solo lectura (~350)

- [ ] `access-gate-screen.tsx`, `onboarding-signup-form.tsx` y tests (`access-screens`, `onboarding-signup-form`).
- [ ] `license-notice-banner.tsx` y test.
- [ ] `tenant-context.ts` (`TenantAccessError`, `requireWritableLicense`), `reauth.ts` y tests.

### C7 · Pantalla Suscripción (~350)

- [ ] `subscriptions.ts`: campos nuevos de la vista.
- [ ] `subscription-model.ts`, `subscription-screen.tsx`, `actions.ts` (`expectsDeferredCharge`) y tests (`page.test.tsx`, `actions.test.ts`).
- [ ] `SUBSCRIPTION_TEXT`: borrar lo que deje de usarse; las promociones conservan `offerTrial`.

### C8 · Volver a suscribirse con días pagos, D11 (~300)

Va aparte para que C4 y C7 no pasen de 400. El mecanismo ya está en C4: acá se suma lo pagado a `entitledUntil`. Hasta
este corte, quien canceló con días pagos paga al autorizar, como hoy.

- [ ] `packages/db/domain/subscriptions.ts`: en `readTenantLicenseFacts`, lo pagado, la alineada sin respaldo y el paso a `ACTIVE`; en la vista, el "pagado hasta" del consultorio; tests.
- [ ] `subscription-model.ts`, `subscription-screen.tsx` y `SUBSCRIPTION_TEXT`: oferta y checkout a medias con días pagos; tests.
- [ ] `packages/db/scripts/tenant-subscriptions.integration.ts`: pagar, cancelar, volver, primer cobro, varias vueltas y devolución.

### C9 · Extensión, documentación y recorrido (~350)

- [ ] `packages/db/scripts/tenant-access.ts` (uso y ayuda), `tenant-access.test.ts`, `tenant-access.integration.ts`; `markCheckoutAbandoned`.
- [ ] `deploy/README.md`: §9 y cómo extender una prueba.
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
| 5 | Una sola prueba por titular | `p-onb`: segundo consultorio con fin = inicio. `tenantTrial`: cuenta una prueba autorizada de MP. `inicio/actions`: va a Suscripción | C1, C3 |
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
| 17 | Retomar un checkout viejo | `subs`: 7 días después, misma URL y fecha, sin llamar a MP; con la prueba terminada, `not_found` | C4 |
| 18 | Cancelar antes del primer cobro | `subs`: sin cobros. `lic`: acceso hasta `T`, no hasta `F` | C2, C4 |
| 19 | Volver a suscribirse | `subs`: con 5 días pide 5, no 30 | C4 |
| 20 | Se suscribe en las últimas horas | `subs`: con 2 h pide 1 día. `lic` fila 3 entre `T` y `F` | C2, C4 |
| 21 | El primer cobro tarda | La regla se prueba en la HU-030. Acá, con prueba de Numa: `lic` fila 7 (23:59:59,999 y 24:00) y `pick` sin avisos en el margen | C2, C5 |
| 22 | El primer cobro es rechazado | La regla se prueba en la HU-030. Acá, con prueba de Numa: `lic` fila 8 (47:59:59,999 y 48:00) y después 11. `trial`: `charge_rejected` y después `none`. `pick` y `mail`: rechazo con fecha y hora; a las 48 h, `SUSPENDED` | C2, C5 |
| 23 | Regularizar | `page`: "se hace al autorizar", sin días. `p-lic`: autorizada = solo lectura; cobro aprobado = completo, con el mes desde la confirmación | C3, C7 |
| 24 | Existente sigue exento | Migración sobre base con consultorio completo, a medias y `legacy-tenant`. `lic` fila 2; `pick`: `[]` | C1, C2 |
| 25 | Un exento mira la suscripción | `subs`: `PENDING` y abandonada → `exempt` | C3 |
| 26 | No se acumulan pruebas | `subs`: plan de 7 días y prueba usada → sin `free_trial` | C4 |
| 27 | Un exento se suscribe | `subs`: sin oferta → sin `free_trial`; con `allowTrial` → sí, una vez | C4 |
| 28 | No se extiende con autorizada | `p-acc`: error y ninguna fila cambia | C9 |
| 29 | Arzium extiende una prueba | `p-acc`: dry-run no escribe; `--apply` deja auditoría, abandona la `PENDING` y no toca a otros. `pick`: fechas nuevas | C5, C9 |
| 30 | Integrante que no es titular | `banner`: `STAFF` sin contador; en solo lectura, aviso sin importes. `actions`: no puede iniciar ni cancelar | C6, C7 |
| 31 | El navegador no decide | `actions`: ignora fechas y días extra; `expectsDeferredCharge` solo puede rechazar | C4, C7 |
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
| 44 | Se rechaza el primer cobro después de los días pagos | `lic` filas 1, 3, 7, 8 y 11. `p-subs`: 48 h y aviso de rechazo de la HU-030 | C8 |

Además (no son escenarios de la HU):

- `lic`: prueba vencida con `enrolled: false` → `trial_ended`, nunca `not_enrolled` (§0.1).
- `lic` y `subs`: alineada cancelada más un checkout sin autorizar → sin margen de 24 h.
- `subs`: MP informa un primer cobro anterior al fin → se cancela y queda `first_charge_mismatch`.
- `subs`: autorizada con la prueba vencida desde una pestaña vieja → sin acceso hasta el cobro.
- `subs`: `POST` ambiguo y reintento otro día → días recalculados.
- `subs`: `syncSubscriptionBillingSwitch` dos veces no mueve la hora; mal configurado = apagado.
- Falla de lectura de la prueba → error; nunca exento ni vencido.
- **Preservar:** los tests de la HU-030 y la HU-029 pasan sin cambios, salvo los de N7 y los mocks que ahora
  necesitan `tenant` y `subscriptionBillingSwitch` (prendido desde antes).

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
5. `trial-extend` sin y con `--apply`.
6. Celular (375 px), teclado y tema oscuro en la franja y en Suscripción.
7. Borrar por id lo creado.

---

## 9. Notas de deploy

1. HU-030 (con lo de §0.1) y `fix/cobro-mes-impago-y-portal` publicadas. Alta pública
   (`NUTRIBOT_PUBLIC_ONBOARDING_ENABLED`) y cobro (`ARZIUM_SUBSCRIPTIONS_ENABLED`) **apagados** durante el deploy de
   esta HU.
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
4. Publicar la HU-037 (medios de pago por consultorio, #128), con su propia migración. **El alta sigue apagada
   hasta acá** (D1): sin esa HU, el bot de cualquier consultorio nuevo informa los medios de pago fijos en el
   código.
5. Habilitar el alta y `docker compose up -d`. Registrar a Daiana (D1) y comprobar su `TenantTrial`.
6. Emails de la HU-030: `ARZIUM_RESEND_API_KEY` y `ARZIUM_LICENSE_NOTICE_FROM`. **Antes** del paso 7: si no,
   los avisos de 72 h no salen.
7. **Al menos 72 horas antes** del fin de la primera prueba (`SELECT min("endsAt") FROM "TenantTrial";`),
   HU-031 habilita el cobro: primero las variables de MP, `ARZIUM_SUBSCRIPTIONS_ENABLED=true` al final, y
   `docker compose up -d` recrea web **y** bot juntos. Comprobar la consulta 3. Si se hace más tarde, no se
   corta a nadie: rige D3 y el primer cobro se demora.
8. **Primer checkout real:** en la base, `trialLength` = días redondeados y
   `nextPaymentDate >= firstChargeNotBefore`. Buscar `trial_mismatch` y `first_charge_mismatch` en
   `SubscriptionEvent`. El día del cobro, confirmar que llega `APPROVED` antes de las 24 h; si se rechaza, que salga el
   aviso y corran las 48 h. Repetirlo con la primera titular que vuelva con días pagos (D11).
9. **Emergencia:** `ARZIUM_SUBSCRIPTIONS_ENABLED=false` y `up -d` de los dos. Todos vuelven a operar, sin
   excepciones; al prender, otras 72 h para todos.

---

## 10. Decisiones validadas

El usuario aceptó P1–P4 el 2026-12-22 y P5–P7 el 2026-12-23. El diseño ya las sigue. Las D1–D11 están en la HU,
sección 8. El 2026-12-23 también aprobó los textos nuevos de la HU: primer cobro rechazado, cancelar cuando ya no
queda prueba, cambio rechazado por solo lectura y los de D11.

| # | Tema | Decisión |
|---|---|---|
| **P1** | Si una titular con una promoción (`allowTrial`) carga la tarjeta **durante** la prueba de Numa, ¿se suman los días? D6 dice "siempre después de la prueba". | **No.** Paga al terminar la prueba; la promoción queda sin usar para un alta posterior. Afecta C4. |
| **P2** | ¿Cuándo deja de ser exento un consultorio existente que se suscribe? | **Con la primera cobertura verificada** (cobro aprobado o prueba de promoción), no al autorizar: si la tarjeta falla, no pierde el acceso que tenía. Si después cancela, rige la HU-030. |
| **P3** | El texto "Tu prueba gratis terminó. Suscribite…" al rechazar un cambio: ¿en todas las acciones? Hoy hay unas 96 guardas de escritura y solo 10 usan el mensaje común (`withReauth`). | **En esas 10, más la franja fija en todo el panel.** El resto conserva su error genérico. Cubrir todas es otra HU. |
| **P4** | Cobro apagado con un consultorio que ya pagó y se quedó sin cobertura: ¿opera? | **Sí, siempre:** tampoco puede pagar. P6 quitó la excepción que había para el exento que se suscribió y se dio de baja. |
| **P5** | ¿Qué cobros rechazados dan las 48 horas de gracia? | **Solo los que seguían a una prueba o a un período pagado.** Quien se suscribe ya suspendido recupera el acceso solo con el cobro verificado. Aclarado a `imleticio` en la PR #127. |
| **P6** | Con el cobro global apagado, ¿se corta a alguien? | **A nadie, sin excepciones** (fila 5 de §4.2). Por lo mismo, las 72 horas al prenderlo valen para todos (fila 6). |
| **P7** | Si Arzium le asigna una promoción (`allowTrial`) a quien canceló y todavía tiene días pagos, ¿se suma a esos días (D11)? | **No, como en P1.** Paga cuando terminan los días pagos y la promoción queda sin usar. Si espera a que terminen, usa las dos cosas enteras. |

### 10.1 A confirmar

Nada pendiente.

---

## 11. Riesgos

- **Primer cobro después de una prueba, y valores de `free_trial` distintos de 7 días:** nunca se vieron en
  sandbox (§4.5). Lo cubren el rechazo por `trial_mismatch`, el control de primer cobro anticipado, el margen y
  la gracia de la HU-030 y el paso 8 de §9.
- **Muchos días pagos (D11):** con el plan mensual son 31 o 32 como mucho. Con un plan de 3, 6 o 12 meses el
  `free_trial` podría ser de meses, y eso nadie lo probó. Si MP lo rechaza no se cobra nada y conserva el acceso, pero
  no puede volver a suscribirse hasta que falte menos. Verificarlo antes de ofrecer esos planes.
- **Autorizar días después de crear el checkout:** S9 se midió con 5 minutos de diferencia. Si MP contara
  distinto y adelantara el cobro, se cancela al detectarlo.
- **Falla de la base al leer la puerta:** hoy el gate falla cerrado y muestra "Suscripción pendiente" hasta el
  próximo pedido (`onboarding-subscription-access.ts:19-21`, HU-026). No se cambia: sin base tampoco cargan los
  permisos. Las escrituras, en cambio, devuelven el error habitual.
- **HU-030 en movimiento:** reescribe los mismos archivos que C2, C3 y C5, y D5 depende entera de ella. No empezar
  antes del merge ni sin revalidar (§0).
- **Bot caído al prender el cobro:** nadie se corta y no corren los avisos hasta que arranque.
- **Una consulta más por escritura del panel y por mensaje enviado** (consultorio e interruptor, por clave
  primaria). Sin caché a propósito: un pago o una extensión valen en el acto.

## 12. Fuera de alcance

Lo de la HU §5. Tampoco: `auto_recurring.start_date`, pantalla de extensiones, historial de encendidos del
cobro, ni cambios en los planes por migración.
