// HU-025a2: contexto de tenant del lado servidor (sin base ni red).
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  license: vi.fn(),
  createAppointment: vi.fn(),
  findOrCreatePatient: vi.fn(),
  revalidatePath: vi.fn(),
  completeMercadoPagoOAuth: vi.fn(),
  completeGoogleCalendarOAuth: vi.fn(),
  loadAccessFacts: vi.fn(),
  recordSupportRequest: vi.fn(),
  loadOnboardedClinic: vi.fn(),
  getTenantSubscriptionGate: vi.fn(),
  findAgenda: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { url });
  }),
  headers: vi.fn(),
  cookies: vi.fn(),
  decide: null as null | ((...args: unknown[]) => unknown),
  TenantScopeError: class TenantScopeError extends Error {},
}));
vi.mock("server-only", () => ({}));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/headers", () => ({ headers: mocks.headers, cookies: mocks.cookies }));
vi.mock("./onboarding-server", () => ({ loadOnboardedClinic: mocks.loadOnboardedClinic }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/appointments", () => ({
  createAppointment: mocks.createAppointment,
  InvalidBookingReasonError: class extends Error {},
  SlotUnavailableError: class extends Error {},
}));
vi.mock("@/lib/patients", () => ({ findOrCreatePatient: mocks.findOrCreatePatient }));
const fakePrisma = vi.hoisted(() => ({
  marker: "prisma",
  professional: { findUnique: vi.fn() },
  patient: { findUnique: vi.fn() },
  appointment: { findMany: vi.fn() },
}));
vi.mock("@nutri-bot/db", () => ({ prisma: fakePrisma }));
// HU-025b-2: getTenantAccess usa resolvePrimaryAgenda (tenantScope). `findAgenda` devuelve la agenda
// principal ({ id, professionalId }) o null; el doble tira TenantScopeError como el real.
vi.mock("@nutri-bot/db/domain", () => ({
  LEGACY_TENANT_ID: "legacy-tenant",
  getTenantAccess: mocks.license,
  completeMercadoPagoOAuth: mocks.completeMercadoPagoOAuth,
  loadAccessFacts: mocks.loadAccessFacts,
  getTenantSubscriptionGate: mocks.getTenantSubscriptionGate,
  hasVerifiedTenantEnrollment: vi.fn().mockResolvedValue(false),
  hasOwnPanelAccess: vi.fn().mockResolvedValue(false),
  recordSupportRequest: mocks.recordSupportRequest,
  TenantScopeError: mocks.TenantScopeError,
  resolvePrimaryAgenda: async (db: unknown, tenantId: string, select: unknown) => {
    const agenda = (await mocks.findAgenda(db, tenantId, select)) as { id: string; professionalId: number } | null;
    if (!agenda) throw new mocks.TenantScopeError("tenant_scope:tenant_scope_missing");
    return { scope: { tenantId, agendaId: agenda.id }, professionalId: agenda.professionalId, professional: {} };
  },
}));
// decideTenantAccess real, salvo donde un caso fija la decisión con mocks.decide.
vi.mock("@nutri-bot/core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@nutri-bot/core")>();
  return {
    ...actual,
    decideTenantAccess: (...args: Parameters<typeof actual.decideTenantAccess>) =>
      (mocks.decide ? mocks.decide(...args) : actual.decideTenantAccess(...args)),
  };
});

import {
  ENABLED_TENANT_IDS,
  TenantAccessError,
  getTenantAccess,
  getTenantContext,
  requireMemberContext,
  requireOwnerContext,
  requirePageContext,
  requireTenantContext,
  getSubscriptionAccess,
  requireSubscriptionOwnerContext,
  requireSubscriptionPageContext,
  requireSubscriptionReadContext,
} from "./tenant-context";

import { AGENDA_TEXT } from "@nutri-bot/core";
import { createAppointmentAction } from "@/app/(panel)/actions";
import { GET as getAppointments } from "@/app/api/appointments/route";
import { GET as completeMercadoPago } from "@/app/api/mercadopago/oauth/callback/route";
import { GET as completeGoogleCalendar } from "@/app/api/google-calendar/oauth/callback/route";

vi.mock("@nutri-bot/db/domain/googleCalendar", () => ({ completeGoogleCalendarOAuth: mocks.completeGoogleCalendarOAuth }));

beforeEach(() => {
  mocks.license.mockReset().mockResolvedValue({ mode: "full", reason: "not_enrolled" });
});

type Role = "OWNER" | "STAFF";
const facts = (memberships: { tenantId: string; role: Role }[], linked = true) =>
  ({ linked, memberships, platformOperator: false, activeSupportGrants: [] });
const session = { userId: "user-a", user: { email: "ana@example.test" }, expires: "2030-01-01" };
const legacyAgenda = { id: "legacy-agenda", professionalId: 1 };
const ownerCtx = {
  userId: "user-a",
  tenantId: "legacy-tenant",
  agendaId: "legacy-agenda",
  professionalId: 1,
  access: { kind: "member", tenantId: "legacy-tenant", role: "OWNER" },
};

async function codeOf(run: () => Promise<unknown>) {
  const error = await run().then(() => null, (e: unknown) => e);
  expect(error).toBeInstanceOf(TenantAccessError);
  return (error as TenantAccessError).code;
}

describe("getTenantAccess / getTenantContext", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue(session);
    mocks.loadAccessFacts.mockResolvedValue(facts([{ tenantId: "legacy-tenant", role: "OWNER" }]));
    mocks.loadOnboardedClinic.mockResolvedValue(null);
    mocks.getTenantSubscriptionGate.mockResolvedValue("pending");
    mocks.findAgenda.mockResolvedValue(legacyAgenda);
  });

  it("el candado transitorio es solo el consultorio original", () => {
    expect(ENABLED_TENANT_IDS).toEqual(["legacy-tenant"]);
  });

  it("miembro OWNER del consultorio original → contexto con su agenda principal", async () => {
    expect(await getTenantAccess()).toEqual({ ok: true, ctx: ownerCtx });
    expect(mocks.loadAccessFacts).toHaveBeenCalledWith("user-a", expect.any(Date));
    expect(mocks.findAgenda).toHaveBeenCalledWith(fakePrisma, "legacy-tenant", { id: true });
  });

  it("STAFF también obtiene contexto (D3: mismos permisos sobre los datos)", async () => {
    mocks.loadAccessFacts.mockResolvedValue(facts([{ tenantId: "legacy-tenant", role: "STAFF" }]));
    expect(await getTenantContext()).toEqual({ ...ownerCtx, access: { ...ownerCtx.access, role: "STAFF" } });
  });

  it("sin sesión → unauthenticated, sin tocar la base", async () => {
    mocks.auth.mockResolvedValue(null);
    expect(await getTenantAccess()).toEqual({ ok: false, reason: "unauthenticated", email: null });
    expect(mocks.loadAccessFacts).not.toHaveBeenCalled();
    expect(await getTenantContext()).toBeNull();
  });

  it.each([
    ["conflicto de identidad (sin userId)", { user: { email: "ana@example.test" } }],
    ["JWT anterior a HU-025 (solo el claim viejo)", { user: { email: "ana@example.test" }, privateContentUserId: "user-a" }],
    ["userId vacío", { userId: "", user: { email: "ana@example.test" } }],
  ])("%s → unlinked con el email de la sesión, sin tocar la base", async (_name, s) => {
    mocks.auth.mockResolvedValue(s);
    expect(await getTenantAccess()).toEqual({ ok: false, reason: "unlinked", email: "ana@example.test" });
    expect(mocks.loadAccessFacts).not.toHaveBeenCalled();
  });

  it("User inexistente → unlinked", async () => {
    mocks.loadAccessFacts.mockResolvedValue(null);
    expect(await getTenantAccess()).toEqual({ ok: false, reason: "unlinked", email: "ana@example.test" });
  });

  it("identidad pendiente → no_membership", async () => {
    mocks.loadAccessFacts.mockResolvedValue(facts([]));
    expect(await getTenantAccess()).toEqual({ ok: false, reason: "no_membership", email: "ana@example.test" });
    expect(mocks.findAgenda).not.toHaveBeenCalled();
  });

  it("dos membresías (D7) → multiple_memberships", async () => {
    mocks.loadAccessFacts.mockResolvedValue(facts([
      { tenantId: "legacy-tenant", role: "OWNER" },
      { tenantId: "tenant-b", role: "STAFF" },
    ]));
    expect(await getTenantAccess()).toEqual({ ok: false, reason: "multiple_memberships", email: "ana@example.test" });
  });

  it("membresía en un tenant fuera del candado → tenant_not_enabled", async () => {
    mocks.loadAccessFacts.mockResolvedValue(facts([{ tenantId: "tenant-b", role: "OWNER" }]));
    expect(await getTenantAccess()).toEqual({ ok: false, reason: "tenant_not_enabled", email: "ana@example.test" });
    expect(mocks.findAgenda).not.toHaveBeenCalled();
  });

  it("agenda principal ausente → sin contexto y log solo con código", async () => {
    mocks.findAgenda.mockResolvedValue(null);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await getTenantAccess()).toEqual({ ok: false, reason: "tenant_not_enabled", email: "ana@example.test" });
      expect(log.mock.calls).toEqual([["[auth] tenant_scope_missing"]]);
    } finally {
      log.mockRestore();
    }
  });

  it("membresía revocada entre dos llamadas → la segunda ya no tiene contexto (sin cache entre requests)", async () => {
    mocks.loadAccessFacts
      .mockResolvedValueOnce(facts([{ tenantId: "legacy-tenant", role: "OWNER" }]))
      .mockResolvedValueOnce(facts([]));
    expect(await getTenantContext()).toEqual(ownerCtx);
    expect(await getTenantContext()).toBeNull();
    expect(mocks.loadAccessFacts).toHaveBeenCalledTimes(2);
  });

  it("nunca lee el tenant de la request: ignora un header x-tenant-id y campos forjados en la sesión", async () => {
    mocks.headers.mockResolvedValue(new Headers({ "x-tenant-id": "tenant-b" }));
    mocks.cookies.mockResolvedValue({ get: () => ({ value: "tenant-b" }) });
    mocks.auth.mockResolvedValue({ ...session, tenantId: "tenant-b", agendaId: "agenda-b", role: "OWNER" });
    expect(await getTenantContext()).toEqual(ownerCtx);
    expect(mocks.headers).not.toHaveBeenCalled();
    expect(mocks.cookies).not.toHaveBeenCalled();
    expect(mocks.auth).toHaveBeenCalledWith();
  });
});

describe("requireTenantContext / requireOwnerContext / requirePageContext", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue(session);
    mocks.loadAccessFacts.mockResolvedValue(facts([{ tenantId: "legacy-tenant", role: "OWNER" }]));
    mocks.loadOnboardedClinic.mockResolvedValue(null);
    mocks.getTenantSubscriptionGate.mockResolvedValue("pending");
    mocks.findAgenda.mockResolvedValue(legacyAgenda);
  });

  it.each(["read", "write", undefined] as const)("con contexto devuelve el contexto (modo %s)", async (mode) => {
    expect(await requireTenantContext(mode)).toEqual(ownerCtx);
  });

  it("sin contexto → TenantAccessError no_context", async () => {
    mocks.loadAccessFacts.mockResolvedValue(facts([]));
    expect(await codeOf(() => requireTenantContext("read"))).toBe("no_context");
    expect(await codeOf(() => requireOwnerContext())).toBe("no_context");
  });

  it("requireOwnerContext con STAFF → owner_only", async () => {
    mocks.loadAccessFacts.mockResolvedValue(facts([{ tenantId: "legacy-tenant", role: "STAFF" }]));
    expect(await codeOf(() => requireOwnerContext())).toBe("owner_only");
  });

  it("requireOwnerContext con OWNER → contexto", async () => {
    expect(await requireOwnerContext()).toEqual(ownerCtx);
  });

  it("requirePageContext sin contexto → redirect a /inicio", async () => {
    mocks.auth.mockResolvedValue(null);
    await expect(requirePageContext()).rejects.toMatchObject({ url: "/inicio" });
    expect(mocks.redirect).toHaveBeenCalledWith("/inicio");
  });

  it("requirePageContext con contexto → no redirige", async () => {
    expect(await requirePageContext()).toEqual(ownerCtx);
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});

describe("HU-030: licencia de escritura", () => {
  const at = new Date("2027-03-01T00:00:00Z");
  const suspended = { mode: "read_only", reason: "suspended" };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.decide = null;
    mocks.auth.mockResolvedValue({ ...session, tenantId: "forged-tenant" });
    mocks.loadAccessFacts.mockResolvedValue(facts([{ tenantId: "legacy-tenant", role: "OWNER" }]));
    mocks.findAgenda.mockResolvedValue(legacyAgenda);
    mocks.license.mockResolvedValue(suspended);
    fakePrisma.appointment.findMany.mockResolvedValue([]);
    fakePrisma.professional.findUnique.mockResolvedValue(null);
  });

  it("bloquea la reserva antes de leer o crear a la paciente, y vuelve a consultar al regularizar", async () => {
    vi.useFakeTimers({ now: at, toFake: ["Date"] });
    try {
      const form = new FormData();
      for (const [key, value] of Object.entries({
        patientId: "p1", serviceId: "s1", startsAt: "2027-03-02T15:00:00Z", tenantId: "forged-tenant",
      })) form.set(key, value);
      fakePrisma.patient.findUnique.mockResolvedValue({ id: "p1", whatsappJid: "5491100000000@s.whatsapp.net" });
      expect(await createAppointmentAction({ ok: false }, form)).toEqual({ ok: false, error: AGENDA_TEXT.create.genericError });
      expect(mocks.license.mock.calls).toEqual([["legacy-tenant", at]]);
      expect(fakePrisma.patient.findUnique).not.toHaveBeenCalled();
      expect(mocks.findOrCreatePatient).not.toHaveBeenCalled();
      expect(mocks.createAppointment).not.toHaveBeenCalled();
      expect(mocks.revalidatePath).not.toHaveBeenCalled();

      mocks.license.mockResolvedValue({ mode: "full", reason: "paid", endsAt: new Date("2027-04-01T00:00:00Z") });
      expect(await createAppointmentAction({ ok: false }, form)).toEqual({ ok: true });
      expect(mocks.license).toHaveBeenNthCalledWith(2, "legacy-tenant", at);
      expect(mocks.createAppointment.mock.calls).toEqual([[ownerCtx, {
        patientId: "p1", serviceId: "s1", startsAt: new Date("2027-03-02T15:00:00Z"), createdBy: "PROFESSIONAL", reason: null,
      }]]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("\"any\" deja pasar a la dueña suspendida, sin abrirle la acción a STAFF ni a soporte", async () => {
    expect(await codeOf(() => requireOwnerContext())).toBe("read_only");
    mocks.license.mockClear();
    expect(await requireOwnerContext("any")).toEqual(ownerCtx);
    expect(await requireTenantContext("write", "any")).toEqual(ownerCtx);
    expect(mocks.license).not.toHaveBeenCalled();

    mocks.loadAccessFacts.mockResolvedValue(facts([{ tenantId: "legacy-tenant", role: "STAFF" }]));
    expect(await codeOf(() => requireOwnerContext("any"))).toBe("owner_only");
    mocks.decide = () => ({ ok: true, grant: {
      kind: "support", tenantId: "legacy-tenant", grantId: "g1", mode: "READ_ONLY", expiresAt: new Date("2027-03-02T00:00:00Z"),
    } });
    expect(await codeOf(() => requireOwnerContext("any"))).toBe("owner_only");
    expect(await codeOf(() => requireTenantContext("write", "any"))).toBe("read_only");
  });

  it("permite lectura de página y API y regularización sin pasar por la guarda de escritura", async () => {
    expect(await codeOf(() => requireTenantContext())).toBe("read_only");
    expect(await codeOf(() => requireMemberContext())).toBe("read_only");
    mocks.license.mockClear();
    expect(await requireTenantContext("read")).toEqual(ownerCtx);
    expect(await requireMemberContext("read")).toEqual(ownerCtx);
    expect(await requirePageContext()).toEqual(ownerCtx);
    const response = await getAppointments(new Request(
      "https://panel.example.test/api/appointments?tenantId=forged-tenant&from=2027-03-01&to=2027-03-02",
    ));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual([]);
    expect(fakePrisma.appointment.findMany.mock.calls).toEqual([[expect.objectContaining({
      where: expect.objectContaining({ tenantId: "legacy-tenant", agendaId: "legacy-agenda" }),
    })]]);
    const subscription = { tenantId: "legacy-tenant", userId: "user-a", isOwner: true, onboarding: false,
      timeZone: "America/Argentina/Buenos_Aires", supportMode: null };
    expect(await requireSubscriptionOwnerContext()).toEqual(subscription);
    expect(await requireSubscriptionReadContext()).toEqual(subscription);
    expect(await requireSubscriptionPageContext()).toEqual(subscription);
    expect(mocks.license).not.toHaveBeenCalled();
  });

  it.each([
    ["mercadopago", completeMercadoPago, mocks.completeMercadoPagoOAuth],
    ["google-calendar", completeGoogleCalendar, mocks.completeGoogleCalendarOAuth],
  ] as const)("bloquea el callback OAuth de %s antes de canjear el código", async (service, callback, complete) => {
    complete.mockResolvedValue("rejected");
    const response = await callback(new Request(`https://panel.example.test/api/${service}/oauth/callback`));
    expect(response.status).toBe(303);
    expect(new URL(response.headers.get("location")!).pathname).toBe("/inicio");
    expect(await response.text()).toBe("");
    expect(complete).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

// HU-025b-2 (M10): casos reubicados de private-content-access.test.ts (se borró el wrapper).
describe("contexto para recetas y plantillas (antes resolvePrivateContentAccess)", () => {
  const support = (mode: "READ_ONLY" | "READ_WRITE") => ({
    ok: true,
    grant: { kind: "support", tenantId: "legacy-tenant", grantId: "g", mode, expiresAt: new Date("2030-01-01") },
  });
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.decide = null;
    mocks.auth.mockResolvedValue({ ...session, userId: "operator" });
    mocks.loadAccessFacts.mockResolvedValue(facts([]));
    mocks.findAgenda.mockResolvedValue(legacyAgenda);
  });

  it("soporte de solo lectura (025d): lee, no escribe y nunca es OWNER", async () => {
    mocks.decide = () => support("READ_ONLY");
    expect((await requireTenantContext("read")).access).toMatchObject({ kind: "support", mode: "READ_ONLY" });
    expect(await codeOf(() => requireTenantContext("write"))).toBe("read_only");
    expect(await codeOf(() => requireTenantContext())).toBe("read_only"); // default "write"
    expect(await codeOf(() => requireOwnerContext())).toBe("owner_only");
  });

  it("soporte con permiso para editar (025d): lee y escribe, pero Equipo sigue vedado", async () => {
    mocks.decide = () => support("READ_WRITE");
    expect((await requireTenantContext("write")).tenantId).toBe("legacy-tenant");
    expect(await codeOf(() => requireOwnerContext())).toBe("owner_only");
  });

  it("revalida en cada operación: membresía revocada sin sesión nueva → sin contexto", async () => {
    mocks.loadAccessFacts
      .mockResolvedValueOnce(facts([{ tenantId: "legacy-tenant", role: "STAFF" }]))
      .mockResolvedValueOnce(facts([]));
    expect((await requireTenantContext("write")).access).toMatchObject({ kind: "member", role: "STAFF" });
    expect(await codeOf(() => requireTenantContext("write"))).toBe("no_context");
  });
});

describe("HU-026: consultorios nuevos con política de onboarding y suscripción", () => {
  const newAgenda = { id: "new-agenda", professionalId: 7 };
  const newOwnerCtx = {
    userId: "user-a",
    tenantId: "clinic-new",
    agendaId: "new-agenda",
    professionalId: 7,
    access: { kind: "member", tenantId: "clinic-new", role: "OWNER" },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.decide = null;
    mocks.auth.mockResolvedValue(session);
    mocks.loadAccessFacts.mockResolvedValue(facts([{ tenantId: "clinic-new", role: "OWNER" }]));
    mocks.loadOnboardedClinic.mockResolvedValue({ name: "Consultorio Nuevo", timeZone: "America/Montevideo", setupComplete: true });
    mocks.getTenantSubscriptionGate.mockResolvedValue("pending");
    mocks.findAgenda.mockResolvedValue(newAgenda);
  });

  it.each(["not_required", "verified"] as const)("habilita operación con suscripción %s cuando el alta está completa", async (gate) => {
    mocks.getTenantSubscriptionGate.mockResolvedValue(gate);
    expect(await getTenantAccess()).toEqual({ ok: true, ctx: newOwnerCtx });
    expect(await requireTenantContext("write")).toEqual(newOwnerCtx);
    expect(await requireOwnerContext()).toEqual(newOwnerCtx);
    expect(mocks.getTenantSubscriptionGate).toHaveBeenCalledWith("clinic-new");
  });

  it.each(["pending", "error"] as const)("titular con suscripción %s no puede operar ni obtener contexto", async (state) => {
    if (state === "error") mocks.getTenantSubscriptionGate.mockRejectedValue(new Error("boom"));
    expect(await getTenantAccess()).toEqual({
      ok: false,
      reason: "onboarding_pending",
      clinicName: "Consultorio Nuevo",
      email: "ana@example.test",
      userId: "user-a",
      tenantId: "clinic-new",
      timeZone: "America/Montevideo",
    });
    expect(await getTenantContext()).toBeNull();
    expect(await codeOf(() => requireTenantContext("write"))).toBe("no_context");
    expect(await codeOf(() => requireOwnerContext())).toBe("no_context");
    await expect(requirePageContext()).rejects.toMatchObject({ url: "/inicio" });
    expect(mocks.findAgenda).not.toHaveBeenCalled();
  });

  it("alta incompleta (sin agenda principal) vuelve a setup y bloquea operación aun con gate verified", async () => {
    mocks.loadOnboardedClinic.mockResolvedValue({ name: "Consultorio Nuevo", timeZone: "America/Montevideo", setupComplete: false });
    mocks.getTenantSubscriptionGate.mockResolvedValue("verified");
    expect(await getTenantAccess()).toEqual({
      ok: false,
      reason: "onboarding_setup",
      clinicName: "Consultorio Nuevo",
      timeZone: "America/Montevideo",
      email: "ana@example.test",
    });
    expect(await codeOf(() => requireTenantContext("write"))).toBe("no_context");
    expect(mocks.getTenantSubscriptionGate).not.toHaveBeenCalled();
  });

  it("STAFF de consultorio nuevo con suscripción pendiente recibe tenant_not_enabled sin contexto", async () => {
    mocks.loadAccessFacts.mockResolvedValue(facts([{ tenantId: "clinic-new", role: "STAFF" }]));
    expect(await getTenantAccess()).toEqual({ ok: false, reason: "tenant_not_enabled", email: "ana@example.test" });
    expect(await codeOf(() => requireTenantContext("read"))).toBe("no_context");
  });

  it("consultorio existente no consulta perfil de onboarding ni suscripción", async () => {
    mocks.loadAccessFacts.mockResolvedValue(facts([{ tenantId: "legacy-tenant", role: "OWNER" }]));
    mocks.findAgenda.mockResolvedValue(legacyAgenda);
    expect(await getTenantAccess()).toEqual({ ok: true, ctx: ownerCtx });
    expect(mocks.loadOnboardedClinic).not.toHaveBeenCalled();
    expect(mocks.getTenantSubscriptionGate).not.toHaveBeenCalled();
  });
});

// HU-029b (§B.6.7): la única puerta de /ajustes/suscripcion. Deja pasar a la OWNER en onboarding (alta
// completa, suscripción pendiente) sin abrirle el resto del panel.
describe("getSubscriptionAccess y requireSubscription*", () => {
  const TZ = "America/Argentina/Buenos_Aires";

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.decide = null;
    mocks.auth.mockResolvedValue(session);
    mocks.loadOnboardedClinic.mockResolvedValue(null);
    mocks.getTenantSubscriptionGate.mockResolvedValue("pending");
    mocks.findAgenda.mockResolvedValue(legacyAgenda);
    fakePrisma.professional.findUnique.mockResolvedValue({ timezone: TZ });
  });

  it("OWNER en onboarding (alta completa, gate pending) → contexto de onboarding con su consultorio", async () => {
    mocks.loadAccessFacts.mockResolvedValue(facts([{ tenantId: "clinic-new", role: "OWNER" }]));
    mocks.loadOnboardedClinic.mockResolvedValue({ name: "Consultorio Nuevo", timeZone: "America/Montevideo", setupComplete: true });
    const expected = { onboarding: true, isOwner: true, tenantId: "clinic-new", userId: "user-a", timeZone: "America/Montevideo" };
    expect(await getSubscriptionAccess()).toEqual(expected);
    expect(await requireSubscriptionPageContext()).toEqual(expected);
    expect(await requireSubscriptionOwnerContext()).toEqual(expected);
    expect(await requireSubscriptionReadContext()).toEqual(expected);
    // El resto del panel sigue cerrado.
    expect(await codeOf(() => requireOwnerContext())).toBe("no_context");
    await expect(requirePageContext()).rejects.toMatchObject({ url: "/inicio" });
    expect(fakePrisma.professional.findUnique).not.toHaveBeenCalled();
  });

  it("onboarding_setup → null (redirect a /inicio y no_context)", async () => {
    mocks.loadAccessFacts.mockResolvedValue(facts([{ tenantId: "clinic-new", role: "OWNER" }]));
    mocks.loadOnboardedClinic.mockResolvedValue({ name: "Consultorio Nuevo", timeZone: "America/Montevideo", setupComplete: false });
    expect(await getSubscriptionAccess()).toBeNull();
    await expect(requireSubscriptionPageContext()).rejects.toMatchObject({ url: "/inicio" });
    expect(await codeOf(() => requireSubscriptionOwnerContext())).toBe("no_context");
    expect(await codeOf(() => requireSubscriptionReadContext())).toBe("no_context");
  });

  it("STAFF de un consultorio con la suscripción pendiente → null", async () => {
    mocks.loadAccessFacts.mockResolvedValue(facts([{ tenantId: "clinic-new", role: "STAFF" }]));
    mocks.loadOnboardedClinic.mockResolvedValue({ name: "Consultorio Nuevo", timeZone: "America/Montevideo", setupComplete: true });
    expect(await getSubscriptionAccess()).toBeNull();
    expect(await codeOf(() => requireSubscriptionOwnerContext())).toBe("no_context");
  });

  it("operativa OWNER → isOwner true, zona de la profesional de la agenda principal", async () => {
    mocks.loadAccessFacts.mockResolvedValue(facts([{ tenantId: "legacy-tenant", role: "OWNER" }]));
    expect(await getSubscriptionAccess()).toEqual({ onboarding: false, isOwner: true, tenantId: "legacy-tenant", userId: "user-a", timeZone: TZ, supportMode: null });
    expect(fakePrisma.professional.findUnique).toHaveBeenCalledWith({
      where: { id_tenantId: { id: 1, tenantId: "legacy-tenant" } },
      select: { timezone: true },
    });
  });

  it("operativa STAFF → isOwner false: lee (refresh) pero no gestiona (owner_only)", async () => {
    mocks.loadAccessFacts.mockResolvedValue(facts([{ tenantId: "legacy-tenant", role: "STAFF" }]));
    expect(await getSubscriptionAccess()).toMatchObject({ onboarding: false, isOwner: false, tenantId: "legacy-tenant" });
    expect(await requireSubscriptionReadContext()).toMatchObject({ isOwner: false });
    expect(await codeOf(() => requireSubscriptionOwnerContext())).toBe("owner_only");
  });

  it("sin sesión → null", async () => {
    mocks.auth.mockResolvedValue(null);
    expect(await getSubscriptionAccess()).toBeNull();
    expect(await codeOf(() => requireSubscriptionReadContext())).toBe("no_context");
  });
});

describe("025d: soporte de plataforma en el handler (auditoría de rechazos y requireMemberContext)", () => {
  const expiresAt = new Date("2030-01-01T00:00:00.000Z");
  const supportFacts = (mode: "READ_ONLY" | "READ_WRITE", tenantId = "legacy-tenant") => ({
    linked: true, memberships: [], platformOperator: true,
    activeSupportGrants: [{ id: "grant-1", tenantId, mode, expiresAt }],
  });
  const denialRow = (outcome: string) => ({
    actorUserId: "operator", tenantId: "legacy-tenant", grantId: "grant-1",
    kind: "ACTION", method: "POST", path: null, outcome,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.decide = null;
    mocks.auth.mockResolvedValue({ ...session, userId: "operator" });
    mocks.loadOnboardedClinic.mockResolvedValue(null);
    mocks.getTenantSubscriptionGate.mockResolvedValue("pending");
    mocks.findAgenda.mockResolvedValue(legacyAgenda);
    mocks.recordSupportRequest.mockResolvedValue(true);
  });

  it('requireTenantContext("write") con soporte READ_ONLY → read_only + fila DENIED_READ_ONLY', async () => {
    mocks.loadAccessFacts.mockResolvedValue(supportFacts("READ_ONLY"));
    expect(await codeOf(() => requireTenantContext("write"))).toBe("read_only");
    expect(mocks.recordSupportRequest).toHaveBeenCalledOnce();
    expect(mocks.recordSupportRequest).toHaveBeenCalledWith(denialRow("DENIED_READ_ONLY"));
  });

  it("requireTenantContext() (default write) con READ_ONLY → read_only aunque la auditoría falle", async () => {
    mocks.loadAccessFacts.mockResolvedValue(supportFacts("READ_ONLY"));
    mocks.recordSupportRequest.mockResolvedValue(false);
    expect(await codeOf(() => requireTenantContext())).toBe("read_only");
  });

  it('requireTenantContext("read") con READ_ONLY → contexto de soporte, sin fila nueva', async () => {
    mocks.loadAccessFacts.mockResolvedValue(supportFacts("READ_ONLY"));
    const ctx = await requireTenantContext("read");
    expect(ctx.access).toEqual({ kind: "support", tenantId: "legacy-tenant", grantId: "grant-1", mode: "READ_ONLY", expiresAt });
    expect(mocks.recordSupportRequest).not.toHaveBeenCalled();
  });

  it('requireTenantContext("write") con READ_WRITE → ok', async () => {
    mocks.loadAccessFacts.mockResolvedValue(supportFacts("READ_WRITE"));
    expect((await requireTenantContext("write")).tenantId).toBe("legacy-tenant");
    expect(mocks.recordSupportRequest).not.toHaveBeenCalled();
  });

  it("requireOwnerContext con soporte READ_WRITE → owner_only + fila DENIED_BLOCKED (invariante 1)", async () => {
    mocks.loadAccessFacts.mockResolvedValue(supportFacts("READ_WRITE"));
    expect(await codeOf(() => requireOwnerContext())).toBe("owner_only");
    expect(mocks.recordSupportRequest).toHaveBeenCalledOnce();
    expect(mocks.recordSupportRequest).toHaveBeenCalledWith(denialRow("DENIED_BLOCKED"));
  });

  it.each(["READ_ONLY", "READ_WRITE"] as const)("requireMemberContext con soporte %s → blocked_in_support + DENIED_BLOCKED", async (mode) => {
    mocks.loadAccessFacts.mockResolvedValue(supportFacts(mode));
    expect(await codeOf(() => requireMemberContext("write"))).toBe("blocked_in_support");
    expect(await codeOf(() => requireMemberContext("read"))).toBe("blocked_in_support");
    expect(mocks.recordSupportRequest).toHaveBeenCalledWith(denialRow("DENIED_BLOCKED"));
  });

  it.each(["OWNER", "STAFF"] as const)("requireMemberContext con %s → ok, sin auditoría", async (role) => {
    mocks.auth.mockResolvedValue(session);
    mocks.loadAccessFacts.mockResolvedValue(facts([{ tenantId: "legacy-tenant", role }]));
    expect((await requireMemberContext()).access).toEqual({ kind: "member", tenantId: "legacy-tenant", role });
    expect(mocks.recordSupportRequest).not.toHaveBeenCalled();
  });

  it("requireMemberContext sin contexto → no_context", async () => {
    mocks.loadAccessFacts.mockResolvedValue(facts([]));
    expect(await codeOf(() => requireMemberContext())).toBe("no_context");
  });

  it.each([
    ["vencido o revocado (loadAccessFacts ya no lo trae)", { linked: true, memberships: [], platformOperator: true, activeSupportGrants: [] }, "support_no_grant"],
    ["de operador revocado", { linked: true, memberships: [], platformOperator: false, activeSupportGrants: [] }, "no_membership"],
  ] as const)("grant %s → sin contexto (%s)", async (_n, f, reason) => {
    mocks.loadAccessFacts.mockResolvedValue(f);
    expect(await getTenantContext()).toBeNull();
    expect(await getTenantAccess()).toMatchObject({ ok: false, reason });
    expect(await codeOf(() => requireTenantContext("read"))).toBe("no_context");
  });

  it("el tenant sale del grant: headers, cookies o ?tenant= del request no lo cambian (invariante 2)", async () => {
    mocks.loadAccessFacts.mockResolvedValue(supportFacts("READ_ONLY", "tenant-b"));
    mocks.findAgenda.mockResolvedValue({ id: "agenda-b", professionalId: 2 });
    mocks.loadOnboardedClinic.mockResolvedValue({ name: "B", timeZone: "America/Montevideo", setupComplete: true });
    mocks.getTenantSubscriptionGate.mockResolvedValue("verified");
    mocks.headers.mockResolvedValue(new Headers({ "x-tenant-id": "legacy-tenant", referer: "/?tenant=legacy-tenant" }));
    mocks.cookies.mockResolvedValue({ get: () => ({ value: "legacy-tenant" }) });
    const ctx = await getTenantContext();
    expect(ctx).toMatchObject({ tenantId: "tenant-b", agendaId: "agenda-b", access: { kind: "support", tenantId: "tenant-b" } });
    expect(mocks.findAgenda).toHaveBeenCalledWith(fakePrisma, "tenant-b", expect.anything());
    expect(mocks.headers).not.toHaveBeenCalled();
    expect(mocks.cookies).not.toHaveBeenCalled();
    expect(mocks.loadAccessFacts).toHaveBeenCalledWith("operator", expect.any(Date));
  });

  it("soporte en un consultorio nuevo con suscripción pendiente → sin contexto (nunca onboarding)", async () => {
    mocks.loadAccessFacts.mockResolvedValue(supportFacts("READ_WRITE", "clinic-new"));
    mocks.loadOnboardedClinic.mockResolvedValue({ name: "Nuevo", timeZone: "America/Montevideo", setupComplete: true });
    mocks.getTenantSubscriptionGate.mockResolvedValue("pending");
    expect(await getTenantAccess()).toMatchObject({ ok: false, reason: "tenant_not_enabled" });
  });
});
