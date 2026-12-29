// HU-032a (SDD 13.4): "Enviar por WhatsApp" solo encola si el PDF se generó; "Generar con el de Numa"
// repite la acción con el legacy. Todo mockeado: sin base y sin WhatsApp.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ generatePlanPdf: vi.fn(), enqueuePlanPdfMessage: vi.fn(), findUnique: vi.fn() }));
const TENANT_CTX = vi.hoisted(() => ({
  userId: "u", tenantId: "tenant-a", agendaId: "agenda-a", professionalId: 1,
  access: { kind: "member" as const, tenantId: "tenant-a", role: "STAFF" as const },
}));
const requireTenantContext = vi.hoisted(() => vi.fn(async () => TENANT_CTX));
vi.mock("@/lib/tenant-context", () => ({ requireTenantContext }));
vi.mock("@/lib/plan-pdf-generation", () => ({ generatePlanPdf: m.generatePlanPdf }));
vi.mock("@nutri-bot/db/domain", () => ({ enqueuePlanPdfMessage: m.enqueuePlanPdfMessage }));
vi.mock("@nutri-bot/db", () => ({ prisma: { nutritionPlan: { findUnique: m.findUnique } } }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

import { generatePlanPdfAction, sendPlanWhatsAppAction } from "./actions";

const PATIENT = { phone: "5490000000001", whatsappJid: "5490000000001@s.whatsapp.net" };
const FAILED = { ok: false, code: "design_render_failed", designName: "Plan verde", error: "No pudimos…" } as const;

beforeEach(() => {
  vi.clearAllMocks();
  m.findUnique.mockResolvedValue({ patientId: "pat-1" });
});

describe("acciones del PDF del plan", () => {
  it("sendPlanWhatsAppAction no encola si falla el diseño", async () => {
    m.generatePlanPdf.mockResolvedValue(FAILED);
    await expect(sendPlanWhatsAppAction("plan-1")).resolves.toEqual(FAILED);
    expect(m.generatePlanPdf).toHaveBeenCalledWith(TENANT_CTX, "plan-1", { useSystem: false });
    expect(m.enqueuePlanPdfMessage).not.toHaveBeenCalled();
  });

  it("con { useSystem: true } genera con el de Numa y encola", async () => {
    m.generatePlanPdf.mockResolvedValue({ ok: true, designName: null, patient: PATIENT });
    await expect(sendPlanWhatsAppAction("plan-1", { useSystem: true })).resolves.toEqual({ ok: true, designName: null });
    expect(requireTenantContext).toHaveBeenCalledWith("write");
    expect(m.generatePlanPdf).toHaveBeenCalledWith(TENANT_CTX, "plan-1", { useSystem: true });
    expect(m.enqueuePlanPdfMessage).toHaveBeenCalledWith(TENANT_CTX, {
      planId: "plan-1",
      toJid: PATIENT.whatsappJid,
      caption: "📄 Te comparto tu plan alimentario actualizado.",
    });
  });

  it("generatePlanPdfAction devuelve el resultado sin datos de la paciente; useSystem solo si es true", async () => {
    m.generatePlanPdf.mockResolvedValue({ ok: true, designName: "Plan verde", patient: PATIENT });
    await expect(generatePlanPdfAction("plan-1", { useSystem: "si" as never })).resolves.toEqual({ ok: true, designName: "Plan verde" });
    expect(m.generatePlanPdf).toHaveBeenCalledWith(TENANT_CTX, "plan-1", { useSystem: false });
    m.generatePlanPdf.mockResolvedValue(FAILED);
    await expect(generatePlanPdfAction("plan-1")).resolves.toEqual(FAILED);
  });
});
