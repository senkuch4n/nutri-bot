// HU-025 / 025d (16.9.4). Correr solo vía test-support-access.sh, contra su Postgres descartable.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { decideTenantAccess } from "@nutri-bot/core";
import { PrismaClient } from "@prisma/client";
import { LEGACY_TENANT_ID, listActiveSupportGrants, loadAccessFacts, recordSupportRequest } from "../domain/tenantAccess";
import { createOrResumeTenantOnboarding } from "../domain/tenantOnboarding";

if (process.env.SUPPORT_ACCESS_DISPOSABLE !== "1" ||
    !/^postgresql:\/\/postgres:[a-f0-9]{36}@127\.0\.0\.1:\d+\/support_access$/.test(process.env.DATABASE_URL ?? "")) {
  throw new Error("Run test-support-access.sh for disposable PostgreSQL.");
}

const db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
after(() => db.$disconnect());

const cli = fileURLToPath(new URL("./tenant-access.ts", import.meta.url));
const tsx = import.meta.resolve("tsx");

function run(...args: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, ["--import", tsx, cli, ...args], {
    encoding: "utf8",
    env: { PATH: process.env.PATH, DATABASE_URL: process.env.DATABASE_URL, HOME: process.env.HOME },
  });
  return { status, stdout, stderr };
}
const snapshot = () => db.$queryRaw`SELECT
  (SELECT jsonb_agg(to_jsonb(u) ORDER BY id) FROM "User" u) AS users,
  (SELECT jsonb_agg(to_jsonb(m) ORDER BY "tenantId", "userId") FROM "TenantMembership" m) AS memberships,
  (SELECT jsonb_agg(to_jsonb(o) ORDER BY "userId") FROM "PlatformOperator" o) AS operators,
  (SELECT jsonb_agg(to_jsonb(g) ORDER BY id) FROM "SupportGrant" g) AS grants,
  (SELECT count(*)::int FROM "PlatformAuditEvent") AS audit,
  (SELECT count(*)::int FROM "Tenant") AS tenants`;
async function unchanged<T>(fn: () => Promise<T> | T): Promise<T> {
  const before = await snapshot();
  const result = await fn();
  assert.deepEqual(await snapshot(), before);
  return result;
}
async function rejects(message: string, ...args: string[]) {
  assert.deepEqual(await unchanged(() => run(...args, "--apply")), { status: 1, stdout: "", stderr: `${message}\n` });
}
async function sqlFails(sql: string, pattern: RegExp) {
  await assert.rejects(unchanged(() => db.$executeRawUnsafe(sql)), (error: unknown) => {
    assert.match(String((error as Error).message), pattern);
    return true;
  });
}
const access = async (userId: string) => decideTenantAccess(await loadAccessFacts(userId, new Date(), db));
const auditActions = async (userId: string) =>
  (await db.platformAuditEvent.findMany({ where: { actorUserId: userId }, orderBy: { id: "asc" }, select: { action: true } }))
    .map((e) => e.action);
const grantIdFrom = (stdout: string) => {
  const match = /^applied grant=(\S+) /.exec(stdout);
  assert.ok(match, `unexpected output: ${stdout}`);
  return match[1]!;
};

let legacyGrantId = "";

test("upgrade: la migración no toca filas existentes y arranca sin operadores", async () => {
  assert.equal(await db.user.count(), 6);
  assert.equal(await db.tenantMembership.count(), 3);
  assert.equal(await db.platformOperator.count(), 0);
  assert.equal(await db.supportGrant.count(), 0);
  assert.equal(await db.platformAuditEvent.count(), 0);
});

test("operator-grant: rechaza a quien tiene membresía, sin vincular o inexistente (C6)", async () => {
  await rejects("User has a clinic membership.", "operator-grant", "--email", "staff@example.test");
  await rejects("User is not linked.", "operator-grant", "--email", "unlinked@example.test");
  await rejects("User not found.", "operator-grant", "--email", "nadie@example.test");
});

test("operator-grant: dry-run no escribe; --apply crea el operador y audita OPERATOR_GRANTED", async () => {
  assert.deepEqual(await unchanged(() => run("operator-grant", "--email", "op@arzium.test")),
    { status: 0, stdout: "dry-run operators_granted=1\n", stderr: "" });
  assert.deepEqual(run("operator-grant", "--email", "op@arzium.test", "--apply"),
    { status: 0, stdout: "applied operators_granted=1\n", stderr: "" });
  assert.deepEqual(await auditActions("op"), ["OPERATOR_GRANTED"]);
  await rejects("Already an operator.", "operator-grant", "--email", "op@arzium.test");
});

test("operador sin permiso → support_no_grant; pending no lo lista", async () => {
  assert.deepEqual(await access("op"), { ok: false, reason: "support_no_grant" });
  const pending = run("pending");
  assert.equal(pending.status, 0);
  assert.ok(!pending.stdout.includes("op@arzium.test"));
});

test("grant (membresía) a un operador activo → rechazo (C6)", async () => {
  await rejects("User is a platform operator.", "grant", "--email", "op@arzium.test", "--tenant", LEGACY_TENANT_ID, "--role", "STAFF");
});

test("createOrResumeTenantOnboarding con un operador → tira y no deja Tenant nuevo (invariante 3)", async () => {
  await assert.rejects(
    unchanged(() => createOrResumeTenantOnboarding({ userId: "op", name: "Consultorio", timeZone: "America/Argentina/Buenos_Aires" })),
    /Platform operators cannot own a clinic/,
  );
});

test("support-grant: rechaza horas, motivo, tenant inexistente o sin agenda, y no-operador", async () => {
  const base = ["--email", "op@arzium.test", "--mode", "read-only", "--reason", "revisar turnos"];
  await rejects("Invalid hours.", "support-grant", ...base, "--tenant", LEGACY_TENANT_ID, "--hours", "169");
  await rejects("Invalid reason.", "support-grant", "--email", "op@arzium.test", "--mode", "read-only", "--reason", "ab", "--tenant", LEGACY_TENANT_ID);
  await rejects("Tenant not found.", "support-grant", ...base, "--tenant", "no-existe");
  await rejects("Tenant has no primary agenda.", "support-grant", ...base, "--tenant", "tenant-no-agenda");
  await rejects("User is not an active operator.", "support-grant", "--email", "staff@example.test", "--mode", "read-only", "--reason", "revisar", "--tenant", LEGACY_TENANT_ID);
});

test("support-grant: crea el permiso, da acceso de soporte acotado y audita GRANT_CREATED", async () => {
  const result = run("support-grant", "--email", "op@arzium.test", "--tenant", LEGACY_TENANT_ID, "--mode", "read-only", "--reason", "revisar turnos", "--apply");
  assert.equal(result.status, 0, result.stderr);
  legacyGrantId = grantIdFrom(result.stdout);
  assert.match(result.stdout, new RegExp(`tenant=${LEGACY_TENANT_ID} mode=READ_ONLY expiresAt=\\S+Z\\n$`));
  const row = await db.supportGrant.findUniqueOrThrow({ where: { id: legacyGrantId } });
  assert.equal(row.expiresAt.getTime() - row.startsAt.getTime(), 24 * 3_600_000);
  assert.equal(row.reason, "revisar turnos");

  const decision = await access("op");
  assert.deepEqual(decision, {
    ok: true,
    grant: { kind: "support", tenantId: LEGACY_TENANT_ID, grantId: legacyGrantId, mode: "READ_ONLY", expiresAt: row.expiresAt },
  });
  assert.equal(decision.ok && "role" in decision.grant, false);
  assert.deepEqual(await auditActions("op"), ["OPERATOR_GRANTED", "GRANT_CREATED"]);
  assert.deepEqual(await listActiveSupportGrants(LEGACY_TENANT_ID, new Date(), db), [{ mode: "READ_ONLY", expiresAt: row.expiresAt }]);
  assert.deepEqual(await listActiveSupportGrants("tenant-b", new Date(), db), []);
});

test("un solo permiso vigente por operador", async () => {
  await rejects("Operator already has an active grant.", "support-grant", "--email", "op@arzium.test", "--tenant", "tenant-b", "--mode", "read-write", "--reason", "otro motivo");
});

test("recordSupportRequest guarda el pathname sin query; audit lo lista", async () => {
  assert.equal(await recordSupportRequest({
    actorUserId: "op", tenantId: LEGACY_TENANT_ID, grantId: legacyGrantId, kind: "PAGE", method: "GET",
    path: "/pacientes/abc?token=secreto#x", outcome: "ALLOWED",
  }, db), true);
  const out = run("audit", "--tenant", LEGACY_TENANT_ID, "--since", "1h");
  assert.equal(out.status, 0);
  assert.match(out.stdout, /events=2\n/);
  assert.match(out.stdout, /GRANT_CREATED\top@arzium\.test\t/);
  assert.match(out.stdout, /SUPPORT_REQUEST\top@arzium\.test\t\S+\tPAGE\tALLOWED\tGET\t\/pacientes\/abc\n/);
  assert.ok(!out.stdout.includes("secreto"));
  // Un grant con el consultorio equivocado no se audita (FK compuesta): recordSupportRequest devuelve false.
  const err = console.error;
  console.error = () => {};
  try {
    assert.equal(await recordSupportRequest({
      actorUserId: "op", tenantId: "tenant-b", grantId: legacyGrantId, kind: "PAGE", method: "GET", path: "/", outcome: "ALLOWED",
    }, db), false);
  } finally {
    console.error = err;
  }
});

test("SupportGrant: CHECKs de ventana y motivo", async () => {
  await sqlFails(`INSERT INTO "SupportGrant" (id, "userId", "tenantId", reason, "startsAt", "expiresAt")
    VALUES ('g-8d', 'op', 'legacy-tenant', 'ocho dias', now(), now() + interval '8 days')`, /SupportGrant_window_check/);
  await sqlFails(`INSERT INTO "SupportGrant" (id, "userId", "tenantId", reason, "startsAt", "expiresAt")
    VALUES ('g-nl', 'op', 'legacy-tenant', E'con\\nsalto', now(), now() + interval '1 day')`, /SupportGrant_reason_check/);
  await sqlFails(`INSERT INTO "SupportGrant" (id, "userId", "tenantId", reason, "startsAt", "expiresAt")
    VALUES ('g-future', 'op', 'legacy-tenant', 'agendado', now() + interval '1 day', now() + interval '2 days')`, /SupportGrant_starts_check/);
});

test("SupportGrant: no se edita, no se borra, no se trunca", async () => {
  await sqlFails(`UPDATE "SupportGrant" SET reason = 'cambiado' WHERE id = '${legacyGrantId}'`, /42501|can only be revoked once/);
  await sqlFails(`UPDATE "SupportGrant" SET mode = 'READ_WRITE' WHERE id = '${legacyGrantId}'`, /42501|can only be revoked once/);
  await sqlFails(`UPDATE "SupportGrant" SET "expiresAt" = "expiresAt" + interval '1 hour' WHERE id = '${legacyGrantId}'`, /42501|can only be revoked once/);
  await sqlFails(`UPDATE "SupportGrant" SET "revokedAt" = now(), reason = 'cambiado' WHERE id = '${legacyGrantId}'`, /42501|can only be revoked once/);
  await sqlFails(`DELETE FROM "SupportGrant" WHERE id = '${legacyGrantId}'`, /42501|cannot be deleted/);
  await sqlFails(`TRUNCATE "SupportGrant" CASCADE`, /42501|append-only/);
});

test("PlatformAuditEvent: append-only y forma de cada evento", async () => {
  await sqlFails(`UPDATE "PlatformAuditEvent" SET path = '/otro'`, /42501|append-only/);
  await sqlFails(`DELETE FROM "PlatformAuditEvent"`, /42501|append-only/);
  await sqlFails(`TRUNCATE "PlatformAuditEvent"`, /42501|append-only/);
  await sqlFails(`INSERT INTO "PlatformAuditEvent" ("actorUserId", "tenantId", "grantId", action, "requestKind", outcome, method, path)
    VALUES ('op', 'legacy-tenant', '${legacyGrantId}', 'SUPPORT_REQUEST', 'PAGE', 'ALLOWED', 'GET', '/pacientes?x=1')`, /PlatformAuditEvent_path_check/);
  await sqlFails(`INSERT INTO "PlatformAuditEvent" ("actorUserId", "tenantId", "grantId", action, "requestKind", outcome, method, path)
    VALUES ('op', 'tenant-b', '${legacyGrantId}', 'SUPPORT_REQUEST', 'PAGE', 'ALLOWED', 'GET', '/')`, /PlatformAuditEvent_grant_tenant_fkey/);
  await sqlFails(`INSERT INTO "PlatformAuditEvent" ("actorUserId", "tenantId", action, "requestKind", outcome, method, path)
    VALUES ('op', 'legacy-tenant', 'SUPPORT_REQUEST', 'PAGE', 'ALLOWED', 'GET', '/')`, /PlatformAuditEvent_shape_check/);
  await sqlFails(`INSERT INTO "PlatformAuditEvent" ("actorUserId", "tenantId", action) VALUES ('op', 'legacy-tenant', 'OPERATOR_GRANTED')`,
    /PlatformAuditEvent_shape_check/);
});

test("support-revoke: revoca una vez; el permiso revocado no da acceso", async () => {
  assert.deepEqual(run("support-revoke", "--grant", legacyGrantId, "--apply"),
    { status: 0, stdout: "applied grants_revoked=1\n", stderr: "" });
  assert.deepEqual(await access("op"), { ok: false, reason: "support_no_grant" });
  assert.deepEqual(await listActiveSupportGrants(LEGACY_TENANT_ID, new Date(), db), []);
  await rejects("Grant already revoked.", "support-revoke", "--grant", legacyGrantId);
  await rejects("Grant not found.", "support-revoke", "--grant", "no-existe");
  await sqlFails(`UPDATE "SupportGrant" SET "revokedAt" = now() WHERE id = '${legacyGrantId}'`, /42501|can only be revoked once/);
  await sqlFails(`UPDATE "SupportGrant" SET "revokedAt" = NULL WHERE id = '${legacyGrantId}'`, /42501|can only be revoked once/);
  assert.deepEqual((await auditActions("op")).slice(-1), ["GRANT_REVOKED"]);
});

test("permiso vencido → sin acceso; no se puede revocar", async () => {
  await db.$executeRawUnsafe(`INSERT INTO "SupportGrant" (id, "userId", "tenantId", reason, "createdAt", "startsAt", "expiresAt")
    VALUES ('g-expired', 'op', 'legacy-tenant', 'viejo', now() - interval '10 days', now() - interval '10 days', now() - interval '9 days')`);
  assert.deepEqual(await access("op"), { ok: false, reason: "support_no_grant" });
  await rejects("Grant already expired.", "support-revoke", "--grant", "g-expired");
});

test("permiso de tenant-b: el contexto es tenant-b, nunca legacy-tenant (invariante 2)", async () => {
  const result = run("support-grant", "--email", "op@arzium.test", "--tenant", "tenant-b", "--mode", "read-write", "--reason", "revisar plan", "--hours", "2", "--apply");
  assert.equal(result.status, 0, result.stderr);
  const grantId = grantIdFrom(result.stdout);
  const decision = await access("op");
  assert.ok(decision.ok && decision.grant.kind === "support");
  assert.equal(decision.grant.tenantId, "tenant-b");
  assert.equal(decision.grant.kind === "support" && decision.grant.grantId, grantId);
  assert.deepEqual((await listActiveSupportGrants("tenant-b", new Date(), db)).map((g) => g.mode), ["READ_WRITE"]);
  assert.deepEqual(await listActiveSupportGrants(LEGACY_TENANT_ID, new Date(), db), []);
});

test("operator-revoke: revoca sus permisos vigentes y deja OPERATOR_REVOKED + GRANT_REVOKED", async () => {
  assert.deepEqual(run("operator-revoke", "--email", "op@arzium.test", "--apply"),
    { status: 0, stdout: "applied operators_revoked=1 grants_revoked=1\n", stderr: "" });
  assert.deepEqual((await auditActions("op")).slice(-2), ["GRANT_REVOKED", "OPERATOR_REVOKED"]);
  assert.deepEqual(await access("op"), { ok: false, reason: "no_membership" });
  assert.equal(await db.supportGrant.count({ where: { userId: "op", revokedAt: null, expiresAt: { gt: new Date() } } }), 0);
  await rejects("User is not an active operator.", "operator-revoke", "--email", "op@arzium.test");
});

test("operador revocado por SQL con permiso vigente → no_membership (invariante 5)", async () => {
  assert.equal(run("operator-grant", "--email", "op2@arzium.test", "--apply").status, 0);
  assert.equal(run("support-grant", "--email", "op2@arzium.test", "--tenant", LEGACY_TENANT_ID, "--mode", "read-write", "--reason", "revisar", "--apply").status, 0);
  assert.equal((await access("op2")).ok, true);
  await db.$executeRawUnsafe(`UPDATE "PlatformOperator" SET "revokedAt" = now() WHERE "userId" = 'op2'`);
  assert.deepEqual(await access("op2"), { ok: false, reason: "no_membership" });
  assert.deepEqual(await listActiveSupportGrants(LEGACY_TENANT_ID, new Date(), db), []);
});

test("dos permisos vigentes (defensa) → support_multiple_grants", async () => {
  await db.$executeRawUnsafe(`UPDATE "PlatformOperator" SET "revokedAt" = NULL WHERE "userId" = 'op2'`);
  await db.$executeRawUnsafe(`INSERT INTO "SupportGrant" (id, "userId", "tenantId", reason, "startsAt", "expiresAt")
    VALUES ('g-second', 'op2', 'tenant-b', 'segundo', now(), now() + interval '1 hour')`);
  assert.deepEqual(await access("op2"), { ok: false, reason: "support_multiple_grants" });
});

test("forget-pending y DELETE del User de un operador → rechazo", async () => {
  await rejects("User has platform access history.", "forget-pending", "--email", "op@arzium.test");
  await sqlFails(`DELETE FROM "User" WHERE id = 'op'`, /foreign key|23503|violates/i);
});
