// HU-032a (SDD 13.4): generación del PDF del plan con el diseño predeterminado o legacy. Todo mockeado.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CLASSIC_PLAN_DESIGN } from "@nutri-bot/core/document-design";

vi.mock("server-only", () => ({}));

const m = vi.hoisted(() => ({
  getPlan: vi.fn(),
  getTenantProfessional: vi.fn(),
  savePlanPdf: vi.fn(),
  getDefaultDocumentDesign: vi.fn(),
  getDocumentAssetsForRender: vi.fn(),
  renderPlanPdf: vi.fn(),
  renderDesignedPlanPdf: vi.fn(),
  loadDesignBranding: vi.fn(),
  patientFind: vi.fn(),
  professionalFind: vi.fn(),
}));
vi.mock("@nutri-bot/db", () => ({
  prisma: { patient: { findUniqueOrThrow: m.patientFind }, professional: { findUnique: m.professionalFind } },
}));
vi.mock("@nutri-bot/db/domain", () => ({
  getPlan: m.getPlan,
  getTenantProfessional: m.getTenantProfessional,
  savePlanPdf: m.savePlanPdf,
}));
vi.mock("@nutri-bot/db/domain/documentDesigns", () => ({
  getDefaultDocumentDesign: m.getDefaultDocumentDesign,
  getDocumentAssetsForRender: m.getDocumentAssetsForRender,
}));
vi.mock("@/lib/plan-pdf", () => ({ renderPlanPdf: m.renderPlanPdf }));
vi.mock("@/lib/document-design/render-plan-design", () => ({ renderDesignedPlanPdf: m.renderDesignedPlanPdf }));
vi.mock("@/lib/document-design/design-branding", () => ({ loadDesignBranding: m.loadDesignBranding }));

import { DesignRenderError } from "@/lib/document-design/design-render-error";
import { PdfRenderBusyError } from "@/lib/pdf-render-queue";
import { generatePlanPdf } from "./plan-pdf-generation";

const T = { tenantId: "tenant-a" };
const PLAN = {
  id: "plan-1", patientId: "pat-1", title: "Plan Verano", notes: "Notas", meals: [],
  sections: [{ id: "s1", title: "Recomendaciones", body: "Agua", order: 0 }],
};
const LOGO = Buffer.from("logo");
const DESIGN = { id: "design-1", name: "Plan verde", revision: 4, content: structuredClone(CLASSIC_PLAN_DESIGN) };

beforeEach(() => {
  vi.resetAllMocks();
  m.getPlan.mockResolvedValue(PLAN);
  m.patientFind.mockResolvedValue({ id: "pat-1", name: "Paciente (TEST)", phone: "5490000000001", whatsappJid: "5490000000001@s.whatsapp.net" });
  m.getTenantProfessional.mockResolvedValue({ id: 7, name: "Daiana", pdfAccentColor: "#477863", pdfFooterText: "Pie propio" });
  m.professionalFind.mockResolvedValue({ logoData: LOGO, logoMimeType: "image/webp" });
  m.renderPlanPdf.mockResolvedValue(Buffer.from("%PDF-legacy"));
  m.renderDesignedPlanPdf.mockResolvedValue(Buffer.from("%PDF-design"));
  m.loadDesignBranding.mockResolvedValue({ professional: { title: null, name: "Daiana", licenseNumber: null } });
  m.getDocumentAssetsForRender.mockResolvedValue(new Map());
  m.savePlanPdf.mockResolvedValue({});
});

describe("generatePlanPdf", () => {
  it("sin predeterminado: renderPlanPdf con exactamente las entradas de hoy y savePlanPdf con design: null", async () => {
    m.getDefaultDocumentDesign.mockResolvedValue(null);
    const res = await generatePlanPdf(T, "plan-1");
    expect(res).toEqual({ ok: true, designName: null, patient: { phone: "5490000000001", whatsappJid: "5490000000001@s.whatsapp.net" } });
    expect(m.getDefaultDocumentDesign).toHaveBeenCalledWith(T, "PLAN");
    const label = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium" }).format(new Date());
    expect(m.renderPlanPdf).toHaveBeenCalledWith({
      planTitle: "Plan Verano",
      planNotes: "Notas",
      patientName: "Paciente (TEST)",
      professionalName: "Daiana",
      // El logo legacy no se filtra por formato (igual que antes).
      logo: { data: LOGO, mimeType: "image/webp" },
      meals: [],
      generatedAtLabel: label,
      accentColor: "#477863",
      footerText: "Pie propio",
      sections: [{ title: "Recomendaciones", body: "Agua" }],
    });
    expect(m.professionalFind.mock.calls[0]![0].where).toEqual({ id_tenantId: { id: 7, tenantId: "tenant-a" } });
    expect(m.savePlanPdf).toHaveBeenCalledWith(T, "plan-1", { data: Buffer.from("%PDF-legacy"), fileName: "plan-plan-verano.pdf", design: null });
    expect(m.renderDesignedPlanPdf).not.toHaveBeenCalled();
  });

  it("con predeterminado: renderDesignedPlanPdf y savePlanPdf con { id, revision }", async () => {
    m.getDefaultDocumentDesign.mockResolvedValue(DESIGN);
    const res = await generatePlanPdf(T, "plan-1");
    expect(res).toMatchObject({ ok: true, designName: "Plan verde" });
    const [content, input, , assets] = m.renderDesignedPlanPdf.mock.calls[0]!;
    expect(content).toBe(DESIGN.content);
    expect(input).toMatchObject({ planTitle: "Plan Verano", patientName: "Paciente (TEST)", sections: [{ title: "Recomendaciones", body: "Agua" }] });
    expect(input.issuedAt).toBeInstanceOf(Date);
    expect(assets).toEqual(new Map());
    expect(m.getDocumentAssetsForRender).toHaveBeenCalledWith(T, []);
    expect(m.loadDesignBranding).toHaveBeenCalledWith(T);
    expect(m.savePlanPdf).toHaveBeenCalledWith(T, "plan-1", {
      data: Buffer.from("%PDF-design"), fileName: "plan-plan-verano.pdf", design: { id: "design-1", revision: 4 },
    });
    expect(m.renderPlanPdf).not.toHaveBeenCalled();
  });

  it("DesignRenderError → design_render_failed con el texto exacto y sin savePlanPdf", async () => {
    m.getDefaultDocumentDesign.mockResolvedValue(DESIGN);
    m.renderDesignedPlanPdf.mockRejectedValue(new DesignRenderError("asset_missing"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await generatePlanPdf(T, "plan-1");
    expect(res).toEqual({
      ok: false,
      code: "design_render_failed",
      designName: "Plan verde",
      error: "No pudimos generar el PDF con el diseño Plan verde. Revisá el diseño o generalo con el diseño Clásico.",
    });
    expect(m.savePlanPdf).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith("[design] render_failed reason=asset_missing designId=design-1 planId=plan-1");
    log.mockRestore();
  });

  it("useLegacy → legacy aunque haya predeterminado", async () => {
    m.getDefaultDocumentDesign.mockResolvedValue(DESIGN);
    const res = await generatePlanPdf(T, "plan-1", { useLegacy: true });
    expect(res).toMatchObject({ ok: true, designName: null });
    expect(m.getDefaultDocumentDesign).not.toHaveBeenCalled();
    expect(m.renderPlanPdf).toHaveBeenCalledTimes(1);
    expect(m.savePlanPdf.mock.calls[0]![2].design).toBeNull();
  });

  it("PdfRenderBusyError → busy; plan inexistente → error", async () => {
    m.getDefaultDocumentDesign.mockResolvedValue(null);
    m.renderPlanPdf.mockRejectedValue(new PdfRenderBusyError());
    expect(await generatePlanPdf(T, "plan-1")).toEqual({
      ok: false, code: "busy", error: "Hay otros PDF generándose. Probá de nuevo en unos segundos.",
    });
    expect(m.savePlanPdf).not.toHaveBeenCalled();
    m.getPlan.mockResolvedValue(null);
    expect(await generatePlanPdf(T, "plan-x")).toEqual({ ok: false, code: "error", error: "Plan no encontrado" });
  });
});
