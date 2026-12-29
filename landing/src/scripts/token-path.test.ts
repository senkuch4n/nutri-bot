import { describe, expect, it } from "vitest";
import { LAST_SCENE } from "./timeline.ts";
import { compactLabel, compactName, LABELS, tokenLabels } from "./token-path.ts";

const at = (scene: number, travel: number, extra = {}) =>
  tokenLabels({ scene, travel, money: 0, flight: 1, ...extra });

describe("qué dice la píldora", () => {
  it("en la agenda dice el horario", () => {
    expect(at(0, 0)[LABELS.time]).toBe(1);
  });

  it("mientras se paga la seña espera, y después la da por cobrada", () => {
    expect(at(1, 0)[LABELS.waiting]).toBe(1);
    const paid = at(1, 0, { money: 1 });
    expect([paid[LABELS.waiting], paid[LABELS.paid]]).toEqual([0, 1]);
  });

  it("llega a Pagos con el importe y a Plantillas con el plan", () => {
    expect(at(2, 0)[LABELS.amount]).toBe(1);
    expect(at(6, 0)[LABELS.plan]).toBe(1);
  });

  it("nunca muestra dos textos enteros a la vez", () => {
    for (let scene = 0; scene < LAST_SCENE; scene++)
      for (let travel = 0; travel < 1; travel += 0.05)
        expect(at(scene, travel).filter((o) => o > 0.5).length).toBeLessThanOrEqual(1);
  });
});

it("al achicarse a un avatar se queda sin texto, así no tapa el aviso", () => {
  expect(compactLabel(100)).toBe(0);
  expect(compactLabel(540)).toBe(1);
  expect(compactName(100)).toBe(0);
  expect(compactName(540)).toBe(1);
  // El nombre aguanta más: se va cuando el texto de la derecha ya no está.
  expect([compactLabel(430), compactName(430)]).toEqual([0, 1]);
});
