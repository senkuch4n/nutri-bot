"use client";

import { useEffect, useRef } from "react";
import { m, useAnimationFrame, useReducedMotionConfig, useSpring, useTransform } from "motion/react";
import { usePanelTheme } from "@/components/shell/panel-theme";
import type { OrbMotion } from "./numa-orb";
import { brandTone, createShader } from "./shader";

/** Es todo desenfoque: con pocos píxeles alcanza, y agrandado no se nota. */
const WIDTH = 384;
const HEIGHT = 240;
const LEAN = { stiffness: 24, damping: 14, mass: 1 };

const FRAGMENT = `
precision highp float;
varying vec2 v;
uniform float uTurn, uEnergy, uLean;
uniform vec3 uLime, uMint, uAqua;

void main() {
  float t = uTurn * 0.3;
  // Un horizonte curvo, como el borde de una esfera enorme que asoma desde abajo.
  vec2 q = vec2(v.x - uLean * 0.12, v.y + 2.35);
  float arc = length(q * vec2(0.62, 1.0));
  float angle = atan(q.x * 0.62, q.y);

  // La misma seda de la esfera, tendida a lo largo del arco: cada pasada la tuerce un poco más.
  vec2 p = vec2(angle * 2.1, arc * 1.15);
  for (int i = 1; i < 5; i++) {
    float n = float(i);
    p.x += 0.34 / n * sin(n * 1.7 * p.y + t + n * 1.9);
    p.y += 0.26 / n * cos(n * 1.5 * p.x - t * 0.8 + n * 0.8);
  }
  float hue = 0.5 + 0.5 * sin(p.x * 1.9 + p.y * 0.8 + t * 0.35 - 1.1);
  float fold = 0.5 + 0.5 * sin(p.y * 5.2 + p.x * 1.6 - t * 0.7);

  vec3 color = mix(uLime, uMint, smoothstep(0.0, 0.55, hue));
  color = mix(color, uAqua, smoothstep(0.5, 1.0, hue));
  color = mix(color, vec3(1.0), pow(fold, 3.0) * 0.42);

  // Se apaga hacia arriba; crece un poco donde está el puntero y cuando la esfera se activa.
  float crest = 2.52 + uEnergy * 0.14 + 0.1 * exp(-3.0 * (v.x - uLean) * (v.x - uLean)) + 0.12 * (fold - 0.5);
  float light = 1.0 - smoothstep(1.22, crest, arc);
  float alpha = light * light * (0.4 + 0.6 * light) + light * 0.12;
  alpha = clamp(alpha * 1.05, 0.0, 1.0);
  gl_FragColor = vec4(color * alpha, alpha);
}`;

/** Luz de fondo de la apertura. Sube desde abajo, se inclina hacia el puntero y crece con el ánimo de la esfera. Sin WebGL
 *  queda el degradado de `.ai-aurora`. Con `off` se apaga y deja de dibujarse. */
export function Aurora({ motion, off }: { motion: OrbMotion; off: boolean }) {
  const reduced = useReducedMotionConfig();
  const { theme } = usePanelTheme(); // al cambiar de tema se vuelve a dibujar
  const host = useRef<HTMLSpanElement>(null);
  const draw = useRef<(() => void) | null>(null);
  const lean = useSpring(0, LEAN);
  const opacity = useTransform(motion.mood, [0, 1], [0.9, 1]);

  useEffect(() => {
    if (reduced) return;
    const look = (e: PointerEvent) => {
      if (e.pointerType === "mouse") lean.set((e.clientX / window.innerWidth) * 2 - 1);
    };
    window.addEventListener("pointermove", look, { passive: true });
    return () => window.removeEventListener("pointermove", look);
  }, [reduced, lean]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const shader = createShader(canvas, FRAGMENT);
    if (!shader) return;
    const { gl, at, color } = shader;
    const { hue, glow } = brandTone(el);
    color("uLime", `oklch(0.92 ${0.105 * glow} ${hue - 34})`);
    color("uMint", `oklch(0.86 ${0.115 * glow} ${hue - 6})`);
    color("uAqua", `oklch(0.87 ${0.09 * glow} ${hue + 15})`);
    gl.viewport(0, 0, WIDTH, HEIGHT);
    const [turn, energy, side] = [at("uTurn"), at("uEnergy"), at("uLean")];
    const paint = () => {
      gl.uniform1f(turn, motion.turn.get());
      gl.uniform1f(energy, motion.mood.get());
      gl.uniform1f(side, lean.get());
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const lost = () => {
      draw.current = null;
      delete el.dataset.live;
    };
    canvas.addEventListener("webglcontextlost", lost);
    paint();
    el.append(canvas);
    el.dataset.live = "";
    draw.current = paint;
    return () => {
      canvas.removeEventListener("webglcontextlost", lost);
      lost();
      canvas.remove();
      shader.dispose();
    };
  }, [motion.turn, motion.mood, lean, theme]);

  // Cuadro por medio: es tan lenta que no se nota, y gasta la mitad.
  const skip = useRef(false);
  useAnimationFrame(() => {
    if (reduced || off) return;
    skip.current = !skip.current;
    if (!skip.current) draw.current?.();
  });

  return (
    <span aria-hidden data-off={off || undefined} className="ai-aurora">
      <m.span ref={host} className="ai-aurora-light" style={{ opacity }} />
    </span>
  );
}
