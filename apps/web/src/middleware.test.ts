// HU-025a2 (6.3): puerta central por request, sin base ni red.
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadAccessFacts: vi.fn(),
  recordSupportRequest: vi.fn(),
  loadOnboardedClinic: vi.fn(),
  getTenantSubscriptionGate: vi.fn(),
}));
// `auth(handler)` de Auth.js decodifica el JWT y deja la sesión en `req.auth`; acá se la pasa el test.
vi.mock("server-only", () => ({}));
vi.mock("@/auth", () => ({ auth: (handler: unknown) => handler }));
vi.mock("@/lib/tenant-context", () => ({ ENABLED_TENANT_IDS: ["legacy-tenant"] }));
vi.mock("@/lib/onboarding-server", () => ({ loadOnboardedClinic: mocks.loadOnboardedClinic }));
vi.mock("@nutri-bot/db/domain", () => ({
  loadAccessFacts: mocks.loadAccessFacts,
  getTenantSubscriptionGate: mocks.getTenantSubscriptionGate,
  hasVerifiedTenantEnrollment: vi.fn().mockResolvedValue(false),
  recordSupportRequest: mocks.recordSupportRequest,
}));

import middleware, { config, panelGate } from "./middleware";

type Role = "OWNER" | "STAFF";
const facts = (memberships: { tenantId: string; role: Role }[]) =>
  ({ linked: true, memberships, platformOperator: false, activeSupportGrants: [] });
const legacyOwner = facts([{ tenantId: "legacy-tenant", role: "OWNER" }]);
const session = { userId: "user-a", user: { email: "ana@example.test" }, expires: "2030-01-01" };

function request(path: string, opts: { auth?: unknown; method?: string; headers?: Record<string, string> } = {}) {
  const req = new NextRequest(new URL(path, "https://panel.example.test"), {
    method: opts.method ?? "GET",
    headers: opts.headers,
  });
  return Object.assign(req, { auth: (opts.auth === undefined ? session : opts.auth) as never });
}

const page = (auth?: unknown) => request("/pacientes", { auth });
const api = (auth?: unknown) => request("/api/slots?date=2030-01-01", { auth });
const action = (auth?: unknown) =>
  request("/pacientes", { auth, method: "POST", headers: { "next-action": "abc123" } });

function expectRedirectToInicio(res: Response) {
  expect(res.status).toBe(307);
  expect(res.headers.get("location")).toBe("https://panel.example.test/inicio");
}
async function expectUnauthorized(res: Response) {
  expect(res.status).toBe(401);
  expect(await res.json()).toEqual({ error: "unauthorized" });
}
const passes = (res: Response) => expect(res.headers.get("x-middleware-next")).toBe("1");

describe("middleware (opción A, runtime Node)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.loadAccessFacts.mockResolvedValue(legacyOwner);
    mocks.loadOnboardedClinic.mockResolvedValue(null);
    mocks.getTenantSubscriptionGate.mockResolvedValue("pending");
  });

  it("corre en Node y el default es la puerta envuelta por auth()", () => {
    expect(config.runtime).toBe("nodejs");
    expect(middleware).toBe(panelGate);
  });

  it.each([
    ["sin sesión", null],
    ["sesión sin userId (conflicto o JWT viejo)", { user: { email: "ana@example.test" } }],
  ])("%s → página: redirect a /inicio; API: 401; server action: pasa al handler (falla cerrado); sin tocar la base", async (_name, auth) => {
    expectRedirectToInicio(await panelGate(page(auth)));
    await expectUnauthorized(await panelGate(api(auth)));
    passes(await panelGate(action(auth)));
    expect(mocks.loadAccessFacts).not.toHaveBeenCalled();
  });

  it.each([
    ["sin membresía (identidad pendiente)", facts([]), "no_membership"],
    ["User inexistente", null, "unlinked"],
    ["dos membresías", facts([{ tenantId: "legacy-tenant", role: "OWNER" }, { tenantId: "b", role: "STAFF" }]), "multiple_memberships"],
    ["membresía en otro tenant (fuera del candado)", facts([{ tenantId: "tenant-b", role: "OWNER" }]), "tenant_not_enabled"],
  ])("%s → rechazo en página y API; la server action pasa al handler; log solo con código", async (_name, f, reason) => {
    mocks.loadAccessFacts.mockResolvedValue(f);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expectRedirectToInicio(await panelGate(page()));
      await expectUnauthorized(await panelGate(api()));
      passes(await panelGate(action()));
      expect(warn.mock.calls).toEqual(Array(3).fill([`[auth] access_denied reason=${reason}`]));
      expect(JSON.stringify(warn.mock.calls)).not.toMatch(/ana@example|user-a/);
    } finally {
      warn.mockRestore();
    }
  });

  it.each([
    ["página", page],
    ["API", api],
    ["server action", action],
  ] as const)("con membresía vigente deja pasar la %s", async (_name, make) => {
    passes(await panelGate(make()));
    expect(mocks.loadAccessFacts).toHaveBeenCalledWith("user-a", expect.any(Date));
  });

  it("STAFF del consultorio original también pasa", async () => {
    mocks.loadAccessFacts.mockResolvedValue(facts([{ tenantId: "legacy-tenant", role: "STAFF" }]));
    passes(await panelGate(page()));
  });

  it("membresía revocada con la sesión abierta: la siguiente página y API se rechazan; la action la rechaza su handler", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      passes(await panelGate(page()));
      mocks.loadAccessFacts.mockResolvedValue(facts([]));
      expectRedirectToInicio(await panelGate(page()));
      await expectUnauthorized(await panelGate(api()));
      passes(await panelGate(action()));
      expect(mocks.loadAccessFacts).toHaveBeenCalledTimes(4); // se lee en cada request
    } finally {
      warn.mockRestore();
    }
  });

  it("un header x-tenant-id o campos forjados en la sesión no cambian la decisión", async () => {
    mocks.loadAccessFacts.mockResolvedValue(facts([{ tenantId: "tenant-b", role: "OWNER" }]));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const forged = request("/pacientes", {
        auth: { ...session, tenantId: "legacy-tenant", role: "OWNER" },
        headers: { "x-tenant-id": "legacy-tenant" },
      });
      expectRedirectToInicio(await panelGate(forged));
    } finally {
      warn.mockRestore();
    }
  });

  it.each(["not_required", "verified"] as const)("HU-026: consultorio nuevo completo con gate %s deja pasar página, API y action", async (gate) => {
    mocks.loadAccessFacts.mockResolvedValue(facts([{ tenantId: "clinic-new", role: "OWNER" }]));
    mocks.loadOnboardedClinic.mockResolvedValue({ name: "Consultorio Nuevo", setupComplete: true });
    mocks.getTenantSubscriptionGate.mockResolvedValue(gate);
    passes(await panelGate(page()));
    passes(await panelGate(api()));
    passes(await panelGate(action()));
  });

  it.each(["pending", "error"] as const)("HU-026: titular con suscripción %s es bloqueada en página y API sin filtrar PII", async (state) => {
    mocks.loadAccessFacts.mockResolvedValue(facts([{ tenantId: "clinic-new", role: "OWNER" }]));
    mocks.loadOnboardedClinic.mockResolvedValue({ name: "Consultorio Nuevo", setupComplete: true });
    if (state === "error") mocks.getTenantSubscriptionGate.mockRejectedValue(new Error("provider down"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expectRedirectToInicio(await panelGate(page()));
      await expectUnauthorized(await panelGate(api()));
      passes(await panelGate(action()));
      expect(warn.mock.calls).toEqual(Array(3).fill(["[auth] access_denied reason=onboarding_pending"]));
      expect(JSON.stringify(warn.mock.calls)).not.toMatch(/ana@example|user-a|Consultorio/);
    } finally {
      warn.mockRestore();
    }
  });

  it("HU-026: titular con alta incompleta es bloqueada en página y API sin consultar suscripción", async () => {
    mocks.loadAccessFacts.mockResolvedValue(facts([{ tenantId: "clinic-new", role: "OWNER" }]));
    mocks.loadOnboardedClinic.mockResolvedValue({ name: "Consultorio Nuevo", setupComplete: false });
    mocks.getTenantSubscriptionGate.mockResolvedValue("verified");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expectRedirectToInicio(await panelGate(page()));
      await expectUnauthorized(await panelGate(api()));
      expect(mocks.getTenantSubscriptionGate).not.toHaveBeenCalled();
      expect(warn.mock.calls).toEqual(Array(2).fill(["[auth] access_denied reason=onboarding_setup"]));
    } finally {
      warn.mockRestore();
    }
  });
});

// HU-029b (§B.6.7 punto 3): la OWNER en onboarding (alta completa, suscripción pendiente) entra solo a
// /ajustes/suscripcion (y su vuelta ?mp=volver); el resto del panel la sigue mandando a /inicio.
describe("HU-029b: /ajustes/suscripcion para la titular en onboarding", () => {
  const newClinic = { name: "Consultorio Nuevo", timeZone: "America/Montevideo", setupComplete: true };
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.loadAccessFacts.mockResolvedValue(facts([{ tenantId: "clinic-new", role: "OWNER" }]));
    mocks.loadOnboardedClinic.mockResolvedValue(newClinic);
    mocks.getTenantSubscriptionGate.mockResolvedValue("pending");
  });

  it.each(["/ajustes/suscripcion", "/ajustes/suscripcion?mp=volver"])("OWNER en onboarding → GET %s pasa, sin console.warn", async (path) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      passes(await panelGate(request(path)));
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it("las server actions de la página pasan (las frena requireSubscriptionOwnerContext)", async () => {
    passes(await panelGate(request("/ajustes/suscripcion", { method: "POST", headers: { "next-action": "abc" } })));
  });

  it.each(["/ajustes", "/ajustes/suscripcion/x", "/ajustes/suscripcionx", "/agenda", "/api/slots"])(
    "la misma OWNER → %s sigue rechazada con access_denied reason=onboarding_pending",
    async (path) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      try {
        const res = await panelGate(request(path));
        if (path.startsWith("/api/")) await expectUnauthorized(res);
        else expectRedirectToInicio(res);
        expect(warn.mock.calls).toEqual([["[auth] access_denied reason=onboarding_pending"]]);
      } finally {
        warn.mockRestore();
      }
    },
  );

  it("OWNER con el alta incompleta (setup) → /ajustes/suscripcion redirige a /inicio", async () => {
    mocks.loadOnboardedClinic.mockResolvedValue({ ...newClinic, setupComplete: false });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expectRedirectToInicio(await panelGate(request("/ajustes/suscripcion")));
      expect(warn.mock.calls).toEqual([["[auth] access_denied reason=onboarding_setup"]]);
    } finally {
      warn.mockRestore();
    }
  });

  it("STAFF con la suscripción pendiente → /ajustes/suscripcion redirige a /inicio", async () => {
    mocks.loadAccessFacts.mockResolvedValue(facts([{ tenantId: "clinic-new", role: "STAFF" }]));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expectRedirectToInicio(await panelGate(request("/ajustes/suscripcion")));
      expect(warn.mock.calls).toEqual([["[auth] access_denied reason=subscription_pending"]]);
    } finally {
      warn.mockRestore();
    }
  });

  it("usuaria operativa → /ajustes/suscripcion pasa (regresión)", async () => {
    mocks.loadAccessFacts.mockResolvedValue(legacyOwner);
    passes(await panelGate(request("/ajustes/suscripcion")));
  });
});

describe("matcher", () => {
  const matcher = new RegExp(`^${config.matcher[0]}$`);
  it("excludes the exact webhook", () => {
    expect(matcher.test("/api/webhooks/mercadopago")).toBe(false);
  });
  it("serves the Numa logo without authentication", () => {
    expect(matcher.test("/numa-logo.png")).toBe(false);
    expect(matcher.test("/numa-logo.png/private")).toBe(true);
  });
  it.each(["/opengraph-image.png", "/icon.png", "/apple-icon.png"])("serves %s for link previews without authentication", (pathname) => {
    expect(matcher.test(pathname)).toBe(false);
  });
  it("sirve /robots.txt sin autenticación", () => {
    expect(matcher.test("/robots.txt")).toBe(false);
  });
  it.each(["/robots.txt/x", "/robots.txtx", "/robotsXtxt", "/pacientes/robots.txt"])("la exclusión de robots es exacta: %s sigue protegida", (pathname) => {
    expect(matcher.test(pathname)).toBe(true);
  });
  // HU-029b (§B.6.6): el webhook de suscripciones de Arzium tampoco pasa por la puerta del panel.
  it("excluye el webhook exacto de suscripciones", () => {
    expect(matcher.test("/api/webhooks/mercadopago-suscripciones")).toBe(false);
    expect(matcher.test("/api/webhooks/mercadopago-suscripciones/x")).toBe(true);
    expect(matcher.test("/api/webhooks/mercadopago-otra")).toBe(true);
  });
  it.each(["/api/webhooks/other", "/api/webhooks/mercadopago-private", "/api/webhooks/mercadopago/other", "/agenda", "/api/professional/signature", "/api/professional/logo", "/api/mercadopago/oauth/callback"])("keeps %s protected", (pathname) => {
    expect(matcher.test(pathname)).toBe(true);
  });
  it.each(["/inicio", "/login", "/portal", "/api/auth/session", "/acerca", "/privacidad"])(
    "deja %s fuera de la puerta (públicas o con su propia sesión)",
    (pathname) => {
      expect(matcher.test(pathname)).toBe(false);
    },
  );
});

describe("middleware · modo soporte (025d, 16.6.1)", () => {
  const expiresAt = new Date("2030-01-01T00:00:00.000Z");
  const support = (mode: "READ_ONLY" | "READ_WRITE") => ({
    linked: true, memberships: [], platformOperator: true,
    activeSupportGrants: [{ id: "grant-1", tenantId: "legacy-tenant", mode, expiresAt }],
  });
  const opSession = { userId: "operator", user: { email: "op@arzium.test" }, expires: "2030-01-01" };
  const row = (kind: string, method: string, path: string, outcome: string) => ({
    actorUserId: "operator", tenantId: "legacy-tenant", grantId: "grant-1", kind, method, path, outcome,
  });
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.loadAccessFacts.mockResolvedValue(support("READ_ONLY"));
    mocks.loadOnboardedClinic.mockResolvedValue(null);
    mocks.getTenantSubscriptionGate.mockResolvedValue("pending");
    mocks.recordSupportRequest.mockResolvedValue(true);
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("página en READ_ONLY → next() + una fila PAGE/ALLOWED con el path sin query", async () => {
    passes(await panelGate(request("/pacientes/abc?token=secreto", { auth: opSession })));
    expect(mocks.recordSupportRequest).toHaveBeenCalledOnce();
    expect(mocks.recordSupportRequest).toHaveBeenCalledWith(row("PAGE", "GET", "/pacientes/abc", "ALLOWED"));
    expect(JSON.stringify(mocks.recordSupportRequest.mock.calls)).not.toContain("secreto");
  });

  it("POST /api/appointments en READ_ONLY → 403 read_only + fila API/DENIED_READ_ONLY, log sin path ni ids", async () => {
    const res = await panelGate(request("/api/appointments", { auth: opSession, method: "POST" }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "read_only" });
    expect(mocks.recordSupportRequest).toHaveBeenCalledWith(row("API", "POST", "/api/appointments", "DENIED_READ_ONLY"));
    expect(warn).toHaveBeenCalledWith("[support] denied reason=read_only kind=API");
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/appointments|grant-1|operator/);
  });

  it("GET a la API en READ_ONLY → pasa", async () => {
    passes(await panelGate(api(opSession)));
    expect(mocks.recordSupportRequest).toHaveBeenCalledWith(row("API", "GET", "/api/slots", "ALLOWED"));
  });

  it("server action en READ_ONLY → pasa al handler + fila ACTION/ALLOWED", async () => {
    passes(await panelGate(action(opSession)));
    expect(mocks.recordSupportRequest).toHaveBeenCalledWith(row("ACTION", "POST", "/pacientes", "ALLOWED"));
  });

  it("/ajustes/whatsapp en READ_WRITE → redirect /?soporte=bloqueado + DENIED_BLOCKED", async () => {
    mocks.loadAccessFacts.mockResolvedValue(support("READ_WRITE"));
    const res = await panelGate(request("/ajustes/whatsapp?x=1", { auth: opSession }));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://panel.example.test/?soporte=bloqueado");
    expect(mocks.recordSupportRequest).toHaveBeenCalledWith(row("PAGE", "GET", "/ajustes/whatsapp", "DENIED_BLOCKED"));
    expect(warn).toHaveBeenCalledWith("[support] denied reason=blocked kind=PAGE");
  });

  it("server action en /ajustes/whatsapp (READ_WRITE) → 403 blocked_in_support", async () => {
    mocks.loadAccessFacts.mockResolvedValue(support("READ_WRITE"));
    const res = await panelGate(request("/ajustes/whatsapp", { auth: opSession, method: "POST", headers: { "next-action": "x" } }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "blocked_in_support" });
  });

  it.each([
    "/api/professional/signature",
    "/api/mercadopago/oauth/callback?code=x",
    "/api/google-calendar/oauth/callback?code=x",
  ])("%s en READ_WRITE → 403 blocked_in_support", async (path) => {
    mocks.loadAccessFacts.mockResolvedValue(support("READ_WRITE"));
    const res = await panelGate(request(path, { auth: opSession }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "blocked_in_support" });
  });

  it("navegación a una ruta GET que escribe en READ_ONLY (página) → redirect /?soporte=solo-lectura", async () => {
    // Ningún GET de página escribe hoy; se fuerza con un DELETE de página para cubrir la rama.
    const res = await panelGate(request("/pacientes", { auth: opSession, method: "DELETE" }));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://panel.example.test/?soporte=solo-lectura");
  });

  it("POST a la API en READ_WRITE → pasa (auditado)", async () => {
    mocks.loadAccessFacts.mockResolvedValue(support("READ_WRITE"));
    passes(await panelGate(request("/api/appointments", { auth: opSession, method: "POST" })));
    expect(mocks.recordSupportRequest).toHaveBeenCalledWith(row("API", "POST", "/api/appointments", "ALLOWED"));
  });

  it("auditoría que falla → 503 en página (texto) y 503 JSON en API y acción, nunca next()", async () => {
    mocks.recordSupportRequest.mockResolvedValue(false);
    const pageRes = await panelGate(page(opSession));
    expect(pageRes.status).toBe(503);
    expect(pageRes.headers.get("x-middleware-next")).toBeNull();
    expect(await pageRes.text()).toBe("No pudimos registrar el acceso de soporte. Probá de nuevo en unos minutos.");
    const apiRes = await panelGate(api(opSession));
    expect(apiRes.status).toBe(503);
    expect(await apiRes.json()).toEqual({ error: "support_audit_unavailable" });
    const actionRes = await panelGate(action(opSession));
    expect(actionRes.status).toBe(503);
    expect(actionRes.headers.get("x-middleware-next")).toBeNull();
  });

  it("miembro → recordSupportRequest no se llama ni se loguea nada nuevo", async () => {
    mocks.loadAccessFacts.mockResolvedValue(legacyOwner);
    passes(await panelGate(page()));
    passes(await panelGate(request("/api/appointments", { method: "POST" })));
    passes(await panelGate(request("/ajustes/whatsapp")));
    expect(mocks.recordSupportRequest).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    ["sin permiso vigente (vencido o revocado)", { linked: true, memberships: [], platformOperator: true, activeSupportGrants: [] }, "support_no_grant"],
    ["operador revocado", { linked: true, memberships: [], platformOperator: false, activeSupportGrants: [] }, "no_membership"],
  ] as const)("operador %s → sin acceso (redirect/401), sin auditoría", async (_n, f, reason) => {
    mocks.loadAccessFacts.mockResolvedValue(f);
    expectRedirectToInicio(await panelGate(page(opSession)));
    await expectUnauthorized(await panelGate(api(opSession)));
    expect(mocks.recordSupportRequest).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(`[auth] access_denied reason=${reason}`);
  });

  it("soporte en un consultorio nuevo sin suscripción → sin acceso aunque pida /ajustes/suscripcion", async () => {
    mocks.loadAccessFacts.mockResolvedValue({
      ...support("READ_WRITE"),
      activeSupportGrants: [{ id: "grant-1", tenantId: "clinic-new", mode: "READ_WRITE", expiresAt }],
    });
    mocks.loadOnboardedClinic.mockResolvedValue({ name: "Nuevo", timeZone: "America/Montevideo", setupComplete: true });
    expectRedirectToInicio(await panelGate(request("/ajustes/suscripcion", { auth: opSession })));
    expect(mocks.recordSupportRequest).not.toHaveBeenCalled();
  });
});
