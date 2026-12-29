/** La esfera del Asistente: el mismo dibujo del producto, en WebGL. */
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

// Los tonos de la marca (matiz 158), con los valores de la esfera del producto.
const COLORS = {
  uDeep: [0, 0.4994, 0.4689],
  uBrand: [0.1867, 0.7855, 0.5136],
  uLime: [0.8728, 0.9652, 0.4437],
  uLight: [0.9498, 0.9981, 0.9342],
} as const;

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
  for (const [name, [r, g, b]] of Object.entries(COLORS)) gl.uniform3f(uniform(name), r, g, b);
  gl.uniform1f(uniform("uPixel"), 2.6 / canvas.width);
  gl.viewport(0, 0, canvas.width, canvas.height);

  const turnAt = uniform("uTurn");
  const energyAt = uniform("uEnergy");
  return (turn, energy) => {
    gl.uniform1f(turnAt, turn);
    gl.uniform1f(energyAt, energy);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}
