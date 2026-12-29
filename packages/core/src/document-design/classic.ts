// HU-032a (D5, SDD 5.4): "Clásico", el diseño del sistema hasta que lo reemplazó el de Numa (numa.ts). Queda como diseño
// de referencia de los tests: usa los bloques sueltos (título, paciente, fecha) que tienen los diseños ya guardados. Aproxima la página 1 del PDF legacy (plan-pdf.tsx): márgenes 44 pt,
// Inter 10 pt, título 18 pt, regla de acento de 2 pt, barra de 3 × 12 pt en las comidas y pie con
// "n / total". Diferencia aceptada (Q1): título y paciente van debajo de la cabecera. Sin "NutriBot" (N2).
import type { DocumentDesignV1 } from "./contract";

export function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const v of Object.values(value)) deepFreeze(v);
    Object.freeze(value);
  }
  return value;
}

export const CLASSIC_PLAN_DESIGN: DocumentDesignV1 = deepFreeze<DocumentDesignV1>({
  schemaVersion: 1,
  kind: "PLAN",
  page: { size: "A4", orientation: "portrait", marginsPt: { top: 44, right: 44, bottom: 28, left: 44 } },
  theme: { accent: "settings", fonts: { body: "inter", heading: "inter" }, baseSizePt: 10 },
  header: {
    repeat: "firstPage",
    background: "none",
    accentRule: true,
    blocks: [
      { id: "classic-logo0001", type: "logo", heightPt: 40, align: "left" },
      {
        id: "classic-prof0001",
        type: "professional",
        showTitle: true,
        showLicense: false,
        layout: "inline",
        sizePt: 10,
        weight: "medium",
        color: "text",
        align: "right",
        ifMissing: "hide",
      },
    ],
  },
  body: {
    blocks: [
      { id: "classic-title001", type: "planTitle", sizePt: 18, weight: "bold", color: "text", align: "left", marginTopPt: 16 },
      { id: "classic-patient1", type: "patientName", label: "Paciente:", sizePt: 10, color: "muted", align: "left", marginTopPt: 2 },
      {
        id: "classic-issued01",
        type: "issueDate",
        label: "Generado el",
        format: "short",
        sizePt: 8.5,
        color: "muted",
        align: "left",
        marginTopPt: 6,
      },
      {
        id: "classic-meals001",
        type: "meals",
        showNotes: true,
        showQuantities: true,
        showTotals: true,
        mealTitleStyle: "bar",
        dayTitleStyle: "plain",
        marginTopPt: 0,
      },
      {
        id: "classic-texts001",
        type: "planSections",
        mode: "all",
        titles: [],
        titleStyle: "plain",
        ifMissing: "hide",
        marginTopPt: 0,
      },
      { id: "classic-notes001", type: "planNotes", title: "Notas", ifMissing: "hide", marginTopPt: 0 },
    ],
  },
  footer: {
    topRule: true,
    blocks: [
      { id: "classic-foot0001", type: "footerText", sizePt: 8, color: "muted", align: "left" },
      { id: "classic-page0001", type: "pageNumber", format: "short", sizePt: 8, color: "muted", align: "right" },
    ],
  },
});
