-- CreateEnum
CREATE TYPE "SupportAccessMode" AS ENUM ('READ_ONLY', 'READ_WRITE');

-- CreateEnum
CREATE TYPE "PlatformAuditAction" AS ENUM ('SUPPORT_REQUEST', 'GRANT_CREATED', 'GRANT_REVOKED', 'OPERATOR_GRANTED', 'OPERATOR_REVOKED');

-- CreateEnum
CREATE TYPE "SupportRequestKind" AS ENUM ('PAGE', 'ACTION', 'API');

-- CreateEnum
CREATE TYPE "SupportRequestOutcome" AS ENUM ('ALLOWED', 'DENIED_READ_ONLY', 'DENIED_BLOCKED');

-- CreateTable
CREATE TABLE "PlatformOperator" (
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "PlatformOperator_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "SupportGrant" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "mode" "SupportAccessMode" NOT NULL DEFAULT 'READ_ONLY',
    "reason" VARCHAR(200) NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupportGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformAuditEvent" (
    "id" BIGSERIAL NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorUserId" TEXT NOT NULL,
    "tenantId" TEXT,
    "grantId" TEXT,
    "action" "PlatformAuditAction" NOT NULL,
    "requestKind" "SupportRequestKind",
    "outcome" "SupportRequestOutcome",
    "method" VARCHAR(10),
    "path" VARCHAR(300),

    CONSTRAINT "PlatformAuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SupportGrant_userId_expiresAt_idx" ON "SupportGrant"("userId", "expiresAt");

-- CreateIndex
CREATE INDEX "SupportGrant_tenantId_expiresAt_idx" ON "SupportGrant"("tenantId", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "SupportGrant_id_tenantId_key" ON "SupportGrant"("id", "tenantId");

-- CreateIndex
CREATE INDEX "PlatformAuditEvent_tenantId_occurredAt_idx" ON "PlatformAuditEvent"("tenantId", "occurredAt");

-- CreateIndex
CREATE INDEX "PlatformAuditEvent_actorUserId_occurredAt_idx" ON "PlatformAuditEvent"("actorUserId", "occurredAt");

-- CreateIndex
CREATE INDEX "PlatformAuditEvent_grantId_occurredAt_idx" ON "PlatformAuditEvent"("grantId", "occurredAt");

-- AddForeignKey
ALTER TABLE "PlatformOperator" ADD CONSTRAINT "PlatformOperator_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportGrant" ADD CONSTRAINT "SupportGrant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "PlatformOperator"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportGrant" ADD CONSTRAINT "SupportGrant_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlatformAuditEvent" ADD CONSTRAINT "PlatformAuditEvent_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlatformAuditEvent" ADD CONSTRAINT "PlatformAuditEvent_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlatformAuditEvent" ADD CONSTRAINT "PlatformAuditEvent_grantId_fkey" FOREIGN KEY ("grantId") REFERENCES "SupportGrant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------------------------
-- HU-025 / 025d: invariantes que Prisma no modela. Conservarlas en migraciones futuras.
-- ---------------------------------------------------------------------------------------------

-- Ventana de soporte acotada (C1: máximo 7 días) e iniciada al crearse (no se pre-fecha ni se agenda).
ALTER TABLE "SupportGrant" ADD CONSTRAINT "SupportGrant_window_check"
  CHECK ("expiresAt" > "startsAt" AND "expiresAt" <= "startsAt" + INTERVAL '7 days');
ALTER TABLE "SupportGrant" ADD CONSTRAINT "SupportGrant_starts_check"
  CHECK ("startsAt" BETWEEN "createdAt" - INTERVAL '5 minutes' AND "createdAt" + INTERVAL '5 minutes');
ALTER TABLE "SupportGrant" ADD CONSTRAINT "SupportGrant_reason_check"
  CHECK (length(btrim("reason")) BETWEEN 3 AND 200 AND "reason" !~ '[\r\n]');
ALTER TABLE "SupportGrant" ADD CONSTRAINT "SupportGrant_revoked_check"
  CHECK ("revokedAt" IS NULL OR "revokedAt" >= "createdAt");
ALTER TABLE "PlatformOperator" ADD CONSTRAINT "PlatformOperator_revoked_check"
  CHECK ("revokedAt" IS NULL OR "revokedAt" >= "createdAt");

-- Forma de cada evento: un SUPPORT_REQUEST tiene consultorio, permiso, tipo, resultado y método; un evento de
-- permiso tiene consultorio y permiso sin datos de request; uno de operador no tiene ni consultorio ni permiso.
ALTER TABLE "PlatformAuditEvent" ADD CONSTRAINT "PlatformAuditEvent_shape_check" CHECK (
  CASE "action"
    WHEN 'SUPPORT_REQUEST' THEN "tenantId" IS NOT NULL AND "grantId" IS NOT NULL
      AND "requestKind" IS NOT NULL AND "outcome" IS NOT NULL AND "method" IS NOT NULL
    WHEN 'GRANT_CREATED' THEN "tenantId" IS NOT NULL AND "grantId" IS NOT NULL
      AND "requestKind" IS NULL AND "outcome" IS NULL AND "method" IS NULL AND "path" IS NULL
    WHEN 'GRANT_REVOKED' THEN "tenantId" IS NOT NULL AND "grantId" IS NOT NULL
      AND "requestKind" IS NULL AND "outcome" IS NULL AND "method" IS NULL AND "path" IS NULL
    ELSE "tenantId" IS NULL AND "grantId" IS NULL
      AND "requestKind" IS NULL AND "outcome" IS NULL AND "method" IS NULL AND "path" IS NULL
  END);
-- Nunca query string ni fragmento (defensa en la base además de auditPath).
ALTER TABLE "PlatformAuditEvent" ADD CONSTRAINT "PlatformAuditEvent_path_check"
  CHECK ("path" IS NULL OR ("path" LIKE '/%' AND "path" !~ '[?#\s]'));
-- El consultorio del evento es el del permiso (MATCH SIMPLE: con alguno nulo no se chequea).
ALTER TABLE "PlatformAuditEvent" ADD CONSTRAINT "PlatformAuditEvent_grant_tenant_fkey"
  FOREIGN KEY ("grantId", "tenantId") REFERENCES "SupportGrant" ("id", "tenantId")
  ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Auditoría append-only.
CREATE FUNCTION "platform_audit_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'PlatformAuditEvent is append-only' USING ERRCODE = '42501';
END $$;
CREATE TRIGGER "PlatformAuditEvent_no_update_delete" BEFORE UPDATE OR DELETE ON "PlatformAuditEvent"
  FOR EACH ROW EXECUTE FUNCTION "platform_audit_append_only"();
CREATE TRIGGER "PlatformAuditEvent_no_truncate" BEFORE TRUNCATE ON "PlatformAuditEvent"
  FOR EACH STATEMENT EXECUTE FUNCTION "platform_audit_append_only"();

-- Un permiso no se borra ni se edita: solo se revoca, una vez.
CREATE FUNCTION "support_grant_revoke_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'SupportGrant cannot be deleted' USING ERRCODE = '42501';
  END IF;
  IF OLD."revokedAt" IS NOT NULL OR NEW."revokedAt" IS NULL
     OR (to_jsonb(NEW) - 'revokedAt') IS DISTINCT FROM (to_jsonb(OLD) - 'revokedAt') THEN
    RAISE EXCEPTION 'SupportGrant can only be revoked once' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "SupportGrant_revoke_only" BEFORE UPDATE OR DELETE ON "SupportGrant"
  FOR EACH ROW EXECUTE FUNCTION "support_grant_revoke_only"();
CREATE TRIGGER "SupportGrant_no_truncate" BEFORE TRUNCATE ON "SupportGrant"
  FOR EACH STATEMENT EXECUTE FUNCTION "platform_audit_append_only"();
