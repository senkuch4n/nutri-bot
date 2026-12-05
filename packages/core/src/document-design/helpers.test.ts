import { describe, expect, it } from "vitest";
import { CLASSIC_PLAN_DESIGN } from "./classic";
import {
  collectDesignAssetIds,
  copyDesignName,
  formatIssueDate,
  pageNumberText,
  planPdfDesignStatus,
  professionalBlockLines,
  resolveDesignColor,
  resolveMissingText,
  selectPlanSections,
} from "./helpers";
import { designWithEveryBlock } from "./test-fixtures.test-data";

describe("resolveMissingText", () => {
  it.each([null, undefined, "", "   "])("%j → null (hide) o 'No disponible'", (v) => {
    expect(resolveMissingText(v, "hide")).toBeNull();
    expect(resolveMissingText(v, "showUnavailable")).toBe("No disponible");
  });
  it("con dato devuelve el dato recortado, nunca '0'", () => {
    expect(resolveMissingText(" M.P. 12 ", "hide")).toBe("M.P. 12");
    expect(resolveMissingText("", "showUnavailable")).not.toBe("0");
  });
});

describe("professionalBlockLines", () => {
  const p = { title: "Lic.", name: "Laura Gómez", licenseNumber: "M.N. 00000" };
  const b = { showTitle: true, showLicense: true, layout: "stacked" as const, ifMissing: "hide" as const };
  it("stacked con título y matrícula", () => {
    expect(professionalBlockLines(p, b)).toEqual(["Lic. Laura Gómez", "M.N. 00000"]);
  });
  it("inline en una sola línea", () => {
    expect(professionalBlockLines(p, { ...b, layout: "inline" })).toEqual(["Lic. Laura Gómez · M.N. 00000"]);
  });
  it("sin título y sin mostrar matrícula", () => {
    expect(professionalBlockLines(p, { ...b, showTitle: false, showLicense: false })).toEqual(["Laura Gómez"]);
  });
  it("matrícula faltante: hide la omite; showUnavailable dice 'No disponible'", () => {
    const sin = { ...p, licenseNumber: null };
    expect(professionalBlockLines(sin, b)).toEqual(["Lic. Laura Gómez"]);
    expect(professionalBlockLines(sin, { ...b, ifMissing: "showUnavailable" })).toEqual(["Lic. Laura Gómez", "No disponible"]);
    expect(professionalBlockLines({ ...sin, title: null }, b)).toEqual(["Laura Gómez"]);
  });
});

describe("pageNumberText y formatIssueDate", () => {
  it("formatos de página", () => {
    expect(pageNumberText(1, 3, "short")).toBe("1 / 3");
    expect(pageNumberText(2, 3, "long")).toBe("Página 2 de 3");
  });
  it("usa la zona de la profesional cerca de medianoche UTC", () => {
    const d = new Date("2026-11-28T02:30:00Z"); // 27/11 23:30 en Buenos Aires
    const tz = "America/Argentina/Buenos_Aires";
    expect(formatIssueDate(d, "short", tz)).toBe("27/11/2026");
    expect(formatIssueDate(d, "long", tz)).toBe("27 de noviembre de 2026");
    expect(formatIssueDate(d, "short", "UTC")).toBe("28/11/2026");
  });
});

describe("selectPlanSections", () => {
  const sections = [{ title: "Recomendaciones" }, { title: "Reemplazos" }, { title: "Hidratación" }];
  it("all devuelve todas", () => {
    expect(selectPlanSections(sections, { mode: "all", titles: [] })).toEqual(sections);
  });
  it("selected: trim, sin mayúsculas, en el orden del plan", () => {
    expect(selectPlanSections(sections, { mode: "selected", titles: [" hidratación ", "RECOMENDACIONES", "Otro"] })).toEqual([
      { title: "Recomendaciones" },
      { title: "Hidratación" },
    ]);
  });
});

describe("collectDesignAssetIds", () => {
  it("únicos y en orden de aparición", () => {
    const d = designWithEveryBlock();
    d.body.blocks.unshift({ id: "img-first-1", type: "image", assetId: "ckasset0000000000000000b", widthPct: 20, align: "left", marginTopPt: 0 });
    d.body.blocks.push({ id: "img-repeat1", type: "image", assetId: "ckasset0000000000000000b", widthPct: 20, align: "left", marginTopPt: 0 });
    expect(collectDesignAssetIds(d)).toEqual(["ckasset0000000000000000b", "ckasset0000000000000000a"]);
    expect(collectDesignAssetIds(CLASSIC_PLAN_DESIGN)).toEqual([]);
  });
});

describe("copyDesignName", () => {
  it("'X (copia)', después '(copia 2)'", () => {
    expect(copyDesignName("Plan verde", [])).toBe("Plan verde (copia)");
    expect(copyDesignName("Plan verde", ["Plan verde", "Plan verde (copia)"])).toBe("Plan verde (copia 2)");
    expect(copyDesignName("Plan verde", ["Plan verde (copia)", "Plan verde (copia 2)"])).toBe("Plan verde (copia 3)");
    expect(copyDesignName("Clásico", [])).toBe("Clásico (copia)");
  });
  it("un nombre de 80 se recorta para no pasar de 80", () => {
    const out = copyDesignName("x".repeat(80), []);
    expect(out).toHaveLength(80);
    expect(out.endsWith(" (copia)")).toBe(true);
  });
});

describe("planPdfDesignStatus", () => {
  const cur = { id: "d1", revision: 3 };
  it("todas las ramas", () => {
    expect(planPdfDesignStatus({ hasPdf: false, designId: "d1", revision: 3 }, cur)).toBe("none");
    expect(planPdfDesignStatus({ hasPdf: true, designId: null, revision: null }, null)).toBe("upToDate");
    expect(planPdfDesignStatus({ hasPdf: true, designId: "d1", revision: 3 }, cur)).toBe("upToDate");
    // Se editó o renombró.
    expect(planPdfDesignStatus({ hasPdf: true, designId: "d1", revision: 2 }, cur)).toBe("designChanged");
    // Se marcó un predeterminado después de un PDF legacy.
    expect(planPdfDesignStatus({ hasPdf: true, designId: null, revision: null }, cur)).toBe("designChanged");
    // Se archivó el predeterminado.
    expect(planPdfDesignStatus({ hasPdf: true, designId: "d1", revision: 3 }, null)).toBe("designChanged");
    // Otro predeterminado.
    expect(planPdfDesignStatus({ hasPdf: true, designId: "d0", revision: 3 }, cur)).toBe("designChanged");
  });
});

describe("resolveDesignColor", () => {
  const pal = { text: "#111111", muted: "#222222", subtle: "#333333" };
  it("tokens, acento y hex", () => {
    expect(resolveDesignColor("text", "#AA0000", pal)).toBe("#111111");
    expect(resolveDesignColor("muted", "#AA0000", pal)).toBe("#222222");
    expect(resolveDesignColor("subtle", "#AA0000", pal)).toBe("#333333");
    expect(resolveDesignColor("accent", "#AA0000", pal)).toBe("#AA0000");
    expect(resolveDesignColor("white", "#AA0000", pal)).toBe("#FFFFFF");
    expect(resolveDesignColor("#123ABC", "#AA0000", pal)).toBe("#123ABC");
  });
});
