// HU-036 (SDD §4.3): prueba propia de Numa del consultorio. El acceso lo decide la política de licencia
// (packages/core), no este archivo. No importa subscriptions.ts (evita el ciclo).
import { NUMA_TRIAL_MS, type BillingMode } from "@nutri-bot/core";
import { prisma, type Prisma } from "../index";

type Db = Pick<Prisma.TransactionClient, "tenantTrial" | "tenantSubscription">;

/** Prueba usada por el consultorio o la persona (D9): TenantTrial, o Mercado Pago con trialGranted y authorizedAt, sin
 *  las suscripciones que solo corrieron el primer cobro (N10). Sin `mode` mira los dos. */
export async function hasUsedTrial(db: Db, who: { userId: string; tenantId?: string; mode?: BillingMode }): Promise<boolean> {
  const clinic = who.tenantId ? [{ tenantId: who.tenantId }] : []; // sin consultorio, solo lo que usó la persona
  const numa = await db.tenantTrial.findFirst({
    where: { OR: [{ usedByUserId: who.userId }, ...clinic] },
    select: { tenantId: true },
  });
  if (numa) return true;
  const mercadoPago = await db.tenantSubscription.findFirst({
    where: {
      mode: who.mode,
      trialGranted: true,
      authorizedAt: { not: null },
      firstChargeNotBefore: null,
      OR: [{ startedByUserId: who.userId }, ...clinic],
    },
    select: { id: true },
  });
  return mercadoPago !== null;
}

/** Dentro de la transacción del registro, con la titular y el consultorio bloqueados. Idempotente por PK. */
export async function startTenantTrial(
  tx: Prisma.TransactionClient,
  { tenantId, userId, now }: { tenantId: string; userId: string; now: Date },
): Promise<void> {
  if (await tx.tenantTrial.findUnique({ where: { tenantId }, select: { tenantId: true } })) return;
  // Quien ya usó la suya queda como con una prueba vencida (N2): endsAt = startedAt.
  const used = await hasUsedTrial(tx, { userId, tenantId });
  await tx.tenantTrial.create({
    data: {
      tenantId,
      usedByUserId: used ? null : userId,
      startedAt: now,
      endsAt: used ? now : new Date(now.getTime() + NUMA_TRIAL_MS),
    },
  });
}

/** Para la puerta del panel: exento o con fila de prueba (vigente o vencida). Si la base falla, tira. */
export async function hasOwnPanelAccess(tenantId: string): Promise<boolean> {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { billingExemptAt: true, trial: { select: { tenantId: true } } },
  });
  return tenant !== null && (tenant.billingExemptAt !== null || tenant.trial !== null);
}
