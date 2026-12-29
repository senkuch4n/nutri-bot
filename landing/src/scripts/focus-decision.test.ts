import { describe, expect, it } from "vitest";
import { isScrollKey, needsTrip, nextCheck } from "./focus-decision.ts";

const never = -Infinity;
const calm = { now: 10_000, pointerAt: never, intentAt: never, scrollAt: never, hidden: false };

describe("cuándo la página va hasta lo enfocado", () => {
  it("si se lee y nada se mueve, se queda", () => {
    expect(needsTrip(calm)).toBe(false);
  });

  it("si no se lee, va", () => {
    expect(needsTrip({ ...calm, hidden: true })).toBe(true);
  });

  it("con el scroll en marcha va, aunque todavía se lea", () => {
    expect(needsTrip({ ...calm, scrollAt: 9_950 })).toBe(true);
    expect(needsTrip({ ...calm, scrollAt: 9_000 })).toBe(false);
  });

  it("una flecha recién apretada ya cuenta: el scroll arranca después que el foco", () => {
    expect(needsTrip({ ...calm, intentAt: 9_965 })).toBe(true);
    expect(needsTrip({ ...calm, intentAt: 9_000 })).toBe(false);
  });

  it("con mouse o dedo no se mueve nunca", () => {
    expect(needsTrip({ ...calm, hidden: true, scrollAt: 9_990, intentAt: 9_990, pointerAt: 9_800 })).toBe(false);
    expect(needsTrip({ ...calm, hidden: true, pointerAt: 9_000 })).toBe(true);
  });

  it("reconoce las teclas que mueven la página", () => {
    for (const key of ["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "]) expect(isScrollKey(key)).toBe(true);
    for (const key of ["Tab", "Enter", "a", "Shift"]) expect(isScrollKey(key)).toBe(false);
  });
});

describe("después de ir, se asegura de haber llegado", () => {
  const after = { now: 11_000, focusedAt: 10_000, intentAt: 9_990, scrollAt: 10_500, hidden: false, focused: true };

  it("mientras algo se mueve, espera", () => {
    expect(nextCheck({ ...after, scrollAt: 10_950 })).toBe("wait");
    expect(nextCheck({ ...after, now: 10_100, scrollAt: never })).toBe("wait");
  });

  it("quieta y a la vista, termina; quieta y sin leerse, va de nuevo", () => {
    expect(nextCheck(after)).toBe("stop");
    expect(nextCheck({ ...after, hidden: true })).toBe("show");
  });

  it("si la persona siguió moviéndose o cambió el foco, no insiste", () => {
    expect(nextCheck({ ...after, hidden: true, intentAt: 10_300 })).toBe("stop");
    expect(nextCheck({ ...after, hidden: true, focused: false })).toBe("stop");
  });
});
