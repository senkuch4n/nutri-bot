// HU-029b (§B.6.7 punto 4): /ajustes/suscripcion con el shell del panel (operativa) o con un layout mínimo
// (OWNER en onboarding de HU-026: sin sidebar ni estado del bot). El (panel)/layout usa el mismo PanelShell.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ sub: vi.fn(), access: vi.fn(), page: vi.fn(), shell: vi.fn(), banner: vi.fn() }));
vi.mock("@/lib/shell", () => ({ getSupportBannerData: mocks.banner }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/tenant-context", () => ({
  requireSubscriptionPageContext: mocks.sub,
  getTenantAccess: mocks.access,
  requirePageContext: mocks.page,
}));
vi.mock("@/components/shell/panel-shell", () => ({
  PanelShell: ({ tenantId, supportBanner, children }: { tenantId: string; supportBanner?: React.ReactNode; children: React.ReactNode }) => {
    mocks.shell(tenantId);
    return <div data-shell={tenantId}>{supportBanner}{children}</div>;
  },
}));
vi.mock("@/components/shell/sign-out-button", () => ({ SignOutButton: () => <button type="submit">Cerrar sesión</button> }));
vi.mock("@/components/confirm", () => ({ ConfirmProvider: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/components/primitives/sonner", () => ({ Toaster: () => <div data-toaster="" /> }));

import SubscriptionLayout from "./layout";
import PanelLayout from "../(panel)/layout";

const base = { userId: "u1", tenantId: "clinic-new", isOwner: true, timeZone: "America/Montevideo" };

describe("(suscripcion)/layout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.banner.mockResolvedValue(null);
  });

  it("OWNER en onboarding → layout mínimo con el nombre del consultorio, sin el shell del panel", async () => {
    mocks.sub.mockResolvedValue({ ...base, onboarding: true });
    mocks.access.mockResolvedValue({ ok: false, reason: "onboarding_pending", clinicName: "Consultorio Nuevo", email: null, ...base });
    const out = renderToStaticMarkup(await SubscriptionLayout({ children: <p>contenido</p> }));
    expect(out).toContain("contenido");
    expect(out).toContain("Consultorio Nuevo");
    expect(out).toContain("Cerrar sesión");
    expect(out).toContain("data-toaster");
    expect(out).not.toContain("data-shell");
    expect(mocks.shell).not.toHaveBeenCalled();
  });

  it("operativa → shell del panel con el tenant del contexto", async () => {
    mocks.sub.mockResolvedValue({ ...base, tenantId: "legacy-tenant", onboarding: false });
    mocks.access.mockResolvedValue({ ok: true, ctx: { tenantId: "legacy-tenant", access: { kind: "member", tenantId: "legacy-tenant", role: "OWNER" } } });
    const out = renderToStaticMarkup(await SubscriptionLayout({ children: <p>contenido</p> }));
    expect(out).toBe('<div data-shell="legacy-tenant"><p>contenido</p></div>');
  });

  it("025d: soporte operativo → la franja de soporte también acá", async () => {
    mocks.sub.mockResolvedValue({ ...base, tenantId: "legacy-tenant", isOwner: false, onboarding: false });
    mocks.access.mockResolvedValue({ ok: true, ctx: { tenantId: "legacy-tenant", access: { kind: "support" } } });
    mocks.banner.mockResolvedValue({ name: "Lic. Daiana Ponce", until: "01/12 09:05", mode: "READ_ONLY" });
    const out = renderToStaticMarkup(await SubscriptionLayout({ children: <p>contenido</p> }));
    expect(out).toContain("como soporte de Arzium");
    expect(out).toContain('role="status"');
  });

  it("sin acceso → la puerta redirige (no renderiza nada)", async () => {
    mocks.sub.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(SubscriptionLayout({ children: null })).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.shell).not.toHaveBeenCalled();
  });
});

describe("(panel)/layout después de extraer PanelShell", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.banner.mockResolvedValue(null);
  });

  it("usa requirePageContext y el mismo PanelShell con su tenant", async () => {
    mocks.page.mockResolvedValue({ tenantId: "legacy-tenant", access: { kind: "member", tenantId: "legacy-tenant", role: "OWNER" } });
    const out = renderToStaticMarkup(await PanelLayout({ ajustes: null, children: <p>panel</p> }));
    expect(out).toBe('<div data-shell="legacy-tenant"><p>panel</p></div>');
  });
});

describe("(panel)/layout · franja de modo soporte (025d)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("soporte → franja con el nombre, modo y vencimiento, arriba del contenido", async () => {
    const ctx = { tenantId: "legacy-tenant", access: { kind: "support", mode: "READ_WRITE" } };
    mocks.page.mockResolvedValue(ctx);
    mocks.banner.mockResolvedValue({ name: "Lic. Daiana Ponce", until: "01/12 09:05", mode: "READ_WRITE" });
    const out = renderToStaticMarkup(await PanelLayout({ ajustes: null, children: <p>panel</p> }));
    expect(mocks.banner).toHaveBeenCalledWith(ctx);
    expect(out).toContain("Estás viendo el consultorio Lic. Daiana Ponce como soporte de Arzium. Cada acción queda registrada.");
    expect(out).toContain("Con permiso para editar · vence el 01/12 09:05");
    expect(out.indexOf("soporte de Arzium")).toBeLessThan(out.indexOf("<p>panel</p>"));
  });

  it("miembro → sin franja", async () => {
    mocks.page.mockResolvedValue({ tenantId: "legacy-tenant", access: { kind: "member" } });
    mocks.banner.mockResolvedValue(null);
    const out = renderToStaticMarkup(await PanelLayout({ ajustes: null, children: <p>panel</p> }));
    expect(out).not.toContain("soporte");
  });
});
