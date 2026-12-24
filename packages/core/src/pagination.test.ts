import { describe, expect, it } from "vitest";
import { pageCount, pageSlots } from "./pagination";

describe("pageCount", () => {
  it("siempre hay al menos una página y la última puede quedar incompleta", () => {
    expect([0, 1, 15, 16, 45, 46].map((n) => pageCount(n, 15))).toEqual([1, 1, 1, 2, 3, 4]);
  });
});

describe("pageSlots", () => {
  it("hasta 7 páginas van todas", () => {
    expect(pageSlots(1, 1)).toEqual([1]);
    expect(pageSlots(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("con más, la primera, la última y las vecinas de la actual", () => {
    expect(pageSlots(1, 12)).toEqual([1, 2, 3, 4, 5, "gap", 12]);
    expect(pageSlots(4, 12)).toEqual([1, 2, 3, 4, 5, "gap", 12]);
    expect(pageSlots(5, 12)).toEqual([1, "gap", 4, 5, 6, "gap", 12]);
    expect(pageSlots(9, 12)).toEqual([1, "gap", 8, 9, 10, 11, 12]);
    expect(pageSlots(12, 12)).toEqual([1, "gap", 8, 9, 10, 11, 12]);
  });

  it("siempre ocupa 7 lugares e incluye la actual: los botones no se corren al avanzar", () => {
    for (let page = 1; page <= 20; page++) {
      const slots = pageSlots(page, 20);
      expect(slots).toHaveLength(7);
      expect(slots).toContain(page);
    }
  });
});
