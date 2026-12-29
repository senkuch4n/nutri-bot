import { describe, expect, it } from "vitest";
import { nextPageHeight, nextPageView, type PageView } from "./page-slide";

const december: PageView = { group: "2026-12", page: 2, scope: "", key: "|2026-12|2", side: 1, turned: false };

describe("nextPageView", () => {
  it("la página siguiente entra por la derecha y la anterior por la izquierda", () => {
    expect(nextPageView(december, { group: "2026-12", page: 3, scope: "" })).toMatchObject({ side: 1, turned: true });
    expect(nextPageView(december, { group: "2026-12", page: 1, scope: "" })).toMatchObject({ side: -1, turned: true });
  });

  it("al cambiar de mes manda el mes, no la página", () => {
    expect(nextPageView(december, { group: "2026-11", page: 3, scope: "" })).toMatchObject({ side: -1, turned: false });
    expect(nextPageView(december, { group: "2027-01", page: 1, scope: "" })).toMatchObject({ side: 1, turned: false });
  });

  it("volver a una página retoma la misma", () => {
    const there = nextPageView(december, { group: "2026-12", page: 3, scope: "" });
    expect(there.key).not.toBe(december.key);
    expect(nextPageView(there, { group: "2026-12", page: 2, scope: "" }).key).toBe(december.key);
  });

  it("buscar no desliza, y paginar los resultados sí", () => {
    const found = nextPageView(december, { group: "2026-12", page: 1, scope: "lola" });
    expect(found.key).toBe(december.key);
    expect(nextPageView(found, { group: "2026-12", page: 2, scope: "lola" }).key).not.toBe(found.key);
  });
});

describe("nextPageHeight", () => {
  it("una página apenas más corta conserva el alto; una mucho más corta o más larga, no", () => {
    expect(nextPageHeight(548, 454, true)).toBe(548);
    expect(nextPageHeight(548, 100, true)).toBe(100);
    expect(nextPageHeight(454, 548, true)).toBe(548);
  });

  it("si la lista se achica sin cambiar de página, el alto la sigue", () => {
    expect(nextPageHeight(548, 484, false)).toBe(484);
    expect(nextPageHeight("auto", 484, true)).toBe(484);
  });
});
