// HU-033 (025c): las funciones del portal del shell leen la profesional del consultorio que se les pasa.
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ summary: vi.fn(), count: vi.fn(), botStatus: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@nutri-bot/db", () => ({ prisma: { botStatus: { findUnique: mocks.botStatus } } }));
vi.mock("@nutri-bot/db/domain", () => ({ findTenantProfessionalSummary: mocks.summary, countPendingInquiries: mocks.count }));

import { getPortalDocumentTitle, getProfessionalPortalContact, getSupportBannerData } from "./shell";

const PRO_B = { name: "Ana Pérez", title: "Lic.", phoneJid: "5493510000000@s.whatsapp.net", botPaused: false };

describe("shell del portal por consultorio", () => {
  beforeEach(() => vi.resetAllMocks());

  it("getProfessionalPortalContact usa la profesional del consultorio pedido", async () => {
    mocks.summary.mockResolvedValue(PRO_B);
    expect(await getProfessionalPortalContact("tenant-b")).toEqual({
      name: "Lic. Ana Pérez",
      whatsappUrl: "https://wa.me/5493510000000",
    });
    expect(mocks.summary.mock.calls).toEqual([["tenant-b"]]);
  });

  it("getProfessionalPortalContact sin profesional (o error) → nulls, nunca tira", async () => {
    mocks.summary.mockResolvedValue(null);
    expect(await getProfessionalPortalContact("tenant-x")).toEqual({ name: null, whatsappUrl: null });
    mocks.summary.mockRejectedValue(new Error("db caída"));
    expect(await getProfessionalPortalContact("tenant-x")).toEqual({ name: null, whatsappUrl: null });
  });

  it("getPortalDocumentTitle usa el consultorio pedido y nunca tira", async () => {
    mocks.summary.mockResolvedValue(PRO_B);
    expect(await getPortalDocumentTitle("tenant-b")).toContain("Ana Pérez");
    expect(mocks.summary.mock.calls).toEqual([["tenant-b"]]);
    mocks.summary.mockRejectedValue(new Error("db caída"));
    await expect(getPortalDocumentTitle("tenant-b")).resolves.toEqual(expect.any(String));
  });
});

describe("getSupportBannerData (025d)", () => {
  beforeEach(() => vi.resetAllMocks());
  const expiresAt = new Date("2026-12-01T12:05:00.000Z");
  const support = (mode: "READ_ONLY" | "READ_WRITE") => ({
    tenantId: "tenant-b",
    access: { kind: "support", tenantId: "tenant-b", grantId: "g", mode, expiresAt } as const,
  });

  it("nombre de la profesional del consultorio del permiso y vencimiento en su zona", async () => {
    mocks.summary.mockResolvedValue({ ...PRO_B, timezone: "America/Argentina/Buenos_Aires" });
    expect(await getSupportBannerData(support("READ_ONLY"))).toEqual({ name: "Lic. Ana Pérez", until: "01/12 09:05", mode: "READ_ONLY" });
    expect(mocks.summary.mock.calls).toEqual([["tenant-b"]]);
  });

  it("sin profesional → name null y zona por defecto; nunca tira", async () => {
    mocks.summary.mockResolvedValue(null);
    expect(await getSupportBannerData(support("READ_WRITE"))).toEqual({ name: null, until: "01/12 09:05", mode: "READ_WRITE" });
  });

  it("zona inválida → cae en la zona por defecto", async () => {
    mocks.summary.mockResolvedValue({ ...PRO_B, timezone: "No/Zona" });
    expect((await getSupportBannerData(support("READ_ONLY")))?.until).toBe("01/12 09:05");
  });

  it("miembro → null, sin consultar", async () => {
    expect(await getSupportBannerData({ tenantId: "t", access: { kind: "member", tenantId: "t", role: "OWNER" } })).toBeNull();
    expect(mocks.summary).not.toHaveBeenCalled();
  });
});
