// Dibujos del lienzo libre como trazos SVG. La pantalla y el PDF usan los mismos: lo que se ve es lo que sale.
import type { FreeLine, FreePaper, FreeShape, FreeTexture } from "./contract";

export type FreePath = {
  d: string;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  /** Largo del trazo y del hueco. */
  dash?: [number, number];
  round?: boolean;
  opacity?: number;
};

const n = (v: number) => String(Math.round(v * 100) / 100);
const K = 0.5523;

/** Siempre la misma secuencia para la misma semilla: el dibujo no cambia entre la pantalla y el PDF. */
function noise(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rect(x: number, y: number, w: number, h: number, radius = 0): string {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  if (r === 0) return `M${n(x)} ${n(y)}H${n(x + w)}V${n(y + h)}H${n(x)}Z`;
  const c = r * (1 - K);
  return (
    `M${n(x + r)} ${n(y)}H${n(x + w - r)}C${n(x + w - c)} ${n(y)} ${n(x + w)} ${n(y + c)} ${n(x + w)} ${n(y + r)}` +
    `V${n(y + h - r)}C${n(x + w)} ${n(y + h - c)} ${n(x + w - c)} ${n(y + h)} ${n(x + w - r)} ${n(y + h)}` +
    `H${n(x + r)}C${n(x + c)} ${n(y + h)} ${n(x)} ${n(y + h - c)} ${n(x)} ${n(y + h - r)}` +
    `V${n(y + r)}C${n(x)} ${n(y + c)} ${n(x + c)} ${n(y)} ${n(x + r)} ${n(y)}Z`
  );
}

function ellipse(cx: number, cy: number, rx: number, ry: number): string {
  const [ox, oy] = [rx * K, ry * K];
  return (
    `M${n(cx - rx)} ${n(cy)}C${n(cx - rx)} ${n(cy - oy)} ${n(cx - ox)} ${n(cy - ry)} ${n(cx)} ${n(cy - ry)}` +
    `C${n(cx + ox)} ${n(cy - ry)} ${n(cx + rx)} ${n(cy - oy)} ${n(cx + rx)} ${n(cy)}` +
    `C${n(cx + rx)} ${n(cy + oy)} ${n(cx + ox)} ${n(cy + ry)} ${n(cx)} ${n(cy + ry)}` +
    `C${n(cx - ox)} ${n(cy + ry)} ${n(cx - rx)} ${n(cy + oy)} ${n(cx - rx)} ${n(cy)}Z`
  );
}

const polygon = (points: readonly (readonly [number, number])[]) => `M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join("L")}Z`;

/** Formas dibujadas en un cuadro de 100 × 100: comando y sus puntos. */
const OUTLINES: Record<"heart" | "leaf" | "blob", readonly (readonly [string, ...number[]])[]> = {
  heart: [["M", 50, 96], ["C", 18, 70, 0, 52, 0, 30], ["C", 0, 13, 12, 3, 26, 3], ["C", 37, 3, 46, 10, 50, 20], ["C", 54, 10, 63, 3, 74, 3], ["C", 88, 3, 100, 13, 100, 30], ["C", 100, 52, 82, 70, 50, 96], ["Z"]],
  leaf: [["M", 0, 100], ["C", -2, 40, 30, 0, 100, 0], ["C", 100, 70, 60, 102, 0, 100], ["Z"]],
  blob: [["M", 57, 2], ["C", 79, 5, 97, 19, 99, 43], ["C", 101, 68, 87, 94, 60, 98], ["C", 36, 102, 9, 90, 3, 65], ["C", -3, 42, 5, 24, 21, 13], ["C", 32, 5, 43, 0, 57, 2], ["Z"]],
};

function shapePath({ shape, radius }: Pick<FreeShape, "shape" | "radius">, i: number, w: number, h: number): string {
  // Queda adentro del borde: el grosor no agranda la forma.
  const [iw, ih] = [Math.max(0.1, w - 2 * i), Math.max(0.1, h - 2 * i)];
  switch (shape) {
    case "rect":
      return rect(i, i, iw, ih, Math.max(0, radius - i));
    case "ellipse":
      return ellipse(w / 2, h / 2, iw / 2, ih / 2);
    case "triangle":
      return polygon([[w / 2, i], [w - i, h - i], [i, h - i]]);
    case "arrow": {
      const head = Math.min(iw * 0.6, ih * 0.75);
      const top = i + ih * 0.28;
      return polygon([[i, top], [w - i - head, top], [w - i - head, i], [w - i, h / 2], [w - i - head, h - i], [w - i - head, h - top], [i, h - top]]);
    }
    case "star": {
      const points = Array.from({ length: 10 }, (_, k) => {
        const r = k % 2 ? 0.46 : 1;
        const a = (Math.PI * k) / 5 - Math.PI / 2;
        return [w / 2 + (Math.cos(a) * r * iw) / 2, h / 2 + (Math.sin(a) * r * ih) / 2] as const;
      });
      return polygon(points);
    }
    default:
      return OUTLINES[shape].map(([cmd, ...v]) => cmd + (v as number[]).map((p, k) => n(k % 2 ? i + (p * ih) / 100 : i + (p * iw) / 100)).join(" ")).join("");
  }
}

export function drawFreeShape(el: Pick<FreeShape, "shape" | "radius" | "fill" | "stroke" | "strokeWidth" | "w" | "h">): FreePath[] {
  const width = el.stroke ? Math.min(el.strokeWidth, el.w / 2, el.h / 2) : 0;
  return [{ d: shapePath(el, width / 2, el.w, el.h), fill: el.fill ?? undefined, stroke: el.stroke ?? undefined, strokeWidth: width || undefined }];
}

export function drawFreeLine({ w, h, color, dash }: Pick<FreeLine, "w" | "h" | "color" | "dash">): FreePath[] {
  const y = h / 2;
  if (dash === "dotted") {
    // Puntos enteros y parejos de punta a punta.
    const count = Math.max(2, Math.round(w / (h * 2.4)));
    const step = (w - h) / (count - 1);
    return [{ d: Array.from({ length: count }, (_, i) => ellipse(h / 2 + i * step, y, h / 2, h / 2)).join(""), fill: color }];
  }
  return [{ d: `M0 ${n(y)}H${n(w)}`, stroke: color, strokeWidth: h, dash: dash === "dashed" ? [Math.max(4, h * 4), Math.max(3, h * 2.5)] : undefined }];
}

/** Lo que un papel dibuja fuera de su cuadro (la sombra). */
export const FREE_PAPER_BLEED = 14;

function shadowOf(d: (grow: number, down: number) => string): FreePath[] {
  return [
    { d: d(5, 5), fill: "#1C1A14", opacity: 0.025 },
    { d: d(3, 3.5), fill: "#1C1A14", opacity: 0.035 },
    { d: d(1, 2), fill: "#1C1A14", opacity: 0.06 },
    { d: d(0.25, 0.75), fill: "#1C1A14", opacity: 0.1 },
  ];
}

const dotsPath = (w: number, h: number, gap: number, r: number) => {
  let d = "";
  for (let y = gap; y < h - 1; y += gap) for (let x = gap; x < w - 1; x += gap) d += rect(x - r, y - r, 2 * r, 2 * r, r);
  return d;
};
const rows = (w: number, h: number, gap: number, from: number) => {
  let d = "";
  for (let y = from; y < h - 1; y += gap) d += `M0 ${n(y)}H${n(w)}`;
  return d;
};
const columns = (w: number, h: number, gap: number) => {
  let d = "";
  for (let x = gap; x < w - 1; x += gap) d += `M${n(x)} 0V${n(h)}`;
  return d;
};
/** Una cuadrícula apretada en una hoja entera serían miles de trazos: se abre. */
const roomy = (w: number, h: number, gap: number) => Math.max(gap, Math.sqrt((w * h) / 6000));

export function drawFreePaper(el: Pick<FreePaper, "paper" | "color" | "lineColor" | "marginColor" | "gap" | "shadow" | "w" | "h">): FreePath[] {
  const { paper, color, lineColor, marginColor, gap, w, h } = el;
  if (paper === "tape") {
    // Cinta cortada con sierra en las dos puntas.
    const teeth = Math.max(3, Math.round(h / 5));
    const bite = Math.min(3, w / 6);
    const side = (x: number, dir: 1 | -1) => Array.from({ length: teeth * 2 + 1 }, (_, i) => [x + (i % 2 ? dir * bite : 0), (h * i) / (teeth * 2)] as const);
    const d = polygon([...side(0, 1), ...side(w, -1).reverse()]);
    return [{ d, fill: color }, { d: `M${n(bite)} ${n(h * 0.3)}H${n(w - bite)}M${n(bite)} ${n(h * 0.68)}H${n(w - bite)}`, stroke: "#FFFFFF", strokeWidth: Math.max(0.5, h * 0.05), opacity: 0.22 }];
  }
  let sheet = (grow: number, down: number) => rect(-grow, down - grow, w + 2 * grow, h + 2 * grow, grow);
  if (paper === "torn") {
    const random = noise(Math.round(w) * 31 + 7);
    const steps = Math.max(6, Math.round(w / 9));
    const depth = Math.min(9, h / 5);
    const edge = Array.from({ length: steps + 1 }, (_, i) => [(w * (steps - i)) / steps, h - random() * depth] as const);
    sheet = (grow, down) => polygon([[-grow, down], [w + grow, down], ...edge.map(([x, y]) => [x === w ? x + grow : x === 0 ? -grow : x, y + down + grow * 0.6] as const)]);
  }
  const paths: FreePath[] = [...(el.shadow ? shadowOf(sheet) : []), { d: sheet(0, 0), fill: color }];
  if (paper === "note") paths.push({ d: rect(9, 9, Math.max(1, w - 18), Math.max(1, h - 18)), stroke: lineColor, strokeWidth: 1.1 });
  else if (paper === "lined") {
    const d = rows(w, h, gap, gap * 2);
    if (d) paths.push({ d, stroke: lineColor, strokeWidth: 0.7 });
    if (marginColor) paths.push({ d: `M${n(Math.min(38, w * 0.2))} 0V${n(h)}`, stroke: marginColor, strokeWidth: 1.2 });
  } else if (paper === "grid") {
    const g = roomy(w, h, gap);
    const d = rows(w, h, g, g) + columns(w, h, g);
    if (d) paths.push({ d, stroke: lineColor, strokeWidth: 0.5 });
  } else if (paper === "dots") {
    const d = dotsPath(w, h, roomy(w, h, gap), 0.9);
    if (d) paths.push({ d, fill: lineColor });
  }
  return paths;
}

/** Trama sobre el color de fondo de la hoja: se aclara o se oscurece según el color, así sirve en cualquiera. */
export function drawFreeTexture(texture: FreeTexture, w: number, h: number): FreePath[] {
  if (texture === "none") return [];
  if (texture === "dots") return [{ d: dotsPath(w, h, 16, 0.75), fill: "#000000", opacity: 0.16 }];
  if (texture === "grid") return [{ d: rows(w, h, 18, 18) + columns(w, h, 18), stroke: "#000000", strokeWidth: 0.5, opacity: 0.09 }];
  if (texture === "linen") {
    return [
      { d: rows(w, h, 3, 1.5), stroke: "#FFFFFF", strokeWidth: 0.9, opacity: 0.22 },
      { d: columns(w, h, 3), stroke: "#000000", strokeWidth: 0.5, opacity: 0.045 },
    ];
  }
  // Papel reciclado: manchas suaves, motas y fibras sueltas.
  const random = noise(20261228);
  const at = () => [random() * w, random() * h] as const;
  const many = (count: number, make: () => string) => Array.from({ length: count }, make).join("");
  const speck = (min: number, max: number) => () => {
    const [[x, y], r] = [at(), min + random() * (max - min)];
    return ellipse(x, y, r, r * (0.55 + random() * 0.45));
  };
  const fiber = () => {
    const [[x, y], a, l] = [at(), random() * Math.PI * 2, 3 + random() * 9];
    const [dx, dy] = [Math.cos(a) * l, Math.sin(a) * l];
    return `M${n(x)} ${n(y)}Q${n(x + dx * 0.5 - dy * 0.3)} ${n(y + dy * 0.5 + dx * 0.3)} ${n(x + dx)} ${n(y + dy)}`;
  };
  return [
    { d: many(26, speck(18, 60)), fill: "#FFFFFF", opacity: 0.07 },
    { d: many(20, speck(14, 48)), fill: "#6B4F2A", opacity: 0.018 },
    { d: many(420, speck(0.25, 0.7)), fill: "#4A3A22", opacity: 0.17 },
    { d: many(70, speck(0.6, 1.3)), fill: "#4A3A22", opacity: 0.12 },
    { d: many(110, fiber), stroke: "#6B5636", strokeWidth: 0.35, opacity: 0.2 },
    { d: many(90, fiber), stroke: "#FFFFFF", strokeWidth: 0.6, opacity: 0.45 },
  ];
}
