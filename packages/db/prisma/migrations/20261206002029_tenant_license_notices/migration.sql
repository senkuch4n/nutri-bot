-- CreateEnum
CREATE TYPE "TenantLicenseNoticeDeliveryState" AS ENUM ('READY', 'SENDING', 'RETRYABLE', 'ACCEPTED', 'STOPPED');

-- CreateTable
CREATE TABLE "TenantLicenseNoticeDelivery" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "mode" "BillingMode" NOT NULL,
    "recipientId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "effectiveAt" TIMESTAMP(3) NOT NULL,
    "addressHash" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "state" "TenantLicenseNoticeDeliveryState" NOT NULL DEFAULT 'READY',
    "attempt" INTEGER NOT NULL DEFAULT 0,
    "firstAttemptAt" TIMESTAMP(3),
    "leaseUntil" TIMESTAMP(3),

    CONSTRAINT "TenantLicenseNoticeDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TenantLicenseNoticeDelivery_subscriptionId_tenantId_idx" ON "TenantLicenseNoticeDelivery"("subscriptionId", "tenantId");

-- CreateIndex
CREATE INDEX "TenantLicenseNoticeDelivery_recipientId_idx" ON "TenantLicenseNoticeDelivery"("recipientId");

-- CreateIndex
CREATE UNIQUE INDEX "TenantLicenseNoticeDelivery_dedupe_key" ON "TenantLicenseNoticeDelivery"("tenantId", "mode", "kind", "effectiveAt", "recipientId");

-- AddForeignKey
ALTER TABLE "TenantLicenseNoticeDelivery" ADD CONSTRAINT "TenantLicenseNoticeDelivery_subscriptionId_tenantId_fkey" FOREIGN KEY ("subscriptionId", "tenantId") REFERENCES "TenantSubscription"("id", "tenantId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantLicenseNoticeDelivery" ADD CONSTRAINT "TenantLicenseNoticeDelivery_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
