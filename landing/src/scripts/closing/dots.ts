import { clamp, ease, progress } from "../math.ts";

/** Los píxeles del logo, como los da un canvas. */
export interface Artwork {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface Dot {
  /** Centro. */
  x: number;
  y: number;
  /** Los signos `<`, `/` y `>` son violetas; las letras, papel. */
  violet: boolean;
}

/** Un punto por cada celda de la grilla que el dibujo cubre en más de la mitad. */
export function sampleDots({ data, width, height }: Artwork, pitch: number, from: number, to: number): Dot[] {
  const dots: Dot[] = [];
  for (let top = 0; top < height; top += pitch) {
    for (let left = from; left < to; left += pitch) {
      const [x1, y1] = [Math.min(to, width, Math.ceil(left + pitch)), Math.min(height, Math.ceil(top + pitch))];
      let [covered, total, red, blue] = [0, 0, 0, 0];
      for (let y = Math.floor(top); y < y1; y++) {
        for (let x = Math.floor(left); x < x1; x++) {
          const i = (y * width + x) * 4;
          const alpha = data[i + 3]! / 255;
          covered += alpha;
          red += data[i]! * alpha;
          blue += data[i + 2]! * alpha;
          total++;
        }
      }
      if (total && covered / total >= 0.55) dots.push({ x: left + pitch / 2, y: top + pitch / 2, violet: blue > red * 1.5 });
    }
  }
  const key = (x: number, y: number) => `${Math.round((x - from) / pitch - 0.5)},${Math.round(y / pitch - 0.5)}`;
  const filled = new Set(dots.map(({ x, y }) => key(x, y)));
  const neighbours = ({ x, y }: Dot) =>
    [key(x - pitch, y), key(x + pitch, y), key(x, y - pitch), key(x, y + pitch)].filter((k) => filled.has(k)).length;
  // Un punto agarrado de un solo lado es un resto del borde, no parte de la forma.
  return dots.filter((dot) => neighbours(dot) > 1);
}

/** El logo en puntos, en px de pantalla: en una línea, o partido en dos renglones para que crezca. */
export function composeWordmark(art: Artwork, { width, pitch, splitAt }: { width: number; pitch: number; splitAt: number | null }) {
  const lines = splitAt === null ? [[0, art.width]] : [[0, splitAt], [splitAt, art.width]];
  const scale = width / Math.max(...lines.map(([from, to]) => to! - from!));
  // Los renglones van apenas separados: se leen como una sola palabra.
  const lineHeight = art.height * scale * (splitAt === null ? 1 : 1.04);
  const dots = lines.flatMap(([from, to], line) =>
    sampleDots(art, pitch / scale, from!, to!).map((dot) => ({ ...dot, x: (dot.x - from!) * scale, y: dot.y * scale + line * lineHeight })),
  );
  return { dots, height: lineHeight * lines.length };
}

/** Qué parte del recorrido usa cada punto: el resto es la ola de izquierda a derecha. */
const SPAN = 0.58;

/** Un punto en camino. `order` va de 0 (el primero en llegar) a 1. */
export function gather(at: number, order: number): { travel: number; tint: number; alpha: number } {
  const own = progress(clamp(at), order * (1 - SPAN), order * (1 - SPAN) + SPAN);
  // Al redondear, el último tramo tiene que cerrar exacto.
  const done = own > 0.9999 ? 1 : own;
  return { travel: ease(progress(done, 0, 0.86)), tint: progress(done, 0.62, 1), alpha: progress(done, 0, 0.16) };
}

/** De dónde viene cada punto, en unidades: siempre el mismo lugar para el mismo punto. */
export function scatter(index: number): { x: number; y: number } {
  const noise = (salt: number) => {
    const n = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const angle = noise(1) * Math.PI * 2;
  const reach = 0.35 + 0.65 * Math.sqrt(noise(2));
  return { x: Math.cos(angle) * reach, y: Math.sin(angle) * reach };
}
