-- AlterTable
ALTER TABLE "TenantSubscription" ADD COLUMN     "renewalRejectedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "SubscriptionCharge" ADD COLUMN     "firstVerifiedRejectedAt" TIMESTAMP(3);
