import { describe, expect, it } from "vitest";
import { settle, type Settled } from "./settle";

/** Lo que se ve después de cada cambio del buscador, sin ninguna pausa en el medio. */
function show(from: string, typed: string[]) {
  let now: Settled<string> = { value: `de «${from}»`, typed: from };
  return typed.map((t) => (now = settle(now, `de «${t}»`, t)).value);
}

describe("settle", () => {
  it("mientras se escribe queda lo anterior", () => {
    expect(show("po", ["pol", "poll"])).toEqual(["de «po»", "de «po»"]);
  });
  it("borrar todo se ve en el acto, y lo que se escriba después no trae de vuelta la búsqueda vieja", () => {
    expect(show("pollo", ["", "a", "av"])).toEqual(["de «»", "de «»", "de «»"]);
    expect(show("pollo", ["poll", "po", "", "a"])).toEqual(["de «pollo»", "de «pollo»", "de «»", "de «»"]);
  });
  it("con la misma búsqueda, un filtro se ve en el acto; Limpiar filtros también", () => {
    const now = settle({ value: "todas", typed: "pollo" }, "sin TACC", "pollo");
    expect(now.value).toBe("sin TACC");
    const clean = settle(now, "biblioteca", "");
    expect(clean).toEqual({ value: "biblioteca", typed: "" });
    expect(settle(clean, "de «a»", "a").value).toBe("biblioteca");
  });
  it("sin cambios devuelve lo mismo", () => {
    const now = { value: "x", typed: "" };
    expect(settle(now, "x", "")).toBe(now);
  });
});
