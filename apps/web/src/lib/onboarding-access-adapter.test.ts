import { describe, expect, it, vi } from "vitest";
import type { AccessFacts } from "@nutri-bot/core";
import type { TenantSubscriptionGate } from "./onboarding-subscription-access";

vi.mock("server-only", () => ({}));

import { createOnboardingAccessAdapter } from "./onboarding-access-adapter";

const clinicId = "clinic-from-membership";
const legacyId = "legacy-tenant";
const userId = "owner-from-session";
const foreignId = "clinic-from-browser";
const clinic = { name: "Consultorio del Sur", timeZone: "America/Montevideo", setupComplete: true };
const facts = (memberships: AccessFacts["memberships"]): AccessFacts => ({
  linked: true, memberships, platformOperator: false, activeSupportGrants: [],
});

function setup() {
  const readSession = vi.fn().mockResolvedValue({ userId, tenantId: foreignId });
  const loadAccessFacts = vi.fn().mockResolvedValue(facts([{ tenantId: clinicId, role: "OWNER" }]));
  const loadOnboardedClinic = vi.fn().mockResolvedValue(clinic);
  const getTenantSubscriptionGate = vi.fn<(_tenantId: string) => Promise<TenantSubscriptionGate>>()
    .mockResolvedValue("verified");
  const adapter = createOnboardingAccessAdapter({
    readSession, loadAccessFacts, loadOnboardedClinic, getTenantSubscriptionGate,
    existingEnabledTenantIds: [legacyId],
  });
  return { adapter, readSession, loadAccessFacts, loadOnboardedClinic, getTenantSubscriptionGate };
}

const grant = { kind: "member", tenantId: clinicId, role: "OWNER" };

describe("createOnboardingAccessAdapter", () => {
  it.each(["verified", "not_required"] as const)("grants operation for a member at %s using the membership's tenant", async (status) => {
    const { adapter, loadAccessFacts, loadOnboardedClinic, getTenantSubscriptionGate } = setup();
    getTenantSubscriptionGate.mockResolvedValue(status);

    expect(await adapter.getOperationalGrant()).toEqual(grant);
    expect(loadAccessFacts).toHaveBeenCalledWith(userId);
    expect(loadOnboardedClinic.mock.calls).toEqual([[clinicId]]);
    expect(getTenantSubscriptionGate.mock.calls).toEqual([[clinicId]]);
  });

  it.each(["pending", "lookup error"] as const)("allows resuming but withholds operational grants on %s", async (state) => {
    const { adapter, getTenantSubscriptionGate } = setup();
    if (state === "pending") getTenantSubscriptionGate.mockResolvedValue("pending");
    else getTenantSubscriptionGate.mockRejectedValue(new Error("Unavailable"));

    // Test consumers stand in for the action and the API; no production route calls this adapter yet.
    const write = vi.fn();
    const action = async () => {
      const access = await adapter.getOperationalGrant();
      if (!access) throw new Error("tenant_access:no_context");
      write(access);
    };
    const api = async () => {
      const access = await adapter.getOperationalGrant();
      if (!access) return new Response(null, { status: 401 });
      write(access);
      return new Response(null, { status: 204 });
    };

    // HU-029b (§B.6.7): el caso onboarding trae tenantId y timeZone (para la puerta de /ajustes/suscripcion).
    expect(await adapter.resolve()).toEqual({ kind: "onboarding", tenantId: clinicId, clinicName: clinic.name, timeZone: clinic.timeZone });
    await expect(action()).rejects.toThrow("tenant_access:no_context");
    expect((await api()).status).toBe(401);
    expect(write).not.toHaveBeenCalled();
  });

  it("keeps existing clinics operational without querying the subscription provider", async () => {
    const { adapter, loadAccessFacts, loadOnboardedClinic, getTenantSubscriptionGate } = setup();
    loadAccessFacts.mockResolvedValue(facts([{ tenantId: legacyId, role: "STAFF" }]));
    getTenantSubscriptionGate.mockRejectedValue(new Error("Unavailable"));

    expect(await adapter.getOperationalGrant()).toEqual({ kind: "member", tenantId: legacyId, role: "STAFF" });
    expect(loadOnboardedClinic).not.toHaveBeenCalled();
    expect(getTenantSubscriptionGate).not.toHaveBeenCalled();
  });

  it("does not look up subscription when no trusted membership or onboarding profile exists", async () => {
    const { adapter, loadAccessFacts, loadOnboardedClinic, getTenantSubscriptionGate } = setup();
    loadAccessFacts.mockResolvedValueOnce(facts([]));
    loadOnboardedClinic.mockResolvedValueOnce(null);

    expect(await adapter.resolve()).toEqual({ kind: "denied", reason: "no_membership" });
    expect(loadOnboardedClinic).not.toHaveBeenCalled();
    expect(await adapter.resolve()).toEqual({ kind: "denied", reason: "tenant_not_enabled" });
    expect(getTenantSubscriptionGate).not.toHaveBeenCalled();
  });
});

describe("createOnboardingAccessAdapter · soporte de plataforma (025d)", () => {
  const expiresAt = new Date("2026-12-01T12:00:00.000Z");
  const supportFacts = (tenantId: string): AccessFacts => ({
    linked: true, memberships: [], platformOperator: true,
    activeSupportGrants: [{ id: "grant-1", tenantId, mode: "READ_ONLY", expiresAt }],
  });
  const supportGrant = (tenantId: string) => ({ kind: "support", tenantId, grantId: "grant-1", mode: "READ_ONLY", expiresAt });

  it("soporte en legacy-tenant → operational sin mirar alta ni suscripción", async () => {
    const { adapter, loadAccessFacts, loadOnboardedClinic, getTenantSubscriptionGate } = setup();
    loadAccessFacts.mockResolvedValue(supportFacts(legacyId));
    expect(await adapter.resolve()).toEqual({ kind: "operational", grant: supportGrant(legacyId) });
    expect(loadOnboardedClinic).not.toHaveBeenCalled();
    expect(getTenantSubscriptionGate).not.toHaveBeenCalled();
  });

  it.each(["verified", "not_required"] as const)("soporte en consultorio dado de alta con gate %s → operational", async (gate) => {
    const { adapter, loadAccessFacts, loadOnboardedClinic, getTenantSubscriptionGate } = setup();
    loadAccessFacts.mockResolvedValue(supportFacts(clinicId));
    getTenantSubscriptionGate.mockResolvedValue(gate);
    expect(await adapter.resolve()).toEqual({ kind: "operational", grant: supportGrant(clinicId) });
    expect(loadOnboardedClinic.mock.calls).toEqual([[clinicId]]);
    expect(getTenantSubscriptionGate.mock.calls).toEqual([[clinicId]]);
  });

  it.each(["pending", "lookup error"] as const)("soporte con gate %s → denied tenant_not_enabled (nunca onboarding)", async (state) => {
    const { adapter, loadAccessFacts, getTenantSubscriptionGate } = setup();
    loadAccessFacts.mockResolvedValue(supportFacts(clinicId));
    if (state === "pending") getTenantSubscriptionGate.mockResolvedValue("pending");
    else getTenantSubscriptionGate.mockRejectedValue(new Error("Unavailable"));
    expect(await adapter.resolve()).toEqual({ kind: "denied", reason: "tenant_not_enabled" });
    expect(await adapter.getOperationalGrant()).toBeNull();
  });

  it("soporte en consultorio sin terminar el alta → denied (nunca setup) y sin consultar la suscripción", async () => {
    const { adapter, loadAccessFacts, loadOnboardedClinic, getTenantSubscriptionGate } = setup();
    loadAccessFacts.mockResolvedValue(supportFacts(clinicId));
    loadOnboardedClinic.mockResolvedValue({ ...clinic, setupComplete: false });
    expect(await adapter.resolve()).toEqual({ kind: "denied", reason: "tenant_not_enabled" });
    expect(getTenantSubscriptionGate).not.toHaveBeenCalled();
  });

  it("soporte con loadOnboardedClinic null → denied", async () => {
    const { adapter, loadAccessFacts, loadOnboardedClinic } = setup();
    loadAccessFacts.mockResolvedValue(supportFacts(clinicId));
    loadOnboardedClinic.mockResolvedValue(null);
    expect(await adapter.resolve()).toEqual({ kind: "denied", reason: "tenant_not_enabled" });
  });

  it("el tenant del soporte sale del grant, no de la sesión (invariante 2)", async () => {
    const { adapter, loadAccessFacts, readSession } = setup();
    readSession.mockResolvedValue({ userId, tenantId: legacyId });
    loadAccessFacts.mockResolvedValue(supportFacts(clinicId));
    const access = await adapter.resolve();
    expect(access.kind === "operational" && access.grant.tenantId).toBe(clinicId);
  });

  it.each([
    ["sin permiso", { linked: true, memberships: [], platformOperator: true, activeSupportGrants: [] }, "support_no_grant"],
    ["operador revocado (sin hechos de plataforma)", { linked: true, memberships: [], platformOperator: false, activeSupportGrants: [] }, "no_membership"],
  ] as const)("operador %s → denied %s", async (_n, f, reason) => {
    const { adapter, loadAccessFacts, loadOnboardedClinic } = setup();
    loadAccessFacts.mockResolvedValue(f);
    expect(await adapter.resolve()).toEqual({ kind: "denied", reason });
    expect(loadOnboardedClinic).not.toHaveBeenCalled();
  });
});
