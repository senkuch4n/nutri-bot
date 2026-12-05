// 025d (Δ6, Q5): en modo soporte los PDF salen sin la imagen de la firma (C2); nombre y matrícula quedan.
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ assets: vi.fn(), professional: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@nutri-bot/db/domain", () => ({
  getProfessionalPdfAssets: mocks.assets,
  getTenantProfessional: mocks.professional,
}));

import { loadDesignBranding } from "./document-design/design-branding";
import { loadProfessionalPdfBranding } from "./professional-pdf";

const PNG = { data: Buffer.from([0x89, 0x50, 0x4e, 0x47]), mimeType: "image/png" };
const assets = {
  title: "Lic.", name: "Daiana Ponce", licenseNumber: "MP 123",
  logo: PNG, signature: PNG, pdfAccentColor: null, pdfFooterText: null,
};
const member = { tenantId: "legacy-tenant", access: { kind: "member", tenantId: "legacy-tenant", role: "OWNER" } as const };
const support = (mode: "READ_ONLY" | "READ_WRITE") => ({
  tenantId: "legacy-tenant",
  access: { kind: "support", tenantId: "legacy-tenant", grantId: "g", mode, expiresAt: new Date() } as const,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.assets.mockResolvedValue(assets);
  mocks.professional.mockResolvedValue({ timezone: "America/Argentina/Buenos_Aires" });
});

describe("loadProfessionalPdfBranding", () => {
  it("miembro → con la imagen de la firma", async () => {
    const b = await loadProfessionalPdfBranding(member);
    expect(b.signature.image).toEqual(PNG);
    expect(b.signature.nameLine).toContain("Daiana Ponce");
  });

  it("sin access (TenantRef a secas) → con la firma, como antes", async () => {
    expect((await loadProfessionalPdfBranding({ tenantId: "legacy-tenant" })).signature.image).toEqual(PNG);
  });

  it.each(["READ_ONLY", "READ_WRITE"] as const)("soporte %s → signature.image null, nombre y matrícula se mantienen", async (mode) => {
    const b = await loadProfessionalPdfBranding(support(mode));
    expect(b.signature.image).toBeNull();
    expect(b.signature.nameLine).toContain("Daiana Ponce");
    expect(b.signature.licenseLine).toContain("MP 123");
    expect(b.logo).toEqual(PNG);
  });
});

describe("loadDesignBranding (HU-032a)", () => {
  it("miembro → con la firma", async () => {
    expect((await loadDesignBranding(member)).signature).toEqual(PNG);
  });

  it("soporte → sin la firma, con nombre y matrícula", async () => {
    const b = await loadDesignBranding(support("READ_WRITE"));
    expect(b.signature).toBeNull();
    expect(b.professional).toEqual({ title: "Lic.", name: "Daiana Ponce", licenseNumber: "MP 123" });
  });
});
