// HU-032a (SDD 7.8): estado de la tarjeta "Enviar al paciente" según el diseño del último PDF.
import { describe, expect, it } from "vitest";
import { DESIGN_TEXT } from "@nutri-bot/core/document-design/text";
import { planPdfLastLine } from "./plan-pdf-design";
import { planPdfDesignView } from "./plan-pdf-design-view";

const D = { id: "d1", name: "Plan verde", revision: 3 };

describe("planPdfDesignView", () => {
  it("sin predeterminado y PDF legacy: igual que hoy", () => {
    const v = planPdfDesignView(true, { last: null, lastRevision: null, current: null });
    expect(v).toEqual({ current: null, lastName: null, status: "upToDate" });
    expect(planPdfLastLine(true, "27/11/2026 10:00", v)).toBe("Último PDF: 27/11/2026 10:00");
    expect(planPdfLastLine(false, null, v)).toBe("Todavía no generaste el PDF.");
  });

  it("con predeterminado y PDF con ese diseño y revisión: al día, con el nombre", () => {
    const v = planPdfDesignView(true, { last: D, lastRevision: 3, current: D });
    expect(v).toEqual({ current: { name: "Plan verde" }, lastName: "Plan verde", status: "upToDate" });
    expect(planPdfLastLine(true, "27/11/2026 10:00", v)).toBe("Último PDF: 27/11/2026 10:00 · Diseño: Plan verde");
  });

  it("editado después del PDF, o predeterminado marcado después de un PDF legacy → designChanged", () => {
    expect(planPdfDesignView(true, { last: D, lastRevision: 2, current: D }).status).toBe("designChanged");
    expect(planPdfDesignView(true, { last: null, lastRevision: null, current: D }).status).toBe("designChanged");
    expect(planPdfDesignView(false, { last: null, lastRevision: null, current: D }).status).toBe("none");
    expect(planPdfDesignView(true, null)).toEqual({ current: null, lastName: null, status: "none" });
    expect(DESIGN_TEXT.designChanged).toBe("El diseño cambió desde el último PDF");
  });
});
