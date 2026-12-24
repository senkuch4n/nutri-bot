-- HU-036: prueba propia de Numa (30 días sin tarjeta), consultorios exentos y habilitación del cobro por modo.
-- Todo es aditivo o relaja un NOT NULL: el binario anterior sigue andando hasta que se recrean los contenedores.

-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "billingExemptAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "TenantSubscription" ADD COLUMN     "firstChargeNotBefore" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "SubscriptionCharge" ADD COLUMN     "rejectedDebitDate" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "TenantLicenseNoticeDelivery" ALTER COLUMN "subscriptionId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "TenantTrial" (
    "tenantId" TEXT NOT NULL,
    "usedByUserId" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantTrial_pkey" PRIMARY KEY ("tenantId")
);

-- CreateTable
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

-- CreateTable
CREATE TABLE "SubscriptionBillingSwitch" (
    "mode" "BillingMode" NOT NULL,
    "enabledAt" TIMESTAMP(3),

    CONSTRAINT "SubscriptionBillingSwitch_pkey" PRIMARY KEY ("mode")
);

-- CreateIndex
CREATE UNIQUE INDEX "TenantTrial_usedByUserId_key" ON "TenantTrial"("usedByUserId");

-- CreateIndex
CREATE INDEX "TenantTrialExtension_tenantId_createdAt_idx" ON "TenantTrialExtension"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "TenantTrialExtension_actorUserId_idx" ON "TenantTrialExtension"("actorUserId");

-- AddForeignKey
ALTER TABLE "TenantTrial" ADD CONSTRAINT "TenantTrial_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantTrial" ADD CONSTRAINT "TenantTrial_usedByUserId_fkey" FOREIGN KEY ("usedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantTrialExtension" ADD CONSTRAINT "TenantTrialExtension_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "TenantTrial"("tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantTrialExtension" ADD CONSTRAINT "TenantTrialExtension_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantLicenseNoticeDelivery" ADD CONSTRAINT "TenantLicenseNoticeDelivery_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- HU-036: invariantes que Prisma no modela. Conservarlas en migraciones futuras.
ALTER TABLE "TenantTrial" ADD CONSTRAINT "TenantTrial_window" CHECK ("endsAt" >= "startedAt");
ALTER TABLE "TenantTrialExtension"
  ADD CONSTRAINT "TenantTrialExtension_forward" CHECK ("newEndsAt" > "previousEndsAt"),
  ADD CONSTRAINT "TenantTrialExtension_reason" CHECK (char_length(btrim("reason")) >= 3);
-- El primer cobro solo se corre con una prueba de Mercado Pago en días enteros (D4, D11).
ALTER TABLE "TenantSubscription" ADD CONSTRAINT "TenantSubscription_deferred_charge_days" CHECK (
  "firstChargeNotBefore" IS NULL OR ("trialGranted" AND "trialUnit" = 'DAYS' AND "trialLength" IS NOT NULL));

-- Backfill: los consultorios con el registro completo (tienen agenda principal, misma regla que loadOnboardedClinic)
-- y el original quedan exentos. Uno a medias no: empieza su prueba cuando lo termina.
UPDATE "Tenant" t SET "billingExemptAt" = CURRENT_TIMESTAMP
 WHERE t."id" = 'legacy-tenant'
    OR EXISTS (SELECT 1 FROM "Agenda" a WHERE a."tenantId" = t."id" AND a."isPrimary");
