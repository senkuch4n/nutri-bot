import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PanelLayout from "@/app/(panel)/layout";
import SubscriptionLayout from "@/app/(suscripcion)/layout";
import { PanelShell } from "./panel-shell";

const mocks = vi.hoisted(() => ({
  page: vi.fn(), subscription: vi.fn(), access: vi.fn(), support: vi.fn(),
  membership: vi.fn(), subscriptions: vi.fn(), charges: vi.fn(), tenant: vi.fn(), billing: vi.fn(),
}));
vi.mock("../../../../../packages/db/index", () => ({
  prisma: { tenantMembership: { findFirst: mocks.membership }, tenantSubscription: { findMany: mocks.subscriptions },
    subscriptionCharge: { findMany: mocks.charges }, tenant: { findUnique: mocks.tenant },
    subscriptionBillingSwitch: { findUnique: mocks.billing } },
}));
vi.mock("@nutri-bot/db/domain", async () => ({
  listCurrentOwnerLicenseNotices: (await import("../../../../../packages/db/domain/tenant-license-notices")).listCurrentOwnerLicenseNotices,
}));
vi.mock("@/lib/tenant-context", () => ({
  requirePageContext: mocks.page, requireSubscriptionPageContext: mocks.subscription, getTenantAccess: mocks.access,
}));
vi.mock("@/lib/shell", () => ({
  getSupportBannerData: mocks.support, getProfessionalDisplayName: async () => "Profesional",
  getBotShellStatus: async () => null, getPendingInquiryCount: async () => 0,
}));
vi.mock("next/headers", () => ({ cookies: async () => new Map() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("./app-sidebar", () => ({ AppSidebar: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("./mobile-topbar", () => ({ MobileTopbar: () => null }));
vi.mock("./sign-out-button", () => ({ SignOutButton: () => null }));
vi.mock("@/components/confirm", () => ({ ConfirmProvider: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/components/primitives/tooltip", () => ({ TooltipProvider: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/components/primitives/sonner", () => ({ Toaster: () => null }));
vi.mock("@/components/pending-unload-guard", () => ({ PendingUnloadGuard: () => null }));

const at = new Date("2026-12-05T23:00:00-03:00");
const hour = 3_600_000;
const owner = { tenantId: "clinic-a", userId: "owner-a" };
const paid = {
  id: "subscription-a", status: "ACTIVE", authorizedAt: new Date(+at - 720 * hour), canceledAt: null as Date | null,
  trialEndsAt: null, paidUntil: new Date(+at + 72 * hour), renewalRejectedAt: null,
};
const regularization = 'href="/ajustes/suscripcion"';

async function render(layout: typeof PanelLayout | typeof SubscriptionLayout) {
  const tree = await layout({ children: <p>Contenido accesible</p> });
  const html = renderToStaticMarkup(tree.type === PanelShell ? await PanelShell(tree.props) : tree);
  expect(html).toContain("Contenido accesible");
  return html;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(at);
  const ctx = { ...owner, access: { kind: "member", role: "OWNER" } };
  mocks.page.mockResolvedValue(ctx);
  mocks.subscription.mockResolvedValue({ ...owner, isOwner: true, onboarding: false });
  mocks.access.mockResolvedValue({ ok: true, ctx });
  mocks.membership.mockImplementation(async ({ where }) =>
    where.tenantId === owner.tenantId && where.userId === owner.userId && where.role === "OWNER" ? owner : null);
  mocks.charges.mockResolvedValue([]);
  mocks.tenant.mockResolvedValue({ billingExemptAt: null, trial: null });
  mocks.billing.mockResolvedValue({ enabledAt: new Date(0) });
  mocks.subscriptions.mockImplementation(async ({ where }) => where.tenantId === owner.tenantId ? [paid] : []);
});
afterEach(() => vi.useRealTimers());

it("shows only the current 72/48/24-hour warning at the exact thresholds, using the server tenant and user", async () => {
  vi.setSystemTime(new Date(+paid.paidUntil - 24 * hour));
  expect(await render(PanelLayout)).not.toContain(regularization); // Renews automatically: nothing to do.
  mocks.subscriptions.mockResolvedValue([{ ...paid, status: "CANCELED", canceledAt: new Date(+at - hour) }]);
  vi.setSystemTime(new Date(+at - 1));
  expect(await render(PanelLayout)).not.toContain(regularization);
  for (const hours of [72, 48, 24]) {
    vi.setSystemTime(new Date(+paid.paidUntil - hours * hour));
    const html = await render(PanelLayout);
    expect(html).toContain(regularization);
    expect(html.match(/Tu licencia vence en las próximas \d+ horas/g)).toEqual([`Tu licencia vence en las próximas ${hours} horas`]);
    expect(html).toContain("Revisá el estado de tu suscripción en el panel para evitar interrupciones.");
    expect(html.indexOf(regularization)).toBeLessThan(html.indexOf("Contenido accesible"));
  }
  expect(mocks.membership).toHaveBeenCalledWith(expect.objectContaining({ where: { ...owner, role: "OWNER" } }));
});

it("shows verified rejection and then suspension in regularization; verified coverage removes both", async () => {
  const rejected = { ...paid, paidUntil: at, renewalRejectedAt: at };
  mocks.subscriptions.mockResolvedValue([rejected]);
  const grace = await render(SubscriptionLayout);
  expect(grace).toContain("Se rechazó el pago de tu suscripción");
  expect(grace).toContain(regularization);
  expect(grace).not.toContain("Tu licencia está suspendida");
  vi.setSystemTime(new Date(+at + 48 * hour));
  const suspended = await render(SubscriptionLayout);
  expect(suspended).toContain("Tu licencia está suspendida");
  expect(suspended).toContain("El panel quedó en modo de solo lectura.");
  expect(suspended).toContain(regularization);
  mocks.subscriptions.mockResolvedValue([{ ...paid, paidUntil: new Date(+at + 150 * hour) }]);
  const restored = await render(SubscriptionLayout);
  expect(restored).not.toContain(regularization);
  expect(restored).not.toContain("Se rechazó el pago de tu suscripción");
  expect(restored).not.toContain("Tu licencia está suspendida");
});

describe.each([{ name: "panel", layout: PanelLayout }, { name: "subscription", layout: SubscriptionLayout }])("$name", ({ layout }) => {
  it("does not read or show notices for staff or support, preserving the support banner", async () => {
    mocks.subscription.mockResolvedValue({ ...owner, isOwner: false, onboarding: false });
    function setAccess(access: object) {
      const ctx = { ...owner, access };
      mocks.page.mockResolvedValue(ctx);
      mocks.access.mockResolvedValue({ ok: true, ctx });
    }
    setAccess({ kind: "member", role: "STAFF" });
    expect(await render(layout)).not.toContain(regularization);
    setAccess({ kind: "support" });
    mocks.support.mockResolvedValue({ name: "Consultorio", until: "01/12 09:05", mode: "READ_ONLY" });
    const support = await render(layout);
    expect(support).toContain("como soporte de Arzium");
    expect(support).not.toContain(regularization);
    expect(mocks.membership).not.toHaveBeenCalled();
  });

  it("rechecks the exact membership and keeps the content available if the read fails", async () => {
    mocks.membership.mockResolvedValueOnce(null);
    expect(await render(layout)).not.toContain(regularization);
    expect(mocks.subscriptions).not.toHaveBeenCalled();
    mocks.subscriptions.mockRejectedValueOnce(new Error("private billing read failure"));
    const html = await render(layout);
    expect(html).not.toContain(regularization);
    expect(html).not.toContain("private billing read failure");
    expect(mocks.subscriptions).toHaveBeenCalledTimes(1);
  });
});

it("preserves the minimal subscription onboarding layout without consulting existing-license notices", async () => {
  mocks.subscription.mockResolvedValue({ ...owner, isOwner: true, onboarding: true });
  mocks.access.mockResolvedValue({ ok: false, reason: "onboarding_pending", clinicName: "Consultorio nuevo" });
  const html = await render(SubscriptionLayout);
  expect(html).toContain("Consultorio nuevo");
  expect(html).not.toContain(regularization);
  expect(mocks.membership).not.toHaveBeenCalled();
});
