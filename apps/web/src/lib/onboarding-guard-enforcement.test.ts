// HU-026: real server action and real API route enforcement through tenant-context.ts.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { NO_OWN_ACCESS, resolveTenantLicense, TEAM_TEXT } from "@nutri-bot/core";
import type { TenantSubscriptionGate } from "./onboarding-subscription-access";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  license: vi.fn(),
  hasVerifiedTenantEnrollment: vi.fn(),
  hasOwnPanelAccess: vi.fn(),
  loadAccessFacts: vi.fn(),
  loadOnboardedClinic: vi.fn(),
  getTenantSubscriptionGate: vi.fn<(_tenantId: string) => Promise<TenantSubscriptionGate>>(),
  resolvePrimaryAgenda: vi.fn(),
  removeTenantMember: vi.fn(),
  appointmentFindMany: vi.fn(),
  botStatusUpdate: vi.fn(),
  botStatusCreate: vi.fn(),
  professionalUpdate: vi.fn(),
  disconnectMercadoPago: vi.fn(),
  disconnectGoogle: vi.fn(),
  revalidatePath: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { url });
  }),
  TenantScopeError: class TenantScopeError extends Error {},
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/auth", () => ({ auth: (handler?: unknown) => handler ?? mocks.auth() }));
vi.mock("@/lib/onboarding-server", () => ({ loadOnboardedClinic: mocks.loadOnboardedClinic }));
vi.mock("@nutri-bot/db", () => ({
  prisma: {
    appointment: { findMany: mocks.appointmentFindMany },
    botStatus: { updateMany: mocks.botStatusUpdate, createMany: mocks.botStatusCreate },
    professional: { update: mocks.professionalUpdate },
  },
}));
vi.mock("@nutri-bot/db/domain/googleCalendar", () => ({ disconnectGoogleCalendar: mocks.disconnectGoogle }));
vi.mock("@nutri-bot/db/domain", () => ({
  LEGACY_TENANT_ID: "legacy-tenant",
  getTenantSubscriptionGate: mocks.getTenantSubscriptionGate,
  hasVerifiedTenantEnrollment: mocks.hasVerifiedTenantEnrollment,
  hasOwnPanelAccess: mocks.hasOwnPanelAccess,
  disconnectMercadoPagoAccount: mocks.disconnectMercadoPago,
  getTenantAccess: mocks.license,
  loadAccessFacts: mocks.loadAccessFacts,
  removeTenantMember: mocks.removeTenantMember,
  TenantScopeError: mocks.TenantScopeError,
  resolvePrimaryAgenda: mocks.resolvePrimaryAgenda,
}));

import { disconnectGoogleAction, disconnectMercadoPagoAction, saveGeneralSettingsAction, setBotPausedAction } from "@/app/(panel)/ajustes/actions";
import { removeTeamMemberAction } from "@/app/(panel)/ajustes/team-actions";
import { connectWhatsAppAction, disconnectWhatsAppAction } from "@/app/(panel)/ajustes/whatsapp/actions";
import { GET as getAppointments } from "@/app/api/appointments/route";

import { panelGate } from "@/middleware";
import { requirePageContext, requireSubscriptionOwnerContext, requireTenantContext } from "./tenant-context";

const session = { userId: "owner-1", user: { email: "ana@example.test" }, expires: "2030-01-02T00:00:00.000Z" };
const request = (path: string) => Object.assign(new NextRequest(`https://panel.example.test${path}`), { auth: session });
const appointmentsPath = "/api/appointments?from=2030-01-01&to=2030-01-02";

const ownerFacts = {
  linked: true,
  memberships: [{ tenantId: "clinic-new", role: "OWNER" as const }],
  platformOperator: false,
  activeSupportGrants: [],
};

describe("HU-026 real guard enforcement (panel action + API route)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue(session);
    mocks.license.mockReset().mockResolvedValue({ mode: "full", reason: "not_enrolled" });
    mocks.hasVerifiedTenantEnrollment.mockResolvedValue(false);
    mocks.hasOwnPanelAccess.mockResolvedValue(false);
    mocks.loadAccessFacts.mockResolvedValue(ownerFacts);
    mocks.loadOnboardedClinic.mockResolvedValue({ name: "Consultorio Sur", setupComplete: true, timeZone: "America/Montevideo" });
    mocks.getTenantSubscriptionGate.mockResolvedValue("pending");
    mocks.resolvePrimaryAgenda.mockResolvedValue({
      scope: { tenantId: "clinic-new", agendaId: "agenda-new" },
      professionalId: 42,
      professional: {},
    });
    mocks.removeTenantMember.mockResolvedValue({ ok: true });
    mocks.appointmentFindMany.mockResolvedValue([]);
  });

  it.each(["pending", "error"] as const)("blocks real mutating action and API with zero writes on %s", async (state) => {
    if (state === "error") mocks.getTenantSubscriptionGate.mockRejectedValue(new Error("gate unavailable"));

    const fd = new FormData();
    fd.set("userId", "staff-1");
    const actionRes = await removeTeamMemberAction(null, fd);
    expect(actionRes).toMatchObject({ ok: false, reauth: true });
    expect(mocks.removeTenantMember).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();

    const apiRes = await getAppointments(
      new Request("https://panel.example.test/api/appointments?from=2030-01-01T00:00:00Z&to=2030-01-02T00:00:00Z"),
    );
    expect(apiRes.status).toBe(401);
    expect(mocks.appointmentFindMany).not.toHaveBeenCalled();
  });

  it("mantiene pendiente el alta sin autorización local verificada", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const page = await panelGate(request("/pacientes"));
      expect(page.status).toBe(307);
      expect(page.headers.get("location")).toBe("https://panel.example.test/inicio");
      const api = await panelGate(request(appointmentsPath));
      expect(api.status).toBe(401);
      expect(await api.json()).toEqual({ error: "unauthorized" });
      await expect(requirePageContext()).rejects.toMatchObject({ url: "/inicio" });
      expect(await requireSubscriptionOwnerContext()).toEqual({
        userId: "owner-1", tenantId: "clinic-new", isOwner: true, onboarding: true, timeZone: "America/Montevideo",
      });
      const fd = new FormData();
      fd.set("userId", "staff-1");
      expect(await removeTeamMemberAction(null, fd)).toEqual({ ok: false, error: TEAM_TEXT.genericError, reauth: true });
      expect(mocks.license).not.toHaveBeenCalled();
      expect(mocks.removeTenantMember).not.toHaveBeenCalled();
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it.each([true, false])("con cancelación verificada mantiene lectura y aplica cobertura vigente=%s", async (paid) => {
    const paidUntil = new Date("2030-01-01T03:00:00Z");
    const now = new Date(paidUntil.getTime() - (paid ? 1 : 0));
    mocks.hasVerifiedTenantEnrollment.mockResolvedValue(true);
    mocks.license.mockImplementation((_tenantId, at) => resolveTenantLicense({
      enrolled: true, status: "CANCELED", authorizedAt: new Date("2029-12-01T03:00:00Z"), canceledAt: new Date("2029-12-15T03:00:00Z"),
      paidUntil, trialEndsAt: null, renewalRejectedAt: null, coverageRevokedAt: null,
    }, at));
    vi.useFakeTimers({ now, toFake: ["Date"] });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expect((await panelGate(request("/pacientes"))).headers.get("x-middleware-next")).toBe("1");
      expect((await panelGate(request(appointmentsPath))).headers.get("x-middleware-next")).toBe("1");
      expect(await requirePageContext()).toMatchObject({ tenantId: "clinic-new", agendaId: "agenda-new" });
      const api = await getAppointments(request(appointmentsPath));
      expect(api.status).toBe(200);
      expect(await api.json()).toEqual([]);
      expect(mocks.hasVerifiedTenantEnrollment.mock.calls).toEqual(Array(4).fill(["clinic-new"]));
      expect(mocks.license).not.toHaveBeenCalled();

      const fd = new FormData();
      fd.set("userId", "staff-1");
      // Removing someone's access works also while suspended.
      expect(await removeTeamMemberAction(null, fd)).toEqual({ ok: true });
      expect(mocks.removeTenantMember.mock.calls).toEqual([[{
        tenantId: "clinic-new", actorUserId: "owner-1", targetUserId: "staff-1",
      }]]);
      expect(mocks.revalidatePath.mock.calls).toEqual([["/ajustes"]]);
      const write = requireTenantContext();
      await (paid ? expect(write).resolves.toMatchObject({ tenantId: "clinic-new" }) : expect(write).rejects.toMatchObject({ code: "read_only" }));
      expect(mocks.license.mock.calls).toEqual([["clinic-new", now]]);
    } finally {
      warn.mockRestore();
      vi.useRealTimers();
    }
  });

  // HU-036: 1 ms antes del fin de la prueba y en el fin, con el cobro prendido y sin ninguna suscripción.
  it.each([true, false])("con la prueba de Numa vigente=%s la puerta está abierta; vencida, solo lo que reduce acceso", async (running) => {
    const endsAt = new Date("2030-01-01T03:00:00Z");
    const now = new Date(endsAt.getTime() - (running ? 1 : 0));
    mocks.hasOwnPanelAccess.mockResolvedValue(true);
    mocks.license.mockImplementation(async (_tenantId, at) => resolveTenantLicense(null, at, {
      ...NO_OWN_ACCESS, trial: { startedAt: new Date("2029-12-02T03:00:00Z"), endsAt },
    }));
    mocks.botStatusCreate.mockResolvedValue({ count: 1 });
    vi.useFakeTimers({ now, toFake: ["Date"] });
    try {
      expect((await panelGate(request("/pacientes"))).headers.get("x-middleware-next")).toBe("1");
      expect((await panelGate(request(appointmentsPath))).headers.get("x-middleware-next")).toBe("1");
      expect(await requirePageContext()).toMatchObject({ tenantId: "clinic-new", agendaId: "agenda-new" });
      expect((await getAppointments(request(appointmentsPath))).status).toBe(200);

      const member = new FormData();
      member.set("userId", "staff-1");
      expect(await removeTeamMemberAction(null, member)).toEqual({ ok: true });
      await disconnectWhatsAppAction();
      await disconnectGoogleAction();
      await disconnectMercadoPagoAction();
      await setBotPausedAction(true);
      for (const write of [mocks.removeTenantMember, mocks.botStatusUpdate, mocks.disconnectGoogle, mocks.disconnectMercadoPago, mocks.professionalUpdate]) {
        expect(write).toHaveBeenCalledOnce();
      }
      expect(mocks.license).not.toHaveBeenCalled();

      const settings = new FormData();
      settings.set("timezone", "America/Montevideo");
      settings.set("currency", "UYU");
      const connect = connectWhatsAppAction();
      if (running) {
        await expect(connect).resolves.toBeUndefined();
        expect(await saveGeneralSettingsAction({ ok: false }, settings)).toEqual({ ok: true });
      } else {
        await expect(connect).rejects.toMatchObject({ code: "read_only" });
        expect(await saveGeneralSettingsAction({ ok: false }, settings)).toMatchObject({ ok: false });
      }
      expect(mocks.botStatusCreate).toHaveBeenCalledTimes(running ? 1 : 0);
      expect(mocks.professionalUpdate).toHaveBeenCalledTimes(running ? 2 : 1);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(["not_required", "verified"] as const)("allows real action and API for completed clinic on %s", async (gate) => {
    mocks.getTenantSubscriptionGate.mockResolvedValue(gate);

    const fd = new FormData();
    fd.set("userId", "staff-1");
    const actionRes = await removeTeamMemberAction(null, fd);
    expect(actionRes).toEqual({ ok: true });
    expect(mocks.removeTenantMember).toHaveBeenCalledWith({
      tenantId: "clinic-new",
      actorUserId: "owner-1",
      targetUserId: "staff-1",
    });

    const apiRes = await getAppointments(
      new Request("https://panel.example.test/api/appointments?from=2030-01-01T00:00:00Z&to=2030-01-02T00:00:00Z"),
    );
    expect(apiRes.status).toBe(200);
    expect(mocks.appointmentFindMany).toHaveBeenCalledOnce();
  });
});
