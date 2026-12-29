// HU-032a (SDD 13.4): generación del PDF del plan con el diseño predeterminado o el de Numa. Todo mockeado.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CLASSIC_PLAN_DESIGN, NUMA_PLAN_DESIGN } from "@nutri-bot/core/document-design";

vi.mock("server-only", () => ({}));

const m = vi.hoisted(() => ({
  getPlan: vi.fn(),
  savePlanPdf: vi.fn(),
  getDefaultDocumentDesign: vi.fn(),
  getDocumentAssetsForRender: vi.fn(),
  renderDesignedPlanPdf: vi.fn(),
  loadDesignBranding: vi.fn(),
  patientFind: vi.fn(),
  appointmentFind: vi.fn(),
  measurements: vi.fn(),
}));
vi.mock("@nutri-bot/db", () => ({
  prisma: { patient: { findUniqueOrThrow: m.patientFind }, appointment: { findFirst: m.appointmentFind } },
}));
vi.mock("@nutri-bot/db/domain", () => ({
  getPlan: m.getPlan,
  getLatestFormulaMeasurements: m.measurements,
  savePlanPdf: m.savePlanPdf,
}));
vi.mock("@nutri-bot/db/domain/documentDesigns", () => ({
  getDefaultDocumentDesign: m.getDefaultDocumentDesign,
  getDocumentAssetsForRender: m.getDocumentAssetsForRender,
}));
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
const DESIGN = { id: "design-1", name: "Plan verde", revision: 4, content: structuredClone(CLASSIC_PLAN_DESIGN) };

beforeEach(() => {
  vi.resetAllMocks();
  m.getPlan.mockResolvedValue(PLAN);
  m.patientFind.mockResolvedValue({ id: "pat-1", birthDate: null, name: "Paciente (TEST)", phone: "5490000000001", whatsappJid: "5490000000001@s.whatsapp.net" });
  m.measurements.mockResolvedValue({ weightKg: { value: 68.4 }, heightCm: null, bodyFatPercent: null });
  m.appointmentFind.mockResolvedValue(null);
  m.renderDesignedPlanPdf.mockResolvedValue(Buffer.from("%PDF-design"));
  m.loadDesignBranding.mockResolvedValue({ professional: { title: null, name: "Daiana", licenseNumber: null }, timeZone: "America/Argentina/Buenos_Aires" });
  m.getDocumentAssetsForRender.mockResolvedValue(new Map());
  m.savePlanPdf.mockResolvedValue({});
});

describe("generatePlanPdf", () => {
  it("sin predeterminado: el diseño de Numa y savePlanPdf con design: null", async () => {
    m.getDefaultDocumentDesign.mockResolvedValue(null);
    const res = await generatePlanPdf(T, "plan-1");
    expect(res).toEqual({ ok: true, designName: null, patient: { phone: "5490000000001", whatsappJid: "5490000000001@s.whatsapp.net" } });
    expect(m.getDefaultDocumentDesign).toHaveBeenCalledWith(T, "PLAN");
    const [content, input] = m.renderDesignedPlanPdf.mock.calls[0]!;
    expect(content).toBe(NUMA_PLAN_DESIGN);
    expect(input).toMatchObject({ planTitle: "Plan Verano", planNotes: "Notas", patientName: "Paciente (TEST)", sections: [{ title: "Recomendaciones", body: "Agua" }] });
    expect(m.savePlanPdf).toHaveBeenCalledWith(T, "plan-1", { data: Buffer.from("%PDF-design"), fileName: "plan-plan-verano.pdf", design: null });
  });

  it("lleva lo cargado en la ficha y el próximo turno, siempre del consultorio", async () => {
    m.getDefaultDocumentDesign.mockResolvedValue(null);
    const startsAt = new Date("2100-01-26T13:00:00Z");
    m.appointmentFind.mockResolvedValue({ startsAt });
    await generatePlanPdf(T, "plan-1");
    expect(m.renderDesignedPlanPdf.mock.calls[0]![1].patientData).toEqual({ ageYears: null, weightKg: 68.4, heightCm: null, nextAppointment: startsAt });
    expect(m.measurements).toHaveBeenCalledWith(T, "pat-1");
    expect(m.appointmentFind.mock.calls[0]![0].where).toMatchObject({ patientId: "pat-1", tenantId: "tenant-a", status: { in: ["CONFIRMED", "AWAITING_PAYMENT"] } });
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
      error: "No pudimos generar el PDF con el diseño Plan verde. Revisá el diseño o generalo con el diseño de Numa.",
    });
    expect(m.savePlanPdf).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith("[design] render_failed reason=asset_missing designId=design-1 planId=plan-1");
    log.mockRestore();
  });

  it("useSystem → el de Numa aunque haya predeterminado", async () => {
    m.getDefaultDocumentDesign.mockResolvedValue(DESIGN);
    const res = await generatePlanPdf(T, "plan-1", { useSystem: true });
    expect(res).toMatchObject({ ok: true, designName: null });
    expect(m.getDefaultDocumentDesign).not.toHaveBeenCalled();
    expect(m.renderDesignedPlanPdf.mock.calls[0]![0]).toBe(NUMA_PLAN_DESIGN);
    expect(m.savePlanPdf.mock.calls[0]![2].design).toBeNull();
  });

  it("si falla el de Numa, no ofrece volver a generarlo con el de Numa ni pisa el PDF anterior", async () => {
    m.getDefaultDocumentDesign.mockResolvedValue(null);
    m.renderDesignedPlanPdf.mockRejectedValue(new DesignRenderError("render_exception"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await generatePlanPdf(T, "plan-1")).toMatchObject({ ok: false, code: "error" });
    expect(m.savePlanPdf).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it("PdfRenderBusyError → busy; plan inexistente → error", async () => {
    m.getDefaultDocumentDesign.mockResolvedValue(null);
    m.renderDesignedPlanPdf.mockRejectedValue(new PdfRenderBusyError());
    expect(await generatePlanPdf(T, "plan-1")).toEqual({
      ok: false, code: "busy", error: "Hay otros PDF generándose. Probá de nuevo en unos segundos.",
    });
    expect(m.savePlanPdf).not.toHaveBeenCalled();
    m.getPlan.mockResolvedValue(null);
    expect(await generatePlanPdf(T, "plan-x")).toEqual({ ok: false, code: "error", error: "Plan no encontrado" });
  });
});
