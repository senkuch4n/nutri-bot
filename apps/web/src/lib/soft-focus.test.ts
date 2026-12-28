import { describe, expect, it } from "vitest";
import { MODE } from "@/app/(panel)/plantillas/mode-swap";
import { DAY, MENU } from "@/app/(panel)/plantillas/swap";
import { FOCUS, HURRY_MS, Pace, arriveFrames, leaveFrames, springEasing } from "./soft-focus";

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

/** Una curva de CSS (cubic-bezier, linear o ease-out) evaluada en `x`. */
function ease(css: string, x: number): number {
  if (x <= 0 || x >= 1) return Math.min(Math.max(x, 0), 1);
  const n = (css === "ease-out" ? "0, 0, 0.58, 1" : css.slice(css.indexOf("(") + 1, -1)).split(",").map(Number);
  if (css.startsWith("linear")) {
    const at = x * (n.length - 1);
    const i = Math.floor(at);
    return n[i]! + (n[i + 1]! - n[i]!) * (at - i);
  }
  const bezier = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t ** 2 * (1 - t) + t ** 3;
  let [low, high] = [0, 1];
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    if (bezier(n[0]!, n[2]!, mid) < x) low = mid;
    else high = mid;
  }
  return bezier(n[1]!, n[3]!, low);
}

/** Lo que se ve a los `ms` de cambiar; el desenfoque, como parte del máximo. */
const leaving = (ms: number, { leave }: typeof MENU) => ({ opacity: 1 - ease(FOCUS.leave.opacity, ms / leave), blur: ease(FOCUS.leave.blur, ms / leave) });
const arriving = (ms: number, { wait }: typeof MENU) => ({
  opacity: ease(FOCUS.arrive.opacity.easing, (ms - wait) / FOCUS.arrive.opacity.ms),
  blur: 1 - ease(FOCUS.arrive.blur.easing, (ms - wait) / FOCUS.arrive.blur.duration),
});

describe.each([["menú", MENU], ["día", DAY], ["leer a editar", MODE]])("lo que se percibe al cambiar de %s", (_name, swap) => {
  const times = Array.from({ length: 600 }, (_, ms) => ms);

  it("lo que se va se desenfoca antes de apagarse", () => {
    const half = times.map((ms) => leaving(ms, swap)).find(({ opacity }) => opacity <= 0.5)!;
    expect(half.blur).toBeGreaterThanOrEqual(0.6);
    expect(leaving(50, swap).opacity).toBeGreaterThanOrEqual(0.85);
  });
  it("lo que llega ya se ve cuando todavía está borroso, y después se enfoca", () => {
    const seen = times.map((ms) => arriving(ms, swap)).find(({ opacity }) => opacity >= 0.8)!;
    expect(seen.blur).toBeGreaterThanOrEqual(0.35);
  });
  it("nunca hay dos textos legibles uno sobre otro, ni un momento sin nada", () => {
    for (const ms of times) {
      const [out, into] = [leaving(ms, swap), arriving(ms, swap)];
      if (out.opacity > 0.5 && into.opacity > 0.5) expect(Math.min(out.blur, into.blur), `${ms} ms`).toBeGreaterThanOrEqual(0.3);
      expect(out.opacity + into.opacity, `${ms} ms`).toBeGreaterThanOrEqual(0.75);
    }
  });
  it("se lee enseguida y termina en medio segundo", () => {
    expect(arriving(300, swap).blur * swap.blur).toBeLessThan(1.5);
    expect(swap.wait + FOCUS.arrive.blur.duration).toBeLessThanOrEqual(520);
  });
});
