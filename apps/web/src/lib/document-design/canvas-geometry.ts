// Cuentas del lienzo del editor de diseños (sin React ni DOM): dónde cae lo que se arrastra y cuánto mide lo que se
// agranda con una manija.
import type { DesignAlign, DesignZone } from "@nutri-bot/core/document-design";

export type Box = { left: number; top: number; right: number; bottom: number };
/** Una zona medida. `row`: sus bloques van uno al lado del otro (cabecera y pie). */
export type ZoneBox = { zone: DesignZone; row: boolean; box: Box; blocks: readonly Box[] };
/** La línea que marca el hueco: vertical en una fila, horizontal en el cuerpo. */
export type DropLine = { x: number; y: number; length: number; vertical: boolean };
export type DropPlace = { zone: DesignZone; index: number; line: DropLine };

/** Aire entre la línea y el bloque de al lado, cuando el hueco está en una punta. */
const EDGE = 5;
/** Cuánto se puede errarle a la cabecera o al pie sin salirse. */
const SLOP = 10;

const distance = (v: number, from: number, to: number) => (v < from ? from - v : v > to ? v - to : 0);

/**
 * Hueco más cercano al puntero. Manda la zona que está debajo; fuera de todas, el cuerpo. Si ahí el bloque no va, la
 * más cercana de las que lo aceptan: soltar siempre lo deja en algún lado. `null` = no entra en ninguna.
 */
export function dropPlace(point: { x: number; y: number }, zones: readonly ZoneBox[]): DropPlace | null {
  const gap = (z: ZoneBox) => distance(point.y, z.box.top, z.box.bottom);
  const under = zones.filter((z) => gap(z) <= SLOP).sort((a, b) => gap(a) - gap(b))[0];
  const target = under ?? zones.find((z) => z.zone === "body") ?? [...zones].sort((a, b) => gap(a) - gap(b))[0];
  if (!target) return null;
  const { box, blocks, row, zone } = target;
  const [start, end] = row ? (["left", "right"] as const) : (["top", "bottom"] as const);
  const at = row ? point.x : point.y;
  const index = blocks.filter((b) => (b[start] + b[end]) / 2 < at).length;
  const before = blocks[index - 1];
  const after = blocks[index];
  const cut =
    before && after ? (before[end] + after[start]) / 2 : after ? after[start] - EDGE : before ? before[end] + EDGE : (box[start] + (row ? box[end] : box[start])) / 2;
  if (!row) return { zone, index, line: { x: box.left, y: cut, length: box.right - box.left, vertical: false } };
  const top = blocks.length ? Math.min(...blocks.map((b) => b.top)) : box.top;
  const bottom = blocks.length ? Math.max(...blocks.map((b) => b.bottom)) : box.bottom;
  return { zone, index, line: { x: cut, y: top, length: bottom - top, vertical: true } };
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Medidas en las que la imagen se «engancha» al agrandarla. */
const STOPS = [25, 33, 50, 67, 75, 100];

/**
 * Ancho (en % del ancho útil) de una imagen al tirar `dx` px de su borde. Centrada crece para los dos lados; `side`
 * es el borde que se agarró.
 */
export function imageWidthPct(args: { start: number; dx: number; available: number; align: DesignAlign; side: "left" | "right" }): number {
  if (args.available <= 0) return args.start;
  const outward = args.side === "right" ? args.dx : -args.dx;
  const raw = args.start + (outward / args.available) * 100 * (args.align === "center" ? 2 : 1);
  const stop = STOPS.find((s) => Math.abs(raw - s) <= 1.5);
  return Math.round(clamp(stop ?? raw, 10, 100));
}

/** Alto (en pt) al tirar `dy` px del borde de abajo. */
export function blockHeightPt(args: { start: number; dy: number; scale: number; min: number; max: number }): number {
  return Math.round(clamp(args.start + args.dy / args.scale, args.min, args.max));
}
