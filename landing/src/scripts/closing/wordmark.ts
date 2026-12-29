import { clamp, mix, progress, spring } from "../math.ts";
import { composeWordmark, gather, scatter, type Artwork } from "./dots.ts";

type Rgb = readonly [number, number, number];

/** La luz de la esfera de Numa, de izquierda a derecha, y los colores de Arzium de noche. */
const LIGHT: readonly Rgb[] = [
  [38, 178, 170],
  [64, 214, 146],
  [190, 230, 104],
];
const PAPER: Rgb = [242, 241, 238];
const VIOLET: Rgb = [125, 75, 255];

/** Corte entre "arz" e "ium" en el dibujo original, para el celular. */
const SPLIT_AT = 211;
const NARROW = 700;
const POINTER_REACH = 120;
const POINTER_PUSH = 46;

const blend = (a: Rgb, b: Rgb, t: number): Rgb => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

interface Particle {
  x: number;
  y: number;
  /** De dónde viene, relativo a su lugar. */
  fromX: number;
  fromY: number;
  size: number;
  order: number;
  light: Rgb;
  final: Rgb;
  finalCss: string;
  /** Corrimiento por el cursor. */
  dx: number;
  dy: number;
  vx: number;
  vy: number;
}

/** El logo de Arzium en puntos. Dibuja cualquier momento a partir del avance; solo el cursor tiene memoria. */
export class Wordmark {
  private particles: Particle[] = [];
  private originX = 0;
  private originY = 0;
  private ratio = 1;
  private pointer: { x: number; y: number } | null = null;
  private displaced = false;
  private readonly context: CanvasRenderingContext2D;

  private constructor(
    private readonly box: HTMLElement,
    private readonly canvas: HTMLCanvasElement,
    private readonly art: Artwork,
  ) {
    this.context = canvas.getContext("2d")!;
  }

  /** Lee los píxeles del mismo logo que se ve sin script. */
  static async create(box: HTMLElement): Promise<Wordmark | null> {
    const image = box.querySelector("img");
    const canvas = box.querySelector("canvas");
    if (!image || !canvas?.getContext("2d")) return null;
    await image.decode();
    const reader = document.createElement("canvas");
    const [width, height] = [(reader.width = image.naturalWidth), (reader.height = image.naturalHeight)];
    const pixels = reader.getContext("2d", { willReadFrequently: true });
    if (!pixels) return null;
    pixels.drawImage(image, 0, 0);
    return new Wordmark(box, canvas, pixels.getImageData(0, 0, width, height));
  }

  resize(): void {
    const { box, canvas, art } = this;
    const width = box.clientWidth;
    const stacked = innerWidth <= NARROW;
    const pitch = clamp(width / 205, 4.4, 9);
    const { dots, height } = composeWordmark(art, { width, pitch, splitAt: stacked ? SPLIT_AT : null });
    box.style.height = `${height}px`;

    this.ratio = Math.min(devicePixelRatio || 1, box.clientWidth > 900 ? 1.5 : 2);
    canvas.width = Math.round(canvas.clientWidth * this.ratio);
    canvas.height = Math.round(canvas.clientHeight * this.ratio);
    const [outer, inner] = [canvas.getBoundingClientRect(), box.getBoundingClientRect()];
    this.originX = inner.left - outer.left;
    this.originY = inner.top - outer.top;

    const [spreadX, spreadY] = [width * 0.16 + 60, Math.min(280, height * 0.9)];
    this.particles = dots.map(({ x, y, violet }, i) => {
      const away = scatter(i);
      const across = x / width;
      const final = violet ? VIOLET : PAPER;
      const light = across < 0.5 ? blend(LIGHT[0]!, LIGHT[1]!, across * 2) : blend(LIGHT[1]!, LIGHT[2]!, across * 2 - 1);
      return {
        x,
        y,
        fromX: away.x * spreadX,
        fromY: away.y * spreadY,
        // Apenas desparejos, como en la grilla de Arzium.
        size: pitch * (0.7 + 0.1 * Math.abs(away.x)),
        order: clamp(across * 0.82 + Math.abs(away.y) * 0.18),
        light,
        final,
        finalCss: `rgb(${final.join(" ")})`,
        dx: 0,
        dy: 0,
        vx: 0,
        vy: 0,
      };
    });
  }

  /** El cursor en coordenadas de la ventana, o null al irse. */
  point(at: { x: number; y: number } | null): void {
    if (!at) {
      this.pointer = null;
      return;
    }
    const { left, top } = this.canvas.getBoundingClientRect();
    this.pointer = { x: at.x - left - this.originX, y: at.y - top - this.originY };
  }

  /** Devuelve true mientras quede algo en movimiento. */
  draw(at: number, seconds: number): boolean {
    const { context, canvas, ratio } = this;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    if (at <= 0) return false;
    context.setTransform(ratio, 0, 0, ratio, this.originX * ratio, this.originY * ratio);
    const moving = this.part(seconds);

    let style = "";
    let opacity = -1;
    for (const p of this.particles) {
      const { travel, tint, alpha } = gather(at, p.order);
      if (alpha === 0) continue;
      const rest = 1 - travel;
      // La trayectoria se curva: los puntos caen en su lugar en vez de ir en línea recta.
      const x = p.x + p.fromX * rest - p.fromY * rest * travel * 0.7 + p.dx;
      const y = p.y + p.fromY * rest + p.fromX * rest * travel * 0.35 + p.dy;
      const size = p.size * mix(0.45, 1, travel);
      const css = tint === 1 ? p.finalCss : `rgb(${blend(p.light, p.final, tint).map(Math.round).join(" ")})`;
      if (css !== style) context.fillStyle = style = css;
      if (alpha !== opacity) context.globalAlpha = opacity = alpha;
      context.fillRect(x - size / 2, y - size / 2, size, size);
    }
    return moving;
  }

  /** Los puntos se abren alrededor del cursor y vuelven sin rebotar. */
  private part(seconds: number): boolean {
    const { pointer } = this;
    if (!pointer && !this.displaced) return false;
    const dt = Math.min(seconds, 0.032);
    let moving = false;
    for (const p of this.particles) {
      let [toX, toY] = [0, 0];
      if (pointer) {
        const [ax, ay] = [p.x - pointer.x, p.y - pointer.y];
        const distance = Math.hypot(ax, ay);
        if (distance < POINTER_REACH) {
          const push = (progress(distance, POINTER_REACH, 0) ** 1.6 * POINTER_PUSH) / Math.max(distance, 1);
          [toX, toY] = [ax * push, ay * push];
        }
      }
      if (!toX && !toY && !p.dx && !p.dy) continue;
      [p.dx, p.vx] = spring(p.dx, p.vx, toX, dt, 0.42, 1);
      [p.dy, p.vy] = spring(p.dy, p.vy, toY, dt, 0.42, 1);
      if (Math.abs(p.dx - toX) + Math.abs(p.dy - toY) + (Math.abs(p.vx) + Math.abs(p.vy)) * 0.05 < 0.05) {
        [p.dx, p.dy, p.vx, p.vy] = [toX, toY, 0, 0];
      } else {
        moving = true;
      }
    }
    this.displaced = moving || pointer !== null;
    return moving;
  }
}
