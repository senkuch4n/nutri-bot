import { describe, expect, it } from "vitest";
import { dock, onScreen, poseBetween, transformOf } from "./geometry.ts";
import type { Pose, Track } from "./poses/types.ts";

const flat: Pose = [100, 50, 0, 0, 0, 0, 2];
const track: Track = { at: { 1: [0, 0, 0, 0, 0, 0, 1], 2: [100, 0, 0, 0, 0, 0, 1] }, from: [0, 500, 0, 0, 0, 0, 1], to: [0, -500, 0, 0, 0, 0, 1] };

describe("pose entre escenas", () => {
  it("no existe lejos de sus escenas", () => {
    expect(poseBetween(track, 4, 0.5)).toBeNull();
    expect(poseBetween(track, 0, 0)).toBeNull();
  });

  it("entra desde from, viaja entre escenas y sale hacia to", () => {
    expect(poseBetween(track, 0, 0.0001)?.[1]).toBeCloseTo(500, 0);
    expect(poseBetween(track, 1, 0.5)?.[0]).toBeCloseTo(50);
    expect(poseBetween(track, 2, 0.9999)?.[1]).toBeCloseTo(-500, 0);
  });

  it("respeta la entrada propia de una escena y la ventana de la transición", () => {
    const own: Track = { ...track, enter: { 1: [-900, 0, 0, 0, 0, 0, 1] }, windows: { 0: [0.5, 1] } };
    expect(poseBetween(own, 0, 0.4)?.[0]).toBe(-900);
    expect(poseBetween(own, 0, 0.9999)?.[0]).toBeCloseTo(0, 0);
  });
});

describe("punto apoyado sobre un plano", () => {
  it("sin giro, escala y traslada", () => {
    const p = dock(flat, { x: 10, y: -5, width: 0, height: 0 }, { scale: 1, width: 300, lift: 7, unit: 0.5 });
    expect(p).toMatchObject({ x: 60, y: 20, z: 7, scale: 1, width: 300, opacity: 1 });
  });

  it("con giro en Z de 90°, el eje x del plano pasa a ser y", () => {
    const p = dock([0, 0, 0, 0, 0, 90, 1], { x: 10, y: 0, width: 0, height: 0 }, { scale: 1, width: 1, lift: 0, unit: 1 });
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(10);
  });

  it("con giro en X e Y, sale del plano en el sentido de CSS", () => {
    const x = dock([0, 0, 0, 90, 0, 0, 1], { x: 0, y: 10, width: 0, height: 0 }, { scale: 1, width: 1, lift: 0, unit: 1 });
    expect(x.z).toBeCloseTo(10);
    const y = dock([0, 0, 0, 0, 90, 0, 1], { x: 10, y: 0, width: 0, height: 0 }, { scale: 1, width: 1, lift: 0, unit: 1 });
    expect(y.z).toBeCloseTo(-10);
  });
});

it("la transformación CSS escala las distancias con la pantalla", () => {
  expect(transformOf([10, 20, 30, 1, 2, 3, 0.5], 2)).toBe(
    "translate3d(20px,40px,60px) rotateX(1deg) rotateY(2deg) rotateZ(3deg) scale(1)",
  );
});

describe("lo que no entra en la pantalla no se dibuja", () => {
  const screen = { width: 1440, height: 900, unit: 1 };
  const panel = { width: 900, height: 600 };

  it("en el centro se ve; lejos por cualquier lado, no", () => {
    expect(onScreen([0, 0, 0, 0, 0, 0, 1], panel, screen)).toBe(true);
    for (const [x, y] of [[-1600, 0], [1600, 0], [0, -1200], [0, 1200]] as const) {
      expect(onScreen([x, y, 0, 0, 0, 0, 1], panel, screen)).toBe(false);
    }
  });

  it("si asoma un borde, o solo su sombra, se dibuja", () => {
    expect(onScreen([-1160, 0, 0, 0, 0, 0, 1], panel, screen)).toBe(true);
    expect(onScreen([-1300, 0, 0, 0, 0, 0, 1], panel, screen)).toBe(true);
  });

  it("cuenta la perspectiva: lo que está más atrás se acerca al centro", () => {
    expect(onScreen([-1450, 0, 0, 0, 0, 0, 1], panel, screen)).toBe(false);
    expect(onScreen([-1450, 0, -900, 0, 0, 0, 1], panel, screen)).toBe(true);
  });

  it("depende de la ventana: en una más ancha todavía se ve", () => {
    expect(onScreen([-1450, 0, 0, 0, 0, 0, 1], panel, { ...screen, width: 2000 })).toBe(true);
  });
});
