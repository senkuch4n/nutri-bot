// HU-036: con el cobro prendido, qué consultorio abre el panel sin una suscripción autorizada vigente. Sin base ni red.
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ gate: vi.fn(), enrollment: vi.fn(), ownAccess: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@nutri-bot/db/domain", () => ({
  getTenantSubscriptionGate: mocks.gate, hasVerifiedTenantEnrollment: mocks.enrollment, hasOwnPanelAccess: mocks.ownAccess,
}));

import { getPanelSubscriptionGate } from "./onboarding-subscription-gate";

describe("getPanelSubscriptionGate", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.gate.mockResolvedValue("pending");
    mocks.enrollment.mockResolvedValue(false);
    mocks.ownAccess.mockResolvedValue(false);
  });

  it.each(["not_required", "verified"])("%s: pasa sin leer nada más", async (gate) => {
    mocks.gate.mockResolvedValue(gate);
    expect(await getPanelSubscriptionGate("clinic")).toBe(gate);
    expect(mocks.enrollment).not.toHaveBeenCalled();
    expect(mocks.ownAccess).not.toHaveBeenCalled();
  });

  it.each([
    ["autorizó alguna vez", true, false, "verified", 0],
    ["exento o con prueba, vigente o vencida", false, true, "verified", 1],
    ["ninguna de las dos", false, false, "pending", 1],
  ])("pending, %s", async (_name, enrolled, ownAccess, expected, ownReads) => {
    mocks.enrollment.mockResolvedValue(enrolled);
    mocks.ownAccess.mockResolvedValue(ownAccess);
    expect(await getPanelSubscriptionGate("clinic")).toBe(expected);
    expect(mocks.enrollment.mock.calls).toEqual([["clinic"]]);
    expect(mocks.ownAccess.mock.calls).toEqual(Array(ownReads).fill(["clinic"]));
  });

  it.each(["gate", "enrollment", "ownAccess"] as const)("si falla %s, tira: el llamador lo trata como pendiente", async (read) => {
    mocks[read].mockRejectedValue(new Error("db down"));
    await expect(getPanelSubscriptionGate("clinic")).rejects.toThrow("db down");
  });
});
