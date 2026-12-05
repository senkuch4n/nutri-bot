-- CreateEnum
CREATE TYPE "SubscriptionChargeStatus" AS ENUM ('SCHEDULED', 'APPROVED', 'REJECTED', 'RECYCLING', 'CANCELLED', 'REFUNDED', 'CHARGED_BACK');

-- AlterTable
ALTER TABLE "TenantSubscription" ADD COLUMN     "paidUntil" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "SubscriptionCharge" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "mercadoPagoAuthorizedPaymentId" TEXT NOT NULL,
    "mercadoPagoPaymentId" TEXT,
    "status" "SubscriptionChargeStatus" NOT NULL,
    "mercadoPagoStatus" TEXT,
    "statusDetail" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL,
    "retryAttempt" INTEGER NOT NULL DEFAULT 0,
    "debitDate" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "periodStart" TIMESTAMP(3),
    "periodEnd" TIMESTAMP(3),
    "refundedAt" TIMESTAMP(3),
    "lastSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubscriptionCharge_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionCharge_mercadoPagoAuthorizedPaymentId_key" ON "SubscriptionCharge"("mercadoPagoAuthorizedPaymentId");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionCharge_mercadoPagoPaymentId_key" ON "SubscriptionCharge"("mercadoPagoPaymentId");

-- CreateIndex
CREATE INDEX "SubscriptionCharge_subscriptionId_debitDate_idx" ON "SubscriptionCharge"("subscriptionId", "debitDate");

-- CreateIndex
CREATE INDEX "SubscriptionCharge_tenantId_idx" ON "SubscriptionCharge"("tenantId");

-- CreateIndex
CREATE INDEX "SubscriptionCharge_status_approvedAt_idx" ON "SubscriptionCharge"("status", "approvedAt");

-- AddForeignKey
ALTER TABLE "SubscriptionCharge" ADD CONSTRAINT "SubscriptionCharge_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionCharge" ADD CONSTRAINT "SubscriptionCharge_subscriptionId_tenantId_fkey" FOREIGN KEY ("subscriptionId", "tenantId") REFERENCES "TenantSubscription"("id", "tenantId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- HU-029c: un período asignado tiene inicio y fin, y solo existe en cobros que se aprobaron alguna vez.
ALTER TABLE "SubscriptionCharge"
  ADD CONSTRAINT "SubscriptionCharge_period_pair" CHECK (("periodStart" IS NULL) = ("periodEnd" IS NULL)),
  ADD CONSTRAINT "SubscriptionCharge_period_order" CHECK ("periodEnd" IS NULL OR "periodEnd" > "periodStart"),
  ADD CONSTRAINT "SubscriptionCharge_period_needs_approval" CHECK ("periodStart" IS NULL OR "approvedAt" IS NOT NULL);
