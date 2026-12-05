import { beforeEach, describe, expect, it, vi } from "vitest";

const { tx, db } = vi.hoisted(() => {
  const tx = {
    $executeRaw: vi.fn(),
    $queryRaw: vi.fn(),
    user: { findUnique: vi.fn(), update: vi.fn(), create: vi.fn() },
    tenantMembership: { deleteMany: vi.fn() },
  };
  const db = {
    $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
    user: { findUnique: vi.fn() },
    tenantMembership: { findMany: vi.fn() },
    platformAuditEvent: { create: vi.fn() },
    supportGrant: { findMany: vi.fn() },
  };
  return { tx, db };
});
vi.mock("../index", () => ({ prisma: db }));

import {
  LEGACY_TENANT_ID,
  listActiveSupportGrants,
  listTenantMembers,
  loadAccessFacts,
  recordSupportRequest,
  registerGoogleIdentity,
  removeTenantMember,
} from "./tenantAccess";

const now = new Date("2026-11-21T12:00:00Z");
const identity = { subject: "google-sub-1", email: "daiana@example.test" };
const sqlText = (call: unknown[]) => (call[0] as TemplateStringsArray).join("?");

beforeEach(() => {
  vi.clearAllMocks();
  db.$transaction.mockImplementation(async (fn: (client: typeof tx) => unknown) => fn(tx));
  tx.$executeRaw.mockResolvedValue(1);
  tx.$queryRaw.mockResolvedValue([]);
  tx.user.findUnique.mockResolvedValue(null);
  tx.user.update.mockResolvedValue({ id: "u" });
  tx.user.create.mockResolvedValue({ id: "new-user" });
});

describe("registerGoogleIdentity", () => {
  it("usa ReadCommitted y el advisory lock antes de leer", async () => {
    await registerGoogleIdentity(identity, now);
    expect(db.$transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "ReadCommitted" });
    const [lock] = tx.$executeRaw.mock.calls;
    expect(sqlText(lock!)).toContain("pg_advisory_xact_lock(hashtext(");
    expect(lock![1]).toBe("user-identity");
    expect(tx.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.user.findUnique.mock.invocationCallOrder[0]!);
  });

  it("sub ya registrado → linked, solo actualiza lastSignInAt (no toca email)", async () => {
    tx.user.findUnique.mockResolvedValue({ id: "user-a" });
    await expect(registerGoogleIdentity({ ...identity, email: "otro@example.test" }, now))
      .resolves.toEqual({ status: "linked", userId: "user-a" });
    expect(tx.user.findUnique).toHaveBeenCalledWith({ where: { googleSubject: identity.subject }, select: { id: true } });
    expect(tx.user.update).toHaveBeenCalledWith({ where: { id: "user-a" }, data: { lastSignInAt: now }, select: { id: true } });
    expect(tx.$queryRaw).not.toHaveBeenCalled();
    expect(tx.user.create).not.toHaveBeenCalled();
  });

  it("sub nuevo y email libre → crea el User pendiente con email canónico", async () => {
    await expect(registerGoogleIdentity({ ...identity, email: " Daiana@Example.TEST " }, now))
      .resolves.toEqual({ status: "linked", userId: "new-user" });
    const [lookup] = tx.$queryRaw.mock.calls;
    expect(sqlText(lookup!)).toContain('lower(btrim(email)) = ?');
    expect(lookup![1]).toBe("daiana@example.test");
    expect(tx.user.create).toHaveBeenCalledWith({
      data: { email: "daiana@example.test", googleSubject: identity.subject, lastSignInAt: now },
      select: { id: true },
    });
    expect(tx.user.update).not.toHaveBeenCalled();
  });

  it.each([
    ["con otro sub", { id: "user-b" }],
    ["sin sub (googleSubject NULL)", { id: "user-c" }],
  ])("sub nuevo y email ya usado %s → conflict sin escrituras", async (_label, row) => {
    tx.$queryRaw.mockResolvedValue([row]);
    await expect(registerGoogleIdentity(identity, now)).resolves.toEqual({ status: "conflict" });
    expect(tx.user.create).not.toHaveBeenCalled();
    expect(tx.user.update).not.toHaveBeenCalled();
  });

  it("violación de unicidad concurrente (P2002) → conflict", async () => {
    tx.user.create.mockRejectedValue(Object.assign(new Error("unique"), { code: "P2002" }));
    await expect(registerGoogleIdentity(identity, now)).resolves.toEqual({ status: "conflict" });
  });

  it("otro error de base se propaga", async () => {
    const error = new Error("database unavailable");
    tx.user.findUnique.mockRejectedValue(error);
    await expect(registerGoogleIdentity(identity, now)).rejects.toBe(error);
  });

  it.each([{ subject: "", email: "a@b.test" }, { subject: "s", email: "   " }])(
    "identidad vacía %j → conflict sin abrir transacción", async (bad) => {
      await expect(registerGoogleIdentity(bad, now)).resolves.toEqual({ status: "conflict" });
      expect(db.$transaction).not.toHaveBeenCalled();
    },
  );

  it("usa el cliente inyectado", async () => {
    const other = { $transaction: vi.fn(async (fn: (c: typeof tx) => unknown) => fn(tx)) };
    await registerGoogleIdentity(identity, now, other as never);
    expect(other.$transaction).toHaveBeenCalledOnce();
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});

describe("loadAccessFacts", () => {
  const select = {
    googleSubject: true,
    memberships: { take: 2, orderBy: { tenantId: "asc" }, select: { tenantId: true, role: true } },
    platformOperator: {
      select: {
        revokedAt: true,
        supportGrants: {
          where: { revokedAt: null, startsAt: { lte: now }, expiresAt: { gt: now } },
          orderBy: { expiresAt: "asc" },
          take: 2,
          select: { id: true, tenantId: true, mode: true, expiresAt: true },
        },
      },
    },
  };
  const grant = { id: "g1", tenantId: LEGACY_TENANT_ID, mode: "READ_ONLY", expiresAt: new Date("2026-11-22T12:00:00Z") };

  it("User inexistente → null", async () => {
    db.user.findUnique.mockResolvedValue(null);
    await expect(loadAccessFacts("missing", now)).resolves.toBeNull();
    expect(db.user.findUnique).toHaveBeenCalledWith({ where: { id: "missing" }, select });
  });

  it("userId vacío → null sin consultar", async () => {
    await expect(loadAccessFacts("", now)).resolves.toBeNull();
    expect(db.user.findUnique).not.toHaveBeenCalled();
  });

  it("User pendiente → linked sin membresías", async () => {
    db.user.findUnique.mockResolvedValue({ googleSubject: "s", memberships: [], platformOperator: null });
    await expect(loadAccessFacts("u", now)).resolves.toEqual({
      linked: true, memberships: [], platformOperator: false, activeSupportGrants: [],
    });
  });

  it("User sin sub → linked false", async () => {
    db.user.findUnique.mockResolvedValue({ googleSubject: null, memberships: [{ tenantId: LEGACY_TENANT_ID, role: "OWNER" }] });
    await expect(loadAccessFacts("u", now)).resolves.toMatchObject({ linked: false });
  });

  it("devuelve hasta dos membresías tal cual", async () => {
    const memberships = [{ tenantId: "a", role: "OWNER" }, { tenantId: "b", role: "STAFF" }];
    db.user.findUnique.mockResolvedValue({ googleSubject: "s", memberships });
    await expect(loadAccessFacts("u", now)).resolves.toEqual({
      linked: true, memberships, platformOperator: false, activeSupportGrants: [],
    });
  });

  it("025d: el where de grants filtra vigentes (revokedAt null, startsAt <= now, expiresAt > now, take 2)", async () => {
    db.user.findUnique.mockResolvedValue(null);
    await loadAccessFacts("u", now);
    const arg = db.user.findUnique.mock.calls[0]![0] as { select: typeof select };
    expect(arg.select.platformOperator.select.supportGrants.where).toEqual({
      revokedAt: null, startsAt: { lte: now }, expiresAt: { gt: now },
    });
    expect(arg.select.platformOperator.select.supportGrants.take).toBe(2);
    expect(db.user.findUnique).toHaveBeenCalledOnce();
  });

  it("025d: operador activo → platformOperator true y sus grants vigentes", async () => {
    db.user.findUnique.mockResolvedValue({
      googleSubject: "s", memberships: [], platformOperator: { revokedAt: null, supportGrants: [grant] },
    });
    await expect(loadAccessFacts("u", now)).resolves.toEqual({
      linked: true, memberships: [], platformOperator: true, activeSupportGrants: [grant],
    });
  });

  it("025d: operador revocado → platformOperator false y [] aunque el mock traiga grants", async () => {
    db.user.findUnique.mockResolvedValue({
      googleSubject: "s", memberships: [],
      platformOperator: { revokedAt: new Date("2026-11-20T00:00:00Z"), supportGrants: [grant] },
    });
    await expect(loadAccessFacts("u", now)).resolves.toEqual({
      linked: true, memberships: [], platformOperator: false, activeSupportGrants: [],
    });
  });

  it("025d: sin operador → platformOperator false y []", async () => {
    db.user.findUnique.mockResolvedValue({ googleSubject: "s", memberships: [], platformOperator: null });
    await expect(loadAccessFacts("u", now)).resolves.toMatchObject({ platformOperator: false, activeSupportGrants: [] });
  });

  it("usa el cliente inyectado", async () => {
    const other = { user: { findUnique: vi.fn().mockResolvedValue(null) } };
    await loadAccessFacts("u", now, other as never);
    expect(other.user.findUnique).toHaveBeenCalledOnce();
    expect(db.user.findUnique).not.toHaveBeenCalled();
  });
});

describe("Equipo (025b-2, 7.2.1)", () => {
  const T = "tenant-a";
  const members = [
    { userId: "u-owner", role: "OWNER" },
    { userId: "u-owner-2", role: "OWNER" },
    { userId: "u-staff", role: "STAFF" },
  ];
  beforeEach(() => {
    tx.$queryRaw.mockResolvedValue(members);
    tx.tenantMembership.deleteMany.mockResolvedValue({ count: 1 });
  });

  it("listTenantMembers lee solo el tenant recibido y devuelve email, rol y alta", async () => {
    const createdAt = new Date("2026-11-01T12:00:00Z");
    db.tenantMembership.findMany.mockResolvedValue([{ userId: "u1", role: "OWNER", createdAt, user: { email: "a@example.test" } }]);
    await expect(listTenantMembers(T)).resolves.toEqual([{ userId: "u1", email: "a@example.test", role: "OWNER", createdAt }]);
    expect(db.tenantMembership.findMany.mock.calls[0]![0].where).toEqual({ tenantId: T });
  });

  it("bloquea con FOR UPDATE las membresías del tenant en ReadCommitted antes de decidir y borra solo esa", async () => {
    await expect(removeTenantMember({ tenantId: T, actorUserId: "u-owner", targetUserId: "u-staff" })).resolves.toEqual({ ok: true });
    expect(db.$transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "ReadCommitted" });
    const [lock] = tx.$queryRaw.mock.calls;
    expect(sqlText(lock!)).toMatch(/FROM "TenantMembership" WHERE "tenantId" = \? FOR UPDATE/);
    expect(lock![1]).toBe(T);
    expect(tx.tenantMembership.deleteMany).toHaveBeenCalledWith({ where: { tenantId: T, userId: "u-staff" } });
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.tenantMembership.deleteMany.mock.invocationCallOrder[0]!);
  });

  it("una OWNER puede quitar a otra OWNER (C5)", async () => {
    await expect(removeTenantMember({ tenantId: T, actorUserId: "u-owner", targetUserId: "u-owner-2" })).resolves.toEqual({ ok: true });
  });

  it.each([
    ["quitarse a sí misma", "u-owner", "u-owner", "self"],
    ["STAFF no quita", "u-staff", "u-owner", "not_owner"],
    ["actor de otro consultorio (no está en las filas bloqueadas)", "u-de-b", "u-staff", "not_owner"],
    ["objetivo de otro consultorio o inventado", "u-owner", "u-de-b", "not_member"],
  ])("%s → %s sin borrar", async (_name, actor, target, reason) => {
    await expect(removeTenantMember({ tenantId: T, actorUserId: actor, targetUserId: target })).resolves.toEqual({ ok: false, reason });
    expect(tx.tenantMembership.deleteMany).not.toHaveBeenCalled();
  });

  it("dos OWNER quitándose a la vez: el lock serializa y la segunda ya no es miembro → not_owner sin borrar", async () => {
    // La primera transacción ya borró a u-owner-2; la segunda (de u-owner-2) relee las filas bloqueadas.
    tx.$queryRaw.mockResolvedValue([{ userId: "u-owner", role: "OWNER" }]);
    await expect(removeTenantMember({ tenantId: T, actorUserId: "u-owner-2", targetUserId: "u-owner" }))
      .resolves.toEqual({ ok: false, reason: "not_owner" });
    expect(tx.tenantMembership.deleteMany).not.toHaveBeenCalled();
  });

  it("ids vacíos → not_member sin abrir transacción", async () => {
    await expect(removeTenantMember({ tenantId: T, actorUserId: "u-owner", targetUserId: "" })).resolves.toEqual({ ok: false, reason: "not_member" });
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});

describe("recordSupportRequest (025d)", () => {
  const base = {
    actorUserId: "op", tenantId: LEGACY_TENANT_ID, grantId: "g1", kind: "PAGE" as const,
    method: "get", path: "/pacientes/abc?token=secreto#x", outcome: "ALLOWED" as const,
  };

  it("guarda un SUPPORT_REQUEST con path sin query y método en mayúsculas", async () => {
    db.platformAuditEvent.create.mockResolvedValue({ id: 1n });
    await expect(recordSupportRequest(base)).resolves.toBe(true);
    expect(db.platformAuditEvent.create).toHaveBeenCalledWith({
      data: {
        action: "SUPPORT_REQUEST", actorUserId: "op", tenantId: LEGACY_TENANT_ID, grantId: "g1",
        requestKind: "PAGE", outcome: "ALLOWED", method: "GET", path: "/pacientes/abc",
      },
      select: { id: true },
    });
    expect(JSON.stringify(db.platformAuditEvent.create.mock.calls)).not.toContain("secreto");
  });

  it("path null se guarda null; método largo se corta a 10", async () => {
    db.platformAuditEvent.create.mockResolvedValue({ id: 2n });
    await recordSupportRequest({ ...base, path: null, method: "verylongmethodname", outcome: "DENIED_READ_ONLY", kind: "ACTION" });
    const data = db.platformAuditEvent.create.mock.calls[0]![0].data;
    expect(data.path).toBeNull();
    expect(data.method).toBe("VERYLONGME");
    expect(data.outcome).toBe("DENIED_READ_ONLY");
  });

  it("error de Prisma → false, no tira, log con el código y sin path ni ids", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    db.platformAuditEvent.create.mockRejectedValue(Object.assign(new Error("boom /pacientes/abc"), { code: "P1001" }));
    await expect(recordSupportRequest(base)).resolves.toBe(false);
    expect(err).toHaveBeenCalledWith("[support] audit_write_failed code=P1001");
    const logged = JSON.stringify(err.mock.calls);
    expect(logged).not.toContain("/pacientes");
    expect(logged).not.toContain("g1");
    err.mockRestore();
  });

  it("error sin código → code=unknown", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    db.platformAuditEvent.create.mockRejectedValue(new Error("x"));
    await expect(recordSupportRequest(base)).resolves.toBe(false);
    expect(err).toHaveBeenCalledWith("[support] audit_write_failed code=unknown");
    err.mockRestore();
  });
});

describe("listActiveSupportGrants (025d, C4)", () => {
  it("filtra vigentes del tenant (y de operadores activos) y devuelve solo mode y expiresAt", async () => {
    const expiresAt = new Date("2026-11-22T12:00:00Z");
    db.supportGrant.findMany.mockResolvedValue([{ mode: "READ_WRITE", expiresAt, reason: "no debería salir", userId: "op" }]);
    await expect(listActiveSupportGrants(LEGACY_TENANT_ID, now)).resolves.toEqual([{ mode: "READ_WRITE", expiresAt }]);
    expect(db.supportGrant.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: LEGACY_TENANT_ID, revokedAt: null, startsAt: { lte: now }, expiresAt: { gt: now },
        operator: { revokedAt: null },
      },
      orderBy: { expiresAt: "asc" },
      select: { mode: true, expiresAt: true },
    });
  });

  it("tenantId vacío → [] sin consultar", async () => {
    await expect(listActiveSupportGrants("", now)).resolves.toEqual([]);
    expect(db.supportGrant.findMany).not.toHaveBeenCalled();
  });
});
