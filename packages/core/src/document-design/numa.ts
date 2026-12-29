// Diseño del sistema: el que usan los planes de un consultorio sin diseño predeterminado. Formal, como un CV: texto negro
// sobre blanco, sin el color de Ajustes. Vive en código (no en la base), es de solo lectura y se puede duplicar.
import { deepFreeze } from "./classic";
import type { DocumentDesignV1 } from "./contract";

/** Nunca es un id de la base (no es cuid). El texto viene de cuando el diseño era «Clásico»: está en enlaces guardados. */
export const SYSTEM_DESIGN_ID = "system-classic-plan";

export const NUMA_PLAN_DESIGN: DocumentDesignV1 = deepFreeze<DocumentDesignV1>({
  schemaVersion: 1,
  kind: "PLAN",
  page: { size: "A4", orientation: "portrait", marginsPt: { top: 48, right: 56, bottom: 28, left: 56 } },
  theme: { accent: "#111111", fonts: { body: "inter", heading: "inter" }, baseSizePt: 10.5 },
  header: { repeat: "firstPage", background: "none", accentRule: false, blocks: [] },
  body: {
    blocks: [
      { id: "numa-heading01", type: "planHeading", showLogo: true, showDate: true, marginTopPt: 0 },
      { id: "numa-patdata01", type: "patientData", title: "Datos", showPatient: true, showMacros: true, marginTopPt: 20 },
      {
        id: "numa-meals0001",
        type: "meals",
        showNotes: true,
        showQuantities: true,
        // Los macros ya están en «Datos».
        showTotals: false,
        mealTitleStyle: "plain",
        dayTitleStyle: "plain",
        layout: "formal",
        marginTopPt: 17,
      },
      {
        id: "numa-texts0001",
        type: "planSections",
        mode: "all",
        titles: [],
        titleStyle: "rule",
        ifMissing: "hide",
        marginTopPt: 0,
      },
      { id: "numa-notes0001", type: "planNotes", title: "Notas", titleStyle: "rule", ifMissing: "hide", marginTopPt: 0 },
      { id: "numa-sign00001", type: "signature", align: "right", showLicense: true, ifMissing: "showUnavailable" },
    ],
  },
  footer: {
    topRule: false,
    blocks: [
      { id: "numa-foot00001", type: "footerText", sizePt: 8.5, color: "#444444", align: "left", whenEmpty: "professional" },
      { id: "numa-page00001", type: "pageNumber", format: "of", sizePt: 8.5, color: "#444444", align: "right" },
    ],
  },
});
