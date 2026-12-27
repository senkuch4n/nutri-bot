import { describe, expect, it } from "vitest";
import { HURRY_MS, Pace, arriveFrames, leaveFrames, springEasing } from "./soft-focus";

describe("Pace", () => {
  it("un cambio pegado al anterior no se anima; uno tranquilo sí", () => {
    const pace = new Pace();
    expect(pace.hurried(1000)).toBe(false);
    expect(pace.hurried(1000 + HURRY_MS - 1)).toBe(true);
    // Con la flecha apretada cada paso se mide contra el anterior.
    expect(pace.hurried(1000 + 2 * HURRY_MS - 3)).toBe(true);
    expect(pace.hurried(1000 + 4 * HURRY_MS)).toBe(false);
  });
});

describe("los cuadros", () => {
  it("llega de borroso a nítido desde su lado, y en reposo no queda ningún filtro", () => {
    expect(arriveFrames({ x: 0, y: 14, blur: 8 }, false)).toEqual({
      opacity: [0, 1], filter: ["blur(8px)", "blur(0px)"], transform: ["translate(0px, 14px)", "translate(0px, 0px)"],
    });
  });
  it("se va desde lo que se ve, aunque estuviera a mitad de camino", () => {
    expect(leaveFrames({ x: 0, y: -10, blur: 8 }, { opacity: "0.6", filter: "blur(3px)", transform: "matrix(1, 0, 0, 1, 0, 4)" })).toEqual({
      opacity: [0.6, 0], filter: ["blur(3px)", "blur(8px)"], transform: ["matrix(1, 0, 0, 1, 0, 4)", "translate(0px, -10px)"],
    });
    expect(leaveFrames({ x: 1, y: 0, blur: 8 }, { opacity: "1", filter: "none", transform: "none" })).toMatchObject({ filter: ["blur(0px)", "blur(8px)"], transform: ["translate(0px, 0px)", "translate(1px, 0px)"] });
  });
  it("con movimiento reducido es solo un fundido", () => {
    expect(arriveFrames({ x: 12, y: 14, blur: 8 }, true)).toEqual({ opacity: [0, 1] });
  });
});

describe("springEasing", () => {
  it("es un resorte sin rebote: siempre avanza, no se pasa y termina en 1", () => {
    const { easing, duration } = springEasing(0.3);
    const values = easing.slice("linear(".length, -1).split(", ").map(Number);
    expect(values[0]).toBe(0);
    expect(values.at(-1)).toBe(1);
    expect(values.every((v, i) => i === 0 || v >= values[i - 1]!)).toBe(true);
    expect(Math.max(...values)).toBe(1);
    expect(duration).toBeGreaterThan(300);
    expect(duration).toBeLessThan(600);
  });
});
