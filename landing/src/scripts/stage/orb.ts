/** La esfera del Asistente: el mismo dibujo del producto, en WebGL. */
import { themeById, type Theme, type ThemeId } from "../../data/themes.ts";
import { currentTheme } from "../theme.ts";

const VERTEX = "attribute vec2 a;varying vec2 v;void main(){v=a;gl_Position=vec4(a,0.,1.);}";

const FRAGMENT = `
precision highp float;
varying vec2 v;
uniform float uTurn,uEnergy,uPixel;
uniform vec3 uDeep,uBrand,uLime,uLight;
float grain(vec2 p){
  return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);
}
void main(){
  vec2 uv=v*1.3;
  float angle=atan(uv.y,uv.x);
  float wave=sin(angle*2.+uTurn*.9)*.6+sin(angle*3.-uTurn*1.3)*.4;
  float radius=1.+wave*(.012+uEnergy*.05);
  float r=length(uv)/radius;
  float alpha=1.-smoothstep(1.-uPixel*1.5,1.,r);
  if(alpha<=0.){
    gl_FragColor=vec4(0.);
    return;
  }
  float z=sqrt(max(0.,1.-r*r));
  vec2 bent=uv*(.72+.4*r*r);
  float t=uTurn*.55;
  vec2 p=bent*1.15;
  for(int i=1;i<5;i++){
    float n=float(i);
    p.x+=.5/n*sin(n*1.55*p.y+t+n*1.7);
    p.y+=.5/n*cos(n*1.35*p.x-t*.8+n*.9);
  }
  float body=.5+.5*sin(p.x*1.5-p.y*.9+t*.4);
  float fold=.5+.5*sin(p.x*1.1+p.y*2.3-t*.5);
  vec3 color=mix(uDeep,uBrand,smoothstep(0.,.55,body));
  color=mix(color,uLime,smoothstep(.5,1.,body)*.85);
  color=mix(color,uLight,pow(fold,3.5)*(.78+uEnergy*.25));
  color=mix(color,uDeep,pow(1.-fold,6.)*.3);
  vec2 lamp=vec2(-.36,.46);
  color=mix(color,uDeep*.85,smoothstep(.75,1.5,length(uv-lamp))*.45);
  color=mix(color,uLight,exp(-dot(uv-lamp,uv-lamp)*6.)*.5);
  float rim=pow(1.-z,3.);
  color=mix(color,mix(uLime,uLight,.65),rim*(.42+.4*smoothstep(-.4,.9,uv.y-uv.x*.4)));
  color+=(grain(gl_FragCoord.xy)-.5)*.05;
  gl_FragColor=vec4(clamp(color,0.,1.)*alpha,alpha);
}
`;

type Rgb = [number, number, number];

/** Color de CSS (oklch incluido) a rojo, verde y azul de 0 a 1. */
function toRgb(css: string): Rgb {
  const probe = document.createElement("canvas");
  probe.width = probe.height = 1;
  const context = probe.getContext("2d");
  if (!context) return [0, 0, 0];
  context.fillStyle = css;
  context.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0] = context.getImageData(0, 0, 1, 1).data;
  return [r / 255, g / 255, b / 255];
}

/** Los tonos de la esfera del producto, con el tema. */
const tones = ({ hue, glow, spread }: Theme): Record<string, string> => ({
  uDeep: `oklch(0.53 ${0.11 * glow} ${hue + 30 * spread})`,
  uBrand: `oklch(0.74 ${0.16 * glow} ${hue})`,
  uLime: `oklch(0.93 ${0.16 * glow} ${hue - 40})`,
  uLight: `oklch(0.985 ${0.025 * glow} ${hue - 20})`,
});

export type DrawOrb = (turn: number, energy: number) => void;

/** Null si el navegador no puede: en ese caso queda visible la esfera hecha con CSS. */
export function createOrb(canvas: HTMLCanvasElement): DrawOrb | null {
  const gl = canvas.getContext("webgl", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    powerPreference: "low-power",
    // Solo se dibuja cuando hay scroll: el último cuadro tiene que quedar.
    preserveDrawingBuffer: true,
  });
  if (!gl) return null;

  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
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

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "a");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

  const uniform = (name: string) => gl.getUniformLocation(program, name);
  gl.uniform1f(uniform("uPixel"), 2.6 / canvas.width);
  gl.viewport(0, 0, canvas.width, canvas.height);

  const turnAt = uniform("uTurn");
  const energyAt = uniform("uEnergy");
  let tinted: ThemeId | null = null;
  return (turn, energy) => {
    if (tinted !== currentTheme()) {
      tinted = currentTheme();
      for (const [name, css] of Object.entries(tones(themeById(tinted)))) gl.uniform3f(uniform(name), ...toRgb(css));
    }
    gl.uniform1f(turnAt, turn);
    gl.uniform1f(energyAt, energy);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}
