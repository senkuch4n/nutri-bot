import { afterEach, describe, expect, it, vi } from "vitest";

const { transaction } = vi.hoisted(() => ({ transaction: vi.fn() }));
vi.mock("../index", () => ({
  prisma: { $transaction: transaction },
  Prisma: { TransactionIsolationLevel: { ReadCommitted: "ReadCommitted" } },
}));

import { createOrResumeTenantOnboarding } from "./tenantOnboarding";
import { provisionOnboardedClinic } from "./tenantOnboardingProvisioning";

describe("createOrResumeTenantOnboarding", () => {
  it.each([
    { name: "  ", timeZone: "America/Montevideo", error: "Clinic name is required" },
    { name: "Consultorio", timeZone: "", error: "Clinic time zone must be valid" },
    { name: "Consultorio", timeZone: "Not/A_Time_Zone", error: "Clinic time zone must be valid" },
  ])("rejects invalid clinic setup without opening a transaction ($error)", async ({ name, timeZone, error }) => {
    await expect(createOrResumeTenantOnboarding({ userId: "verified-user", name, timeZone }))
      .rejects.toThrow(error);
    expect(transaction).not.toHaveBeenCalled();
  });
});

describe("createOrResumeTenantOnboarding · operadores de plataforma (025d)", () => {
  afterEach(() => transaction.mockReset());
  const input = { userId: "op-user", name: "Consultorio", timeZone: "America/Argentina/Buenos_Aires" };
  const makeTx = (operator: { revokedAt: Date | null } | null) => ({
    $queryRaw: vi.fn().mockResolvedValue([{ id: "op-user" }]),
    platformOperator: { findUnique: vi.fn().mockResolvedValue(operator) },
    tenantMembership: { findMany: vi.fn().mockResolvedValue([]), create: vi.fn().mockResolvedValue({}) },
    tenant: { create: vi.fn().mockResolvedValue({ id: "new-tenant" }) },
  });

  it("operador activo → tira y no crea Tenant ni membresía", async () => {
    const tx = makeTx({ revokedAt: null });
    transaction.mockImplementationOnce(async (fn: (t: typeof tx) => unknown) => fn(tx));
    await expect(createOrResumeTenantOnboarding(input)).rejects.toThrow("Platform operators cannot own a clinic");
    expect(tx.platformOperator.findUnique).toHaveBeenCalledWith({ where: { userId: "op-user" }, select: { revokedAt: true } });
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.platformOperator.findUnique.mock.invocationCallOrder[0]!);
    expect(tx.tenant.create).not.toHaveBeenCalled();
    expect(tx.tenantMembership.create).not.toHaveBeenCalled();
    expect(tx.tenantMembership.findMany).not.toHaveBeenCalled();
  });

  it("operador revocado → sigue el flujo normal y queda OWNER", async () => {
    const tx = makeTx({ revokedAt: new Date("2026-11-01T00:00:00Z") });
    transaction.mockImplementationOnce(async (fn: (t: typeof tx) => unknown) => fn(tx));
    await expect(createOrResumeTenantOnboarding(input)).resolves.toEqual({
      tenantId: "new-tenant", role: "OWNER", name: "Consultorio", timeZone: "America/Argentina/Buenos_Aires",
    });
    expect(tx.tenant.create).toHaveBeenCalledOnce();
    expect(tx.tenantMembership.create).toHaveBeenCalledWith({ data: { tenantId: "new-tenant", userId: "op-user", role: "OWNER" } });
  });

  it("sin operador → flujo normal", async () => {
    const tx = makeTx(null);
    transaction.mockImplementationOnce(async (fn: (t: typeof tx) => unknown) => fn(tx));
    await expect(createOrResumeTenantOnboarding(input)).resolves.toMatchObject({ tenantId: "new-tenant", role: "OWNER" });
  });
});

describe("provisionOnboardedClinic", () => {
  it("rejects a blank professional name without opening a transaction", async () => {
    await expect(
      provisionOnboardedClinic({ userId: "verified-user", professionalName: "   ", expectedTenantId: "clinic-1" }),
    ).rejects.toThrow("Professional name is required");
    expect(transaction).not.toHaveBeenCalled();
  });
});

describe("provisionOnboardedClinic · prueba de Numa (HU-036)", () => {
  afterEach(() => transaction.mockReset());
  const input = { userId: "ana", professionalName: "Ana", expectedTenantId: "clinic-1" };
  const completedAt = new Date("2027-01-05T18:40:00.000Z");
  /** `prisma` solo tiene $transaction: escribir la prueba por fuera de `tx` también falla. */
  const register = (primaryAgenda: { id: string; professionalId: number } | null) => {
    const tx = {
      $queryRaw: vi.fn()
        .mockResolvedValueOnce([{ email: "ana@example.test" }])
        .mockResolvedValueOnce([{ tenantId: "clinic-1", role: "OWNER", name: "Consultorio", timeZone: "America/Montevideo" }])
        .mockResolvedValueOnce([{ id: 7 }]),
      $executeRaw: vi.fn(),
      agenda: { findFirst: vi.fn().mockResolvedValue(primaryAgenda), create: vi.fn().mockResolvedValue({ id: "agenda-1" }) },
      professional: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn().mockResolvedValue({ id: 7 }) },
      tenantTrial: { findUnique: vi.fn().mockResolvedValue(null), findFirst: vi.fn().mockResolvedValue(null), create: vi.fn() },
      tenantSubscription: { findFirst: vi.fn().mockResolvedValue(null) },
    };
    transaction.mockImplementationOnce(async (fn: (t: typeof tx) => unknown) => fn(tx));
    return tx;
  };
  const done = { tenantId: "clinic-1", professionalId: 7, agendaId: "agenda-1" };

  it("completar el registro la empieza en la misma transacción", async () => {
    const tx = register(null);
    await expect(provisionOnboardedClinic(input, completedAt)).resolves.toEqual(done);
    expect(transaction).toHaveBeenCalledOnce();
    expect(tx.tenantTrial.create.mock.calls).toEqual([[{
      data: { tenantId: "clinic-1", usedByUserId: "ana", startedAt: completedAt, endsAt: new Date("2027-02-04T18:40:00.000Z") },
    }]]);
  });

  it("si no se puede empezar, falla el registro entero", async () => {
    register(null).tenantTrial.create.mockRejectedValue(new Error("db down"));
    await expect(provisionOnboardedClinic(input, completedAt)).rejects.toThrow("db down");
  });

  it("reintentar un registro completo no la toca", async () => {
    const tx = register({ id: "agenda-1", professionalId: 7 });
    await expect(provisionOnboardedClinic(input, completedAt)).resolves.toEqual(done);
    expect(tx.tenantTrial.create).not.toHaveBeenCalled();
  });
});
