import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), cookies: {} as Record<string, string> }));
vi.mock("next/navigation", () => ({ usePathname: () => "/turnos" }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => (name in mocks.cookies ? { value: mocks.cookies[name] } : undefined) }) }));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/shell", () => ({
  getBotShellStatus: async () => "connected",
  getPendingInquiryCount: async () => 0,
  getProfessionalDisplayName: async () => "Ana Pérez",
}));
vi.mock("./sign-out-button", () => ({ SignOutButton: () => null }));
vi.mock("@/components/confirm", () => ({ ConfirmProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/components/pending-unload-guard", () => ({ PendingUnloadGuard: () => null }));
vi.mock("@/components/primitives/sonner", () => ({ Toaster: () => null }));

import { PanelShell } from "./panel-shell";

async function render(user: { name?: string | null; email?: string | null } | undefined) {
  mocks.auth.mockResolvedValue(user ? { user } : null);
  return renderToStaticMarkup(await PanelShell({ tenantId: "t1", children: null }));
}

describe("PanelShell: la tarjeta de la cuenta es de quien inició sesión", () => {
  beforeEach(() => mocks.auth.mockReset());

  it("muestra a la persona de la sesión, no a la profesional del consultorio", async () => {
    const html = await render({ name: "Sara Gómez", email: "sara@example.test" });
    expect(html).toContain('aria-label="Cuenta de Sara Gómez. WhatsApp conectado"');
    expect(html).not.toContain("Ana Pérez");
  });

  it.each([null, "  "])("sin nombre (%j) usa el email", async (name) => {
    const html = await render({ name, email: "sara@example.test" });
    expect(html).toContain('aria-label="Cuenta de sara@example.test. WhatsApp conectado"');
  });

  it("sin datos de la sesión, la cuenta sigue usable", async () => {
    expect(await render(undefined)).toContain('aria-label="Mi cuenta. WhatsApp conectado"');
  });
});

describe("PanelShell: tema de color", () => {
  beforeEach(() => {
    mocks.cookies = {};
  });

  it("el tema guardado sale en el HTML del servidor", async () => {
    mocks.cookies = { "nb-tema": "violeta" };
    expect(await render(undefined)).toContain("<style>html:root{--brand-hue:295;");
  });

  it("sin tema guardado, o con uno que no existe, queda el verde Numa", async () => {
    expect(await render(undefined)).not.toContain("<style>");
    mocks.cookies = { "nb-tema": "</style><script>" };
    expect(await render(undefined)).not.toContain("<style>");
  });
});
