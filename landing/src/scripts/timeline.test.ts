import { describe, expect, it } from "vitest";
import { ease, mix, progress } from "./math.ts";
import { approach, FILM_SCREENS, LAST_SCENE, locate, SCENE_START } from "./timeline.ts";

describe("interpolación", () => {
  it("progress recorta a 0..1 dentro de la ventana", () => {
    expect(progress(1, 2, 4)).toBe(0);
    expect(progress(3, 2, 4)).toBe(0.5);
    expect(progress(9, 2, 4)).toBe(1);
  });

  it("ease arranca y termina en los extremos y es simétrica", () => {
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    expect(ease(0.5)).toBeCloseTo(0.5);
    expect(ease(0.2) + ease(0.8)).toBeCloseTo(1);
  });

  it("mix recorre de un valor al otro", () => {
    expect(mix(10, 20, 0)).toBe(10);
    expect(mix(10, 20, 0.25)).toBe(12.5);
    expect(mix(10, 20, 1)).toBe(20);
  });
});

describe("posición de la película según el scroll", () => {
  it("arranca en la primera escena y termina en la última", () => {
    expect(locate(0)).toEqual({ scene: 0, hold: 0 });
    expect(locate(-1)).toEqual({ scene: 0, hold: 0 });
    expect(locate(FILM_SCREENS)).toEqual({ scene: LAST_SCENE, hold: 1 });
  });

  it("cada escena empieza quieta", () => {
    SCENE_START.slice(0, LAST_SCENE).forEach((start, scene) => {
      expect(locate(start).scene).toBe(scene);
      expect(locate(start).hold).toBeCloseTo(0);
    });
  });

  it("no retrocede nunca al bajar", () => {
    let previous = locate(0);
    for (let y = 0; y <= FILM_SCREENS; y += 0.05) {
      const now = locate(y);
      expect(now.scene).toBeGreaterThanOrEqual(previous.scene);
      if (now.scene === previous.scene) expect(now.hold).toBeGreaterThanOrEqual(previous.hold);
      previous = now;
    }
  });
});

describe("suavizado", () => {
  it("se acerca al destino y llega exacto", () => {
    let at = { scene: 0, hold: 0 };
    const to = { scene: 2, hold: 0.5 };
    const first = approach(at, to, 0.016);
    expect(first.settled).toBe(false);
    for (let i = 0; i < 200; i++) at = approach(at, to, 0.016).position;
    expect(at).toEqual(to);
    expect(approach(at, to, 0.016).settled).toBe(true);
  });

  it("es reversible: vuelve al punto de partida", () => {
    let at = { scene: 3, hold: 1 };
    for (let i = 0; i < 300; i++) at = approach(at, { scene: 0, hold: 0 }, 0.016).position;
    expect(at).toEqual({ scene: 0, hold: 0 });
  });
});

describe("pausas", () => {
  it("entre la primera y la última, cada escena se detiene al menos un tercio de pantalla", () => {
    for (let scene = 1; scene < LAST_SCENE; scene++) expect(locate(SCENE_START[scene]! + 0.34).scene).toBe(scene);
  });

  it("el precio queda quieto antes de levantarse", () => {
    expect(FILM_SCREENS - SCENE_START[LAST_SCENE]!).toBeGreaterThanOrEqual(0.34);
  });
});
