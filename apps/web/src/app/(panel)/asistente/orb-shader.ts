import { createShader, type BrandTone } from "./shader";

/** Dibujo de la esfera de Numa en WebGL: un fluido de colores de marca adentro de una gota de vidrio. Sin dependencias.
 *  Si el navegador no puede, `takeOrbRenderer` da null y queda la esfera de CSS. */

/** El lienzo es más grande que la esfera, para que la gota pueda deformarse sin cortarse. */
export const ORB_BLEED = 1.3;

const FRAGMENT = `
precision highp float;
varying vec2 v;
uniform float uTurn, uEnergy, uPixel;
uniform vec2 uLook;
uniform vec3 uDeep, uBrand, uLime, uLight;

float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  vec2 uv = v * ${ORB_BLEED.toFixed(2)};
  float angle = atan(uv.y, uv.x);
  // El borde respira como una gota: apenas en reposo, más cuando piensa.
  float wave = sin(angle * 2.0 + uTurn * 0.9) * 0.6 + sin(angle * 3.0 - uTurn * 1.3) * 0.4;
  float radius = 1.0 + wave * (0.012 + uEnergy * 0.05);
  float r = length(uv) / radius;
  float alpha = 1.0 - smoothstep(1.0 - uPixel * 1.5, 1.0, r);
  if (alpha <= 0.0) { gl_FragColor = vec4(0.0); return; }

  float z = sqrt(max(0.0, 1.0 - r * r));
  // El vidrio dobla lo de adentro: más hacia el borde.
  vec2 bent = uv * (0.72 + 0.4 * r * r) - uLook * 0.35 * z;
  float t = uTurn * 0.55;
  // Cada pasada tuerce el espacio un poco más: da pliegues suaves y continuos, sin manchas.
  vec2 p = bent * 1.15;
  for (int i = 1; i < 5; i++) {
    float n = float(i);
    p.x += 0.5 / n * sin(n * 1.55 * p.y + t + n * 1.7);
    p.y += 0.5 / n * cos(n * 1.35 * p.x - t * 0.8 + n * 0.9);
  }
  float body = 0.5 + 0.5 * sin(p.x * 1.5 - p.y * 0.9 + t * 0.4);
  float fold = 0.5 + 0.5 * sin(p.x * 1.1 + p.y * 2.3 - t * 0.5);

  vec3 color = mix(uDeep, uBrand, smoothstep(0.0, 0.55, body));
  color = mix(color, uLime, smoothstep(0.5, 1.0, body) * 0.85);
  // Pliegues de luz, como seda.
  color = mix(color, uLight, pow(fold, 3.5) * (0.78 + uEnergy * 0.25));
  color = mix(color, uDeep, pow(1.0 - fold, 6.0) * 0.3);

  // Volumen: luz de arriba a la izquierda, sombra abajo, aro claro de vidrio.
  vec2 lamp = vec2(-0.36, 0.46) + uLook * 0.3;
  color = mix(color, uDeep * 0.85, smoothstep(0.75, 1.5, length(uv - lamp)) * 0.45);
  color = mix(color, uLight, exp(-dot(uv - lamp, uv - lamp) * 6.0) * 0.5);
  float rim = pow(1.0 - z, 3.0);
  color = mix(color, mix(uLime, uLight, 0.65), rim * (0.42 + 0.4 * smoothstep(-0.4, 0.9, uv.y - uv.x * 0.4)));
  color += (grain(gl_FragCoord.xy) - 0.5) * 0.05;
  gl_FragColor = vec4(clamp(color, 0.0, 1.0) * alpha, alpha);
}`;

export interface OrbFrame {
  turn: number;
  energy: number;
  /** De -1 a 1 en cada eje, con y hacia arriba. */
  look: readonly [number, number];
}

export interface OrbRenderer {
  canvas: HTMLCanvasElement;
  draw(frame: OrbFrame): void;
  dispose(): void;
}

/** Hay una sola esfera a la vista: al pasar de un lugar a otro se lleva su lienzo. Compilar otro en pleno viaje lo traba. */
let spare: { orb: OrbRenderer; tone: BrandTone; timer: ReturnType<typeof setTimeout> } | null = null;
const SPARE_MS = 2000;

export function takeOrbRenderer(pixels: number, tone: BrandTone): OrbRenderer | null {
  if (spare) {
    const { orb, tone: drawn, timer } = spare;
    const fits = drawn.hue === tone.hue && drawn.glow === tone.glow && orb.canvas.width >= pixels;
    clearTimeout(timer);
    spare = null;
    if (fits) return orb;
    orb.dispose();
  }
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = pixels;
  return createOrbRenderer(canvas, tone);
}

export function releaseOrbRenderer(orb: OrbRenderer, tone: BrandTone) {
  orb.canvas.remove();
  if (spare) {
    clearTimeout(spare.timer);
    spare.orb.dispose();
  }
  const timer = setTimeout(() => {
    spare = null;
    orb.dispose();
  }, SPARE_MS);
  spare = { orb, tone, timer };
}

function createOrbRenderer(canvas: HTMLCanvasElement, { hue, glow, spread }: BrandTone): OrbRenderer | null {
  const base = createShader(canvas, FRAGMENT);
  if (!base) return null;
  const { gl, at, color } = base;
  color("uDeep", `oklch(0.53 ${0.11 * glow} ${hue + 30 * spread})`);
  color("uBrand", `oklch(0.74 ${0.16 * glow} ${hue})`);
  color("uLime", `oklch(0.93 ${0.16 * glow} ${hue - 40})`);
  color("uLight", `oklch(0.985 ${0.025 * glow} ${hue - 20})`);
  gl.uniform1f(at("uPixel"), (2 * ORB_BLEED) / canvas.width);
  gl.viewport(0, 0, canvas.width, canvas.height);
  const [turn, energy, look] = [at("uTurn"), at("uEnergy"), at("uLook")];

  return {
    canvas,
    draw(frame) {
      gl.uniform1f(turn, frame.turn);
      gl.uniform1f(energy, frame.energy);
      gl.uniform2f(look, frame.look[0], frame.look[1]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose: base.dispose,
  };
}
