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
