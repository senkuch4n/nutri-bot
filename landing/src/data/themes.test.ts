import { describe, expect, it } from "vitest";
import { DEFAULT_THEME, themeById, themeOnTour, themes, themeVars } from "./themes.ts";

describe("temas de color", () => {
  it("el recorrido del scroll empieza y termina en el verde de Numa, y en el medio cambia", () => {
    expect(themeOnTour(0)).toBe(DEFAULT_THEME);
    expect(themeOnTour(1)).toBe(DEFAULT_THEME);
    const seen = new Set(Array.from({ length: 101 }, (_, i) => themeOnTour(i / 100)));
    expect(seen.size).toBeGreaterThanOrEqual(5);
  });

  it("solo el verde de Numa deja el logo como es", () => {
    for (const theme of themes) expect(themeVars(theme)["--mark-tint"]).toBe(theme.id === DEFAULT_THEME ? "0" : "1");
  });

  it("las variables llevan los números del tema", () => {
    expect(themeVars(themeById("violeta"))).toMatchObject({ "--hue": "295", "--chroma": "1.75", "--glow": "1.2" });
  });
});
