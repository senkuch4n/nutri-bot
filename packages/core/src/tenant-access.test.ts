import { describe, expect, it } from "vitest";
import {
  SUPPORT_BLOCKED_PATH_PREFIXES,
  SUPPORT_GRANT_DEFAULT_HOURS,
  SUPPORT_GRANT_MAX_HOURS,
  auditPath,
  canRemoveMember,
  canonicalEmail,
  decideSupportRequest,
  decideTenantAccess,
  isMutatingPanelRequest,
  isSupportBlockedPath,
  supportGrantWindow,
  validateSupportReason,
  type AccessFacts,
} from "./tenant-access";

const facts = (over: Partial<AccessFacts> = {}): AccessFacts => ({
  linked: true,
  memberships: [],
  platformOperator: false,
  activeSupportGrants: [],
  ...over,
});

describe("canonicalEmail", () => {
  it("recorta espacios y pasa a minúsculas", () => {
    expect(canonicalEmail(" Ana@Example.COM ")).toBe("ana@example.com");
  });
  it("recorta tabs y saltos de línea", () => {
    expect(canonicalEmail("\tBeto@Mail.com\n")).toBe("beto@mail.com");
  });
  it("es idempotente", () => {
    const once = canonicalEmail("  MiXto@Dominio.Ar ");
    expect(canonicalEmail(once)).toBe(once);
  });
  it("no toca un email ya canónico", () => {
    expect(canonicalEmail("ok@example.test")).toBe("ok@example.test");
  });
});

describe("decideTenantAccess", () => {
  it("sin User → unlinked", () => {
    expect(decideTenantAccess(null)).toEqual({ ok: false, reason: "unlinked" });
  });

  it("User sin googleSubject → unlinked aunque tenga membresía", () => {
    expect(decideTenantAccess(facts({ linked: false, memberships: [{ tenantId: "t1", role: "OWNER" }] })))
      .toEqual({ ok: false, reason: "unlinked" });
  });

  it("0 membresías sin operador → no_membership (identidad pendiente)", () => {
    expect(decideTenantAccess(facts())).toEqual({ ok: false, reason: "no_membership" });
  });

  it.each(["OWNER", "STAFF"] as const)("1 membresía %s → member con su tenant y rol", (role) => {
    expect(decideTenantAccess(facts({ memberships: [{ tenantId: "legacy-tenant", role }] }))).toEqual({
      ok: true,
      grant: { kind: "member", tenantId: "legacy-tenant", role },
    });
  });

  it("2 membresías → multiple_memberships (D7)", () => {
    expect(decideTenantAccess(facts({
      memberships: [{ tenantId: "a", role: "OWNER" }, { tenantId: "b", role: "STAFF" }],
    }))).toEqual({ ok: false, reason: "multiple_memberships" });
  });

  it("2 membresías → multiple_memberships aunque una esté fuera del candado", () => {
    expect(decideTenantAccess(facts({
      memberships: [{ tenantId: "legacy-tenant", role: "OWNER" }, { tenantId: "b", role: "STAFF" }],
    }), { enabledTenantIds: ["legacy-tenant"] })).toEqual({ ok: false, reason: "multiple_memberships" });
  });

  it("membresía en tenant fuera de enabledTenantIds → tenant_not_enabled", () => {
    expect(decideTenantAccess(facts({ memberships: [{ tenantId: "otro", role: "OWNER" }] }), {
      enabledTenantIds: ["legacy-tenant"],
    })).toEqual({ ok: false, reason: "tenant_not_enabled" });
  });

  it("membresía en tenant habilitado → member", () => {
    expect(decideTenantAccess(facts({ memberships: [{ tenantId: "legacy-tenant", role: "STAFF" }] }), {
      enabledTenantIds: ["legacy-tenant"],
    })).toEqual({ ok: true, grant: { kind: "member", tenantId: "legacy-tenant", role: "STAFF" } });
  });

  it("candado vacío → ningún tenant entra", () => {
    expect(decideTenantAccess(facts({ memberships: [{ tenantId: "legacy-tenant", role: "OWNER" }] }), {
      enabledTenantIds: [],
    })).toEqual({ ok: false, reason: "tenant_not_enabled" });
  });

  it("sin enabledTenantIds → cualquier tenant ok", () => {
    expect(decideTenantAccess(facts({ memberships: [{ tenantId: "cualquiera", role: "OWNER" }] }))).toEqual({
      ok: true,
      grant: { kind: "member", tenantId: "cualquiera", role: "OWNER" },
    });
  });

  it("rol desconocido desde la base → sin acceso", () => {
    const odd = facts({ memberships: [{ tenantId: "t", role: "ADMIN" as never }] });
    expect(decideTenantAccess(odd)).toEqual({ ok: false, reason: "no_membership" });
  });

  it("membresía + permiso de soporte → manda la membresía", () => {
    expect(decideTenantAccess(facts({
      memberships: [{ tenantId: "legacy-tenant", role: "STAFF" }],
      platformOperator: true,
      activeSupportGrants: [{ id: "g", tenantId: "otro", mode: "READ_WRITE", expiresAt: new Date() }],
    }))).toEqual({ ok: true, grant: { kind: "member", tenantId: "legacy-tenant", role: "STAFF" } });
  });
});

describe("decideTenantAccess · soporte (025d)", () => {
  const exp = new Date("2026-12-01T12:00:00.000Z");
  const g = (over: Partial<AccessFacts["activeSupportGrants"][number]> = {}) => ({
    id: "grant-1", tenantId: "legacy-tenant", mode: "READ_ONLY" as const, expiresAt: exp, ...over,
  });

  it("operador sin grants → support_no_grant", () => {
    expect(decideTenantAccess(facts({ platformOperator: true }))).toEqual({ ok: false, reason: "support_no_grant" });
  });

  it("operador con 1 grant → support con grantId, mode y expiresAt, sin role", () => {
    const d = decideTenantAccess(facts({ platformOperator: true, activeSupportGrants: [g({ mode: "READ_WRITE" })] }));
    expect(d).toEqual({
      ok: true,
      grant: { kind: "support", tenantId: "legacy-tenant", grantId: "grant-1", mode: "READ_WRITE", expiresAt: exp },
    });
    expect(d.ok && "role" in d.grant).toBe(false);
  });

  it("dos grants vigentes → support_multiple_grants", () => {
    expect(decideTenantAccess(facts({
      platformOperator: true,
      activeSupportGrants: [g(), g({ id: "grant-2", tenantId: "tenant-b" })],
    }))).toEqual({ ok: false, reason: "support_multiple_grants" });
  });

  it("platformOperator false con grants (hechos inconsistentes) → no_membership", () => {
    expect(decideTenantAccess(facts({ platformOperator: false, activeSupportGrants: [g()] })))
      .toEqual({ ok: false, reason: "no_membership" });
  });

  it("membresía + operador + grant de otro tenant → member del suyo (invariante 4)", () => {
    expect(decideTenantAccess(facts({
      memberships: [{ tenantId: "mio", role: "OWNER" }],
      platformOperator: true,
      activeSupportGrants: [g({ tenantId: "otro" })],
    }))).toEqual({ ok: true, grant: { kind: "member", tenantId: "mio", role: "OWNER" } });
  });

  it("grant con mode desconocido → support_no_grant", () => {
    expect(decideTenantAccess(facts({ platformOperator: true, activeSupportGrants: [g({ mode: "ADMIN" as never })] })))
      .toEqual({ ok: false, reason: "support_no_grant" });
  });

  it("enabledTenantIds sin el tenant del grant → tenant_not_enabled", () => {
    expect(decideTenantAccess(facts({ platformOperator: true, activeSupportGrants: [g({ tenantId: "tenant-b" })] }), {
      enabledTenantIds: ["legacy-tenant"],
    })).toEqual({ ok: false, reason: "tenant_not_enabled" });
  });

  it("enabledTenantIds con el tenant del grant → support", () => {
    const d = decideTenantAccess(facts({ platformOperator: true, activeSupportGrants: [g()] }), {
      enabledTenantIds: ["legacy-tenant"],
    });
    expect(d.ok && d.grant.kind).toBe("support");
  });

  it("!linked con grant → unlinked", () => {
    expect(decideTenantAccess(facts({ linked: false, platformOperator: true, activeSupportGrants: [g()] })))
      .toEqual({ ok: false, reason: "unlinked" });
  });

  it("platformOperator truthy no booleano → no da acceso (falla cerrado)", () => {
    expect(decideTenantAccess(facts({ platformOperator: "yes" as never, activeSupportGrants: [g()] })))
      .toEqual({ ok: false, reason: "no_membership" });
  });
});

describe("isMutatingPanelRequest", () => {
  const req = (method: string, pathname: string, isServerAction = false) => ({ method, pathname, isServerAction });

  it.each([
    ["GET página", req("GET", "/pacientes"), false],
    ["HEAD", req("HEAD", "/pacientes"), false],
    ["GET /api/slots", req("GET", "/api/slots"), false],
    ["get en minúsculas", req("get", "/turnos"), false],
    ["POST con server action", req("POST", "/pacientes", true), true],
    ["GET con server action", req("GET", "/pacientes", true), true],
    ["POST a la API", req("POST", "/api/appointments"), true],
    ["PUT a la API", req("PUT", "/api/professional/logo"), true],
    ["DELETE a la API", req("DELETE", "/api/professional/signature"), true],
    ["PATCH", req("PATCH", "/api/appointments"), true],
    ["GET al callback de MP (escribe)", req("GET", "/api/mercadopago/oauth/callback"), true],
    ["GET al callback de MP con barra final", req("GET", "/api/mercadopago/oauth/callback/"), true],
    ["GET a un prefijo del callback no cuenta", req("GET", "/api/mercadopago/oauth"), false],
    ["GET al callback de Google Calendar (escribe, 025d)", req("GET", "/api/google-calendar/oauth/callback"), true],
    ["GET al callback de Google Calendar con barra final", req("GET", "/api/google-calendar/oauth/callback/"), true],
    ["GET al inicio del OAuth de Google Calendar no cuenta", req("GET", "/api/google-calendar/oauth"), false],
  ])("%s → %s", (_name, r, expected) => {
    expect(isMutatingPanelRequest(r)).toBe(expected);
  });
});

describe("canRemoveMember (7.2.1)", () => {
  const owner = { userId: "u-owner", role: "OWNER" as const };
  it.each([
    ["actor STAFF → not_owner", { actor: { userId: "u-staff", role: "STAFF" as const }, target: { userId: "u-x", role: "STAFF" as const }, ownerCount: 1 }, { ok: false, reason: "not_owner" }],
    ["actor soporte (role null) → not_owner", { actor: { userId: "op", role: null }, target: { userId: "u-x", role: "STAFF" as const }, ownerCount: 1 }, { ok: false, reason: "not_owner" }],
    ["target null (otro consultorio o inventado) → not_member", { actor: owner, target: null, ownerCount: 1 }, { ok: false, reason: "not_member" }],
    ["target = actor → self", { actor: owner, target: { userId: "u-owner", role: "OWNER" as const }, ownerCount: 2 }, { ok: false, reason: "self" }],
    ["target OWNER con ownerCount 1 → last_owner", { actor: owner, target: { userId: "u-other", role: "OWNER" as const }, ownerCount: 1 }, { ok: false, reason: "last_owner" }],
    ["target OWNER con 2 → ok (C5)", { actor: owner, target: { userId: "u-other", role: "OWNER" as const }, ownerCount: 2 }, { ok: true }],
    ["target STAFF → ok", { actor: owner, target: { userId: "u-staff", role: "STAFF" as const }, ownerCount: 1 }, { ok: true }],
  ] as const)("%s", (_name, input, expected) => {
    expect(canRemoveMember(input)).toEqual(expected);
  });

  it("not_owner gana sobre cualquier otra regla (soporte nunca quita, ni a sí mismo)", () => {
    expect(canRemoveMember({ actor: { userId: "op", role: null }, target: null, ownerCount: 0 })).toEqual({ ok: false, reason: "not_owner" });
  });
});

describe("supportGrantWindow (C1)", () => {
  const now = new Date("2026-11-29T10:00:00.000Z");
  it("default 24 h → expiresAt = now + 24 h y startsAt = now", () => {
    expect(SUPPORT_GRANT_DEFAULT_HOURS).toBe(24);
    expect(supportGrantWindow({ now, hours: SUPPORT_GRANT_DEFAULT_HOURS })).toEqual({
      ok: true,
      startsAt: now,
      expiresAt: new Date("2026-11-30T10:00:00.000Z"),
    });
  });
  it("168 h (7 días) es el máximo y vale", () => {
    expect(SUPPORT_GRANT_MAX_HOURS).toBe(168);
    expect(supportGrantWindow({ now, hours: 168 })).toEqual({
      ok: true, startsAt: now, expiresAt: new Date("2026-12-06T10:00:00.000Z"),
    });
  });
  it("1 h vale", () => {
    const r = supportGrantWindow({ now, hours: 1 });
    expect(r.ok && r.expiresAt.getTime() - r.startsAt.getTime()).toBe(3_600_000);
  });
  it.each([0, -1, 169, 1.5, Number.NaN, Number.POSITIVE_INFINITY])("%s → invalid_hours", (hours) => {
    expect(supportGrantWindow({ now, hours })).toEqual({ ok: false, reason: "invalid_hours" });
  });
  it("no comparte la instancia de now", () => {
    const r = supportGrantWindow({ now, hours: 2 });
    expect(r.ok && r.startsAt).not.toBe(now);
  });
});

describe("validateSupportReason", () => {
  it('"  ab " → inválido (2 caracteres después del trim)', () => {
    expect(validateSupportReason("  ab ")).toEqual({ ok: false, reason: "invalid_reason" });
  });
  it("3 caracteres ok y aplica trim", () => {
    expect(validateSupportReason("  abc  ")).toEqual({ ok: true, reason: "abc" });
  });
  it("200 ok; 201 inválido", () => {
    expect(validateSupportReason("x".repeat(200))).toEqual({ ok: true, reason: "x".repeat(200) });
    expect(validateSupportReason("x".repeat(201))).toEqual({ ok: false, reason: "invalid_reason" });
  });
  it.each(["revisar\nturnos", "revisar\rturnos", "revisar turnos\n"])("con salto de línea %j → inválido", (raw) => {
    expect(validateSupportReason(raw)).toEqual({ ok: false, reason: "invalid_reason" });
  });
  it("vacío → inválido", () => {
    expect(validateSupportReason("")).toEqual({ ok: false, reason: "invalid_reason" });
  });
});

describe("auditPath", () => {
  it.each([
    ["/pacientes/abc?token=x#y", "/pacientes/abc"],
    ["https://numa.arzium.com.ar/pacientes/abc?x=1", "/pacientes/abc"],
    ["https://numa.arzium.com.ar", "/"],
    ["https://numa.arzium.com.ar?x=1", "/"],
    ["", "/"],
    ["?token=x", "/"],
    ["#frag", "/"],
    ["pacientes", "/pacientes"],
    ["/con espacio/y\ttab", "/conespacio/ytab"],
    ["/pacientes/%20abc", "/pacientes/%20abc"],
  ])("%j → %j", (input, expected) => {
    expect(auditPath(input)).toBe(expected);
  });
  it("trunca a 300", () => {
    const out = auditPath(`/${"a".repeat(399)}`);
    expect(out).toHaveLength(300);
    expect(out.startsWith("/")).toBe(true);
  });
  it("nunca contiene ? # ni espacios", () => {
    for (const input of ["/a?b#c", "https://h/x y?z", " /a b ", "/x#?y", "//h?#"]) {
      expect(auditPath(input)).not.toMatch(/[?#\s]/);
      expect(auditPath(input).startsWith("/")).toBe(true);
    }
  });
});

describe("isSupportBlockedPath (C2)", () => {
  it("los 4 prefijos y sus subrutas sí", () => {
    expect(SUPPORT_BLOCKED_PATH_PREFIXES).toEqual([
      "/ajustes/whatsapp", "/api/professional/signature", "/api/mercadopago/oauth", "/api/google-calendar/oauth",
    ]);
    for (const prefix of SUPPORT_BLOCKED_PATH_PREFIXES) {
      expect(isSupportBlockedPath(prefix)).toBe(true);
      expect(isSupportBlockedPath(`${prefix}/`)).toBe(true);
      expect(isSupportBlockedPath(`${prefix}/callback`)).toBe(true);
    }
  });
  it.each(["/ajustes", "/ajustes/whatsappx", "/api/professional/logo", "/", "/api/mercadopago/oauthx"])("%s no", (p) => {
    expect(isSupportBlockedPath(p)).toBe(false);
  });
  it("doble barra no esquiva el bloqueo", () => {
    expect(isSupportBlockedPath("//ajustes//whatsapp")).toBe(true);
  });
});

describe("decideSupportRequest", () => {
  it.each([
    ["READ_ONLY + PAGE GET → ALLOWED", { mode: "READ_ONLY", kind: "PAGE", method: "GET", pathname: "/pacientes" }, "ALLOWED"],
    ["READ_ONLY + API GET → ALLOWED", { mode: "READ_ONLY", kind: "API", method: "GET", pathname: "/api/slots" }, "ALLOWED"],
    ["READ_ONLY + API POST → DENIED_READ_ONLY", { mode: "READ_ONLY", kind: "API", method: "POST", pathname: "/api/appointments" }, "DENIED_READ_ONLY"],
    ["READ_ONLY + API DELETE → DENIED_READ_ONLY", { mode: "READ_ONLY", kind: "API", method: "DELETE", pathname: "/api/professional/logo" }, "DENIED_READ_ONLY"],
    ["READ_ONLY + ACTION → ALLOWED (decide el handler)", { mode: "READ_ONLY", kind: "ACTION", method: "POST", pathname: "/pacientes" }, "ALLOWED"],
    ["READ_ONLY + GET callback de MP → DENIED_BLOCKED", { mode: "READ_ONLY", kind: "API", method: "GET", pathname: "/api/mercadopago/oauth/callback" }, "DENIED_BLOCKED"],
    ["READ_WRITE + /ajustes/whatsapp → DENIED_BLOCKED", { mode: "READ_WRITE", kind: "PAGE", method: "GET", pathname: "/ajustes/whatsapp" }, "DENIED_BLOCKED"],
    ["READ_WRITE + ACTION en /ajustes/whatsapp → DENIED_BLOCKED", { mode: "READ_WRITE", kind: "ACTION", method: "POST", pathname: "/ajustes/whatsapp" }, "DENIED_BLOCKED"],
    ["READ_WRITE + API POST → ALLOWED", { mode: "READ_WRITE", kind: "API", method: "POST", pathname: "/api/appointments" }, "ALLOWED"],
    ["READ_ONLY + GET callback de Google Calendar → DENIED_BLOCKED", { mode: "READ_ONLY", kind: "API", method: "GET", pathname: "/api/google-calendar/oauth/callback" }, "DENIED_BLOCKED"],
    ["READ_WRITE + firma → DENIED_BLOCKED", { mode: "READ_WRITE", kind: "API", method: "GET", pathname: "/api/professional/signature" }, "DENIED_BLOCKED"],
    ["modo desconocido + API POST → DENIED_READ_ONLY (falla cerrado)", { mode: "ADMIN", kind: "API", method: "POST", pathname: "/api/appointments" }, "DENIED_READ_ONLY"],
  ] as const)("%s", (_name, input, expected) => {
    expect(decideSupportRequest(input as Parameters<typeof decideSupportRequest>[0])).toBe(expected);
  });
});
