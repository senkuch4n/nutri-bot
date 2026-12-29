// PDF del plan en el panel, acotado al consultorio de la sesión (mocks, sin base).
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getTenantContext: vi.fn(), getPlanPdf: vi.fn() }));
vi.mock("@/lib/tenant-context", () => ({ getTenantContext: mocks.getTenantContext }));
vi.mock("@nutri-bot/db/domain", () => ({ getPlanPdf: mocks.getPlanPdf }));

import { GET } from "./route";

const ctx = { userId: "u", tenantId: "tenant-a", agendaId: "agenda-a", professionalId: 1 };
const support = { ...ctx, access: { kind: "support", grantId: "g1", mode: "READ_ONLY", expiresAt: new Date() } };
const call = () => GET(new Request("http://localhost/x"), { params: Promise.resolve({ id: "p1", planId: "pl1" }) });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getTenantContext.mockResolvedValue(ctx);
  mocks.getPlanPdf.mockResolvedValue({ data: Buffer.from("%PDF-1.4"), fileName: "plan-verano.pdf" });
});

describe("GET planes/[planId]/pdf", () => {
  it("baja el archivo del plan, con su nombre y sin cache", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(mocks.getPlanPdf).toHaveBeenCalledWith(ctx, "pl1", "p1");
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="plan-verano.pdf"');
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.text()).toBe("%PDF-1.4");
  });

  it("sin sesión → 401, sin leer el PDF", async () => {
    mocks.getTenantContext.mockResolvedValue(null);
    expect((await call()).status).toBe(401);
    expect(mocks.getPlanPdf).not.toHaveBeenCalled();
  });

  it("plan ajeno, inexistente o sin PDF → 404, también para soporte", async () => {
    mocks.getPlanPdf.mockResolvedValue(null);
    expect((await call()).status).toBe(404);
    mocks.getTenantContext.mockResolvedValue(support);
    expect((await call()).status).toBe(404);
  });

  it("soporte → 403 sin bytes del PDF", async () => {
    mocks.getTenantContext.mockResolvedValue(support);
    const res = await call();
    expect(res.status).toBe(403);
    expect(await res.text()).not.toContain("%PDF");
  });
});
