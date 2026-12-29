const VERTEX = `
attribute vec2 a;
varying vec2 v;
void main() { v = a; gl_Position = vec4(a, 0.0, 1.0); }`;

/** Color de CSS (oklch incluido) a rojo, verde y azul de 0 a 1. */
function toRgb(css: string): [number, number, number] {
  const probe = document.createElement("canvas");
  probe.width = probe.height = 1;
  const ctx = probe.getContext("2d");
  if (!ctx) return [0, 0, 0];
  ctx.fillStyle = css;
  ctx.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0] = ctx.getImageData(0, 0, 1, 1).data;
  return [r / 255, g / 255, b / 255];
}

/** Prepara `fragment` para dibujar en todo el lienzo (`v` va de -1 a 1). null si el navegador no puede. */
export function createShader(canvas: HTMLCanvasElement, fragment: string) {
  const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
  if (!gl) return null;
  const program = gl.createProgram();
  if (!program) return null;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  // Un solo triángulo que cubre todo el lienzo.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "a");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const at = (name: string) => gl.getUniformLocation(program, name);
  return {
    gl,
    at,
    color: (name: string, css: string) => gl.uniform3fv(at(name), toRgb(css)),
    dispose: () => gl.getExtension("WEBGL_lose_context")?.loseContext(),
  };
}

/** Tono e intensidad del tema del panel, para los colores que van a un canvas. */
export interface BrandTone {
  hue: number;
  glow: number;
  /** Cuánto se abren los tonos vecinos. */
  spread: number;
}

export function brandTone(el: Element): BrandTone {
  const style = getComputedStyle(el);
  const read = (name: string, fallback: number) => {
    const value = parseFloat(style.getPropertyValue(name));
    return Number.isNaN(value) ? fallback : value;
  };
  return { hue: read("--brand-hue", 158), glow: read("--brand-glow", 1), spread: read("--brand-spread", 1) };
}
