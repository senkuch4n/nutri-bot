-- CreateEnum
CREATE TYPE "DocumentKind" AS ENUM ('PLAN');

-- CreateEnum
CREATE TYPE "DocumentDesignStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "DocumentDesignOrigin" AS ENUM ('BLANK', 'SYSTEM_COPY', 'DESIGN_COPY');

-- AlterTable
ALTER TABLE "NutritionPlan" ADD COLUMN     "pdfDesignId" TEXT,
ADD COLUMN     "pdfDesignRevision" INTEGER;

-- CreateTable
CREATE TABLE "DocumentDesign" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "kind" "DocumentKind" NOT NULL DEFAULT 'PLAN',
    "name" TEXT NOT NULL,
    "status" "DocumentDesignStatus" NOT NULL DEFAULT 'ACTIVE',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "schemaVersion" INTEGER NOT NULL,
    "content" JSONB NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "origin" "DocumentDesignOrigin" NOT NULL,
    "sourceDesignId" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "updatedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "archivedAt" TIMESTAMP(3),

    CONSTRAINT "DocumentDesign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentAsset" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "mimeType" TEXT NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentDesignAsset" (
    "designId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "DocumentDesignAsset_pkey" PRIMARY KEY ("designId","assetId")
);

-- CreateIndex
CREATE INDEX "DocumentDesign_tenantId_kind_status_updatedAt_idx" ON "DocumentDesign"("tenantId", "kind", "status", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentDesign_id_tenantId_key" ON "DocumentDesign"("id", "tenantId");

-- CreateIndex
CREATE INDEX "DocumentAsset_tenantId_createdAt_idx" ON "DocumentAsset"("tenantId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentAsset_id_tenantId_key" ON "DocumentAsset"("id", "tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentAsset_tenantId_sha256_key" ON "DocumentAsset"("tenantId", "sha256");

-- CreateIndex
CREATE INDEX "DocumentDesignAsset_assetId_tenantId_idx" ON "DocumentDesignAsset"("assetId", "tenantId");

-- AddForeignKey
ALTER TABLE "NutritionPlan" ADD CONSTRAINT "NutritionPlan_pdfDesignId_tenantId_fkey" FOREIGN KEY ("pdfDesignId", "tenantId") REFERENCES "DocumentDesign"("id", "tenantId") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "DocumentDesign" ADD CONSTRAINT "DocumentDesign_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentAsset" ADD CONSTRAINT "DocumentAsset_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentDesignAsset" ADD CONSTRAINT "DocumentDesignAsset_designId_tenantId_fkey" FOREIGN KEY ("designId", "tenantId") REFERENCES "DocumentDesign"("id", "tenantId") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "DocumentDesignAsset" ADD CONSTRAINT "DocumentDesignAsset_assetId_tenantId_fkey" FOREIGN KEY ("assetId", "tenantId") REFERENCES "DocumentAsset"("id", "tenantId") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- HU-032a: un solo predeterminado por consultorio y tipo (Prisma no expresa índices parciales).
CREATE UNIQUE INDEX "DocumentDesign_default_per_tenant_kind_key"
  ON "DocumentDesign"("tenantId", "kind") WHERE "isDefault";

ALTER TABLE "DocumentDesign"
  ADD CONSTRAINT "DocumentDesign_name_check" CHECK (char_length("name") BETWEEN 1 AND 80 AND "name" = btrim("name")),
  ADD CONSTRAINT "DocumentDesign_archived_not_default_check" CHECK (NOT ("isDefault" AND "status" = 'ARCHIVED')),
  ADD CONSTRAINT "DocumentDesign_archived_at_check" CHECK (("status" = 'ARCHIVED') = ("archivedAt" IS NOT NULL)),
  ADD CONSTRAINT "DocumentDesign_revision_check" CHECK ("revision" >= 1),
  ADD CONSTRAINT "DocumentDesign_content_size_check" CHECK (octet_length("content"::text) <= 262144);

ALTER TABLE "DocumentAsset"
  ADD CONSTRAINT "DocumentAsset_mime_check" CHECK ("mimeType" IN ('image/png', 'image/jpeg')),
  ADD CONSTRAINT "DocumentAsset_size_check" CHECK ("byteSize" > 0 AND "byteSize" <= 2097152 AND "byteSize" = octet_length("data")),
  ADD CONSTRAINT "DocumentAsset_dims_check" CHECK ("width" BETWEEN 1 AND 3000 AND "height" BETWEEN 1 AND 3000),
  ADD CONSTRAINT "DocumentAsset_sha256_check" CHECK ("sha256" ~ '^[0-9a-f]{64}$');

-- La FK compuesta con tenantId NULL no se verifica (MATCH SIMPLE): un plan sin consultorio no puede tener diseño.
ALTER TABLE "NutritionPlan"
  ADD CONSTRAINT "NutritionPlan_pdf_design_check" CHECK (
    ("pdfDesignId" IS NULL) = ("pdfDesignRevision" IS NULL)
    AND ("pdfDesignId" IS NULL OR "tenantId" IS NOT NULL)
  );
