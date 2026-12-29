// Cuentas del lienzo libre, sin React: tamaño con giro, conjuntos, guías. Todo en pt de la hoja.
import { FREE_LIMITS, FREE_PAGE, type FreeElement } from "@nutri-bot/core/document-design";

export type Point = { x: number; y: number };
export type Box = { x: number; y: number; w: number; h: number };
export type RotatedBox = Box & { rotation: number };
/** Lado o esquina que se agarra: -1 izquierda/arriba, 1 derecha/abajo, 0 el medio. */
export type Handle = { hx: -1 | 0 | 1; hy: -1 | 0 | 1 };
export type Guide = { axis: "x" | "y"; at: number };

const RAD = Math.PI / 180;
export const round2 = (n: number) => Math.round(n * 100) / 100;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export function rotate({ x, y }: Point, degrees: number): Point {
  const [c, s] = [Math.cos(degrees * RAD), Math.sin(degrees * RAD)];
  return { x: x * c - y * s, y: x * s + y * c };
}
export const centerOf = ({ x, y, w, h }: Box): Point => ({ x: x + w / 2, y: y + h / 2 });
/** De -180 a 180. */
export const normalizeAngle = (degrees: number) => round2(((((degrees + 180) % 360) + 360) % 360) - 180);

/** El cuadro derecho que encierra a uno girado. */
export function boundsOf(boxes: readonly RotatedBox[]): Box {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const b of boxes) {
    const [c, a] = [centerOf(b), b.rotation * RAD];
    const hw = (Math.abs(Math.cos(a)) * b.w + Math.abs(Math.sin(a)) * b.h) / 2;
    const hh = (Math.abs(Math.sin(a)) * b.w + Math.abs(Math.cos(a)) * b.h) / 2;
    left = Math.min(left, c.x - hw);
    right = Math.max(right, c.x + hw);
    top = Math.min(top, c.y - hh);
    bottom = Math.max(bottom, c.y + hh);
  }
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/** Nuevo tamaño con el lado contrario quieto, aunque esté girado. */
export function withSize(box: RotatedBox, { hx, hy }: Handle, w: number, h: number): Box {
  const c = centerOf(box);
  const still = rotate({ x: (-hx * box.w) / 2, y: (-hy * box.h) / 2 }, box.rotation);
  const to = rotate({ x: (hx * w) / 2, y: (hy * h) / 2 }, box.rotation);
  return { x: round2(c.x + still.x + to.x - w / 2), y: round2(c.y + still.y + to.y - h / 2), w: round2(w), h: round2(h) };
}

const MIN = FREE_LIMITS.minSize;

/** Cuánto crece al arrastrar una esquina `(dx, dy)`, siguiendo la diagonal. */
function cornerScale(box: RotatedBox, { hx, hy }: Handle, delta: Point): number {
  const local = rotate(delta, -box.rotation);
  return 1 + (hx * local.x * box.w + hy * local.y * box.h) / (box.w ** 2 + box.h ** 2);
}

/** Todo lo que se mide en un elemento, por `k`. */
function scaled<T extends FreeElement>(el: T, k: number): T {
  const next: FreeElement = { ...el };
  if (next.type === "text") {
    next.size = round2(next.size * k);
    next.letterSpacing = round2(clamp(next.letterSpacing * k, -5, 30));
  } else if (next.type === "image" || next.type === "shape") next.radius = round2(clamp(next.radius * k, 0, 400));
  return next as T;
}

/** Entre qué valores se puede agrandar un elemento sin salirse de lo que se guarda. */
function scaleRange(el: FreeElement): [number, number] {
  let min = el.type === "line" ? MIN / el.w : Math.max(MIN / el.w, MIN / el.h);
  let max = FREE_LIMITS.maxSize / Math.max(el.w, el.h);
  if (el.type === "text") {
    min = Math.max(min, FREE_LIMITS.fontMin / el.size);
    max = Math.min(max, FREE_LIMITS.fontMax / el.size);
  }
  return [Math.min(1, min), Math.max(1, max)];
}

/** Arrastrar una manija de un solo elemento. `free`: la esquina no respeta la proporción (al revés con Mayúscula). */
export function resizeElement(el: FreeElement, handle: Handle, delta: Point, invert = false): FreeElement {
  const corner = handle.hx !== 0 && handle.hy !== 0;
  const free = (el.type === "shape" || el.type === "paper") !== invert;
  if (corner && (!free || el.type === "text")) {
    const [min, max] = scaleRange(el);
    const k = clamp(cornerScale(el, handle, delta), min, max);
    return { ...scaled(el, k), ...withSize(el, handle, el.w * k, el.h * k) };
  }
  const local = rotate(delta, -el.rotation);
  const minW = el.type === "text" ? Math.max(MIN, el.size) : MIN;
  const w = clamp(el.w + handle.hx * local.x, minW, FREE_LIMITS.maxSize);
  const h = clamp(el.h + handle.hy * local.y, MIN, FREE_LIMITS.maxSize);
  return { ...el, ...withSize(el, handle, handle.hx ? w : el.w, handle.hy ? h : el.h) };
}

/** Agranda varios a la vez desde la esquina contraria. */
export function resizeMany(els: readonly FreeElement[], handle: Handle, delta: Point): FreeElement[] {
  const box = { ...boundsOf(els), rotation: 0 };
  const ranges = els.map(scaleRange);
  const k = clamp(cornerScale(box, handle, delta), Math.max(...ranges.map(([min]) => min)), Math.min(...ranges.map(([, max]) => max)));
  const still = { x: handle.hx > 0 ? box.x : box.x + box.w, y: handle.hy > 0 ? box.y : box.y + box.h };
  return els.map((el) => {
    const [w, h] = [el.w * k, el.type === "line" ? el.h : el.h * k];
    const c = centerOf(el);
    return { ...scaled(el, k), x: round2(still.x + (c.x - still.x) * k - w / 2), y: round2(still.y + (c.y - still.y) * k - h / 2), w: round2(w), h: round2(h) };
  });
}

/** Gira varios como si fueran uno. */
export function rotateMany<T extends FreeElement>(els: readonly T[], degrees: number): T[] {
  const pivot = els.length === 1 ? centerOf(els[0]!) : centerOf(boundsOf(els));
  return els.map((el) => {
    const c = centerOf(el);
    const to = rotate({ x: c.x - pivot.x, y: c.y - pivot.y }, degrees);
    return { ...el, x: round2(pivot.x + to.x - el.w / 2), y: round2(pivot.y + to.y - el.h / 2), rotation: normalizeAngle(el.rotation + degrees) };
  });
}

/** Al girar se queda en los ángulos redondos si pasa cerca; con Mayúscula, de a 15°. */
export function snapAngle(degrees: number, steps: boolean): number {
  if (steps) return normalizeAngle(Math.round(degrees / 15) * 15);
  const near = Math.round(degrees / 45) * 45;
  return normalizeAngle(Math.abs(degrees - near) < 3 ? near : degrees);
}

/** Mueve una punta de una línea: la otra se queda quieta. */
export function moveLineEnd<T extends RotatedBox>(line: T, end: -1 | 1, to: Point, steps: boolean): T {
  const c = centerOf(line);
  const arm = rotate({ x: (-end * line.w) / 2, y: 0 }, line.rotation);
  const still = { x: c.x + arm.x, y: c.y + arm.y };
  const w = clamp(Math.hypot(to.x - still.x, to.y - still.y), MIN, FREE_LIMITS.maxSize);
  const angle = Math.atan2((to.y - still.y) * end, (to.x - still.x) * end) / RAD;
  const rotation = snapAngle(angle, steps);
  const half = rotate({ x: (end * w) / 2, y: 0 }, rotation);
  return { ...line, w: round2(w), rotation, x: round2(still.x + half.x - w / 2), y: round2(still.y + half.y - line.h / 2) };
}

// ─── Guías ──────────────────────────────────────────────────────────────────────

type Lines = { x: number[]; y: number[] };

/** Dónde se alinea: los bordes y el centro de la hoja, y los de los otros elementos. */
export function snapLines(others: readonly RotatedBox[]): Lines {
  const lines: Lines = { x: [0, FREE_PAGE.width / 2, FREE_PAGE.width], y: [0, FREE_PAGE.height / 2, FREE_PAGE.height] };
  for (const el of others) {
    const b = boundsOf([el]);
    lines.x.push(b.x, b.x + b.w / 2, b.x + b.w);
    lines.y.push(b.y, b.y + b.h / 2, b.y + b.h);
  }
  return lines;
}

function nearest(values: readonly number[], lines: readonly number[], reach: number): { by: number; at: number } | null {
  let best: { by: number; at: number } | null = null;
  for (const at of lines) for (const v of values) if (Math.abs(at - v) <= reach && (!best || Math.abs(at - v) < Math.abs(best.by))) best = { by: at - v, at };
  return best;
}

/** Corre un poco lo que se mueve para que quede alineado, y dice con qué. */
export function snapMove(box: Box, delta: Point, lines: Lines, reach: number): { delta: Point; guides: Guide[] } {
  const [x, y] = [box.x + delta.x, box.y + delta.y];
  const sx = nearest([x, x + box.w / 2, x + box.w], lines.x, reach);
  const sy = nearest([y, y + box.h / 2, y + box.h], lines.y, reach);
  return {
    delta: { x: delta.x + (sx?.by ?? 0), y: delta.y + (sy?.by ?? 0) },
    guides: [...(sx ? [{ axis: "x" as const, at: sx.at }] : []), ...(sy ? [{ axis: "y" as const, at: sy.at }] : [])],
  };
}

/** Lo mismo con el lado que se arrastra de un elemento derecho. */
export function snapResize(box: Box, { hx, hy }: Handle, delta: Point, lines: Lines, reach: number): { delta: Point; guides: Guide[] } {
  const sx = hx ? nearest([(hx > 0 ? box.x + box.w : box.x) + delta.x], lines.x, reach) : null;
  const sy = hy ? nearest([(hy > 0 ? box.y + box.h : box.y) + delta.y], lines.y, reach) : null;
  return {
    delta: { x: delta.x + (sx?.by ?? 0), y: delta.y + (sy?.by ?? 0) },
    guides: [...(sx ? [{ axis: "x" as const, at: sx.at }] : []), ...(sy ? [{ axis: "y" as const, at: sy.at }] : [])],
  };
}

export const intersects = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export type AlignTo = "left" | "centerX" | "right" | "top" | "centerY" | "bottom";

/** Alinea entre sí a varios, o a uno solo con la hoja. Un grupo se mueve entero. */
export function alignElements(els: readonly FreeElement[], to: AlignTo): FreeElement[] {
  const units = new Map<string, FreeElement[]>();
  for (const el of els) units.set(el.group ?? el.id, [...(units.get(el.group ?? el.id) ?? []), el]);
  const frame = units.size > 1 ? boundsOf(els) : { x: 0, y: 0, w: FREE_PAGE.width, h: FREE_PAGE.height };
  return [...units.values()].flatMap((unit) => {
    const b = boundsOf(unit);
    const dx = to === "left" ? frame.x - b.x : to === "right" ? frame.x + frame.w - b.x - b.w : to === "centerX" ? frame.x + frame.w / 2 - b.x - b.w / 2 : 0;
    const dy = to === "top" ? frame.y - b.y : to === "bottom" ? frame.y + frame.h - b.y - b.h : to === "centerY" ? frame.y + frame.h / 2 - b.y - b.h / 2 : 0;
    return unit.map((el) => ({ ...el, x: round2(el.x + dx), y: round2(el.y + dy) }));
  });
}
