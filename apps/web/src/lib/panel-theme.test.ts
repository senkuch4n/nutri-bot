import { describe, expect, it } from "vitest";
import { contrastRatio } from "./contrast";
import { DEFAULT_PANEL_THEME, PANEL_THEMES, panelThemeCss, panelThemeFromCookies, parsePanelTheme } from "./panel-theme";

/** oklch → rgb lineal (matrices de CSS Color 4). */
function linear(l: number, c: number, hue: number): number[] {
  const a = c * Math.cos((hue * Math.PI) / 180);
  const b = c * Math.sin((hue * Math.PI) / 180);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.7076147010 * S,
  ];
}

const srgb = (v: number) => {
  const x = Math.min(1, Math.max(0, v));
  return x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055;
};
const hex = (rgb: number[]) => `#${rgb.map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("")}`;

describe("temas del panel", () => {
  it.each(PANEL_THEMES)("$label: el acento se lee sobre blanco, sobre su fondo suave y con texto blanco", (t) => {
    const rgb = linear(t.lightness, 0.11 * t.chroma, t.hue).map(srgb);
    // --brand-soft: el acento al 12 % sobre blanco.
    const soft = rgb.map((v) => v * 0.12 + 0.88);
    expect(contrastRatio(hex(rgb), "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(hex(rgb), hex(soft))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(PANEL_THEMES)("$label: el acento entra en sRGB (si no, cada navegador lo recorta a su manera)", (t) => {
    for (const v of linear(t.lightness, 0.11 * t.chroma, t.hue)) {
      expect(v).toBeGreaterThanOrEqual(-0.002);
      expect(v).toBeLessThanOrEqual(1.002);
    }
  });

  it("una cookie vacía, vieja o manipulada da el tema por defecto", () => {
    for (const value of [undefined, null, "", "fucsia", "azul;}body{display:none"]) {
      expect(parsePanelTheme(value)).toBe(DEFAULT_PANEL_THEME);
    }
    expect(parsePanelTheme("azul")).toBe("azul");
  });

  it("lee el tema entre las demás cookies", () => {
    expect(panelThemeFromCookies("nb-sidebar=collapsed; nb-tema=rosa; x=1")).toBe("rosa");
    expect(panelThemeFromCookies("otra-nb-tema=rosa")).toBe(DEFAULT_PANEL_THEME);
  });

  it("el verde Numa no agrega reglas; los demás pisan las variables de la marca", () => {
    expect(panelThemeCss("numa")).toBe("");
    expect(panelThemeCss("azul")).toContain("--brand-hue:262");
  });
});
