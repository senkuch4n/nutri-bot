"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { m, useAnimationFrame, useMotionValue, useReducedMotionConfig, useSpring, useTransform, type MotionValue } from "motion/react";
import { cn } from "@/components/ui";
import { usePanelTheme } from "@/components/shell/panel-theme";
import { ORB_BLEED, releaseOrbRenderer, takeOrbRenderer, type OrbRenderer } from "./orb-shader";
import { brandTone } from "./shader";

/** Lento al subir y al bajar: la esfera cambia de ánimo, no de golpe. */
const MOOD = { stiffness: 40, damping: 14, mass: 1 };
const LOOK = { stiffness: 50, damping: 16, mass: 1 };

export interface OrbMotion {
  /** Radianes recorridos por las manchas de color. */
  turn: MotionValue<number>;
  breath: MotionValue<number>;
  /** `energy`, suavizada. */
  mood: MotionValue<number>;
}

/**
 * Pulso de la esfera. `energy` va de 0 (en reposo) a 1 (pensando). Vive fuera de NumaOrb para que, al pasar de un lugar a
 * otro de la pantalla, siga girando desde donde estaba.
 */
export function useOrbMotion(energy: number): OrbMotion {
  const reduced = useReducedMotionConfig();
  const turn = useMotionValue(0);
  const breath = useMotionValue(1);
  const mood = useSpring(energy, MOOD);
  const beat = useMotionValue(0);

  useEffect(() => mood.set(energy), [energy, mood]);
  useAnimationFrame((_, delta) => {
    if (reduced) return;
    // Tras volver de otra pestaña, delta puede ser enorme: que no salte.
    const seconds = Math.min(delta, 50) / 1000;
    const level = mood.get();
    turn.set(turn.get() + seconds * (0.35 + level * 3.2));
    beat.set(beat.get() + seconds * (1.3 + level * 3.4));
    breath.set(1 + Math.sin(beat.get()) * (0.015 + level * 0.035));
  });
  return { turn, breath, mood };
}

/** Cuánto se corre la luz de la versión CSS hacia el puntero, en px. */
const REACH = 22;
/** Lado mínimo del dibujo: la esfera chica llega agrandada desde el centro de la pantalla y no puede verse borrosa. */
const MIN_PIXELS = 240;

/** Esfera de Numa: un fluido con los colores de la marca adentro de una gota de vidrio. Decorativa. La medida va por
 *  `className`, en `--orb`. Debajo del lienzo hay una versión en CSS: es la que se ve hasta que carga o si no hay WebGL. */
export function NumaOrb({ motion, className, follow = false }: { motion: OrbMotion; className: string; follow?: boolean }) {
  const reduced = useReducedMotionConfig();
  const { theme } = usePanelTheme(); // al cambiar de tema se vuelve a dibujar
  const host = useRef<HTMLSpanElement>(null);
  const renderer = useRef<OrbRenderer | null>(null);
  const deg = (speed: number) => (turn: number) => (turn * speed * 180) / Math.PI;
  const slow = useTransform(motion.turn, deg(0.6));
  const back = useTransform(motion.turn, deg(-0.85));
  const lookX = useSpring(0, LOOK);
  const lookY = useSpring(0, LOOK);
  const x = useTransform(lookX, (v) => v * REACH);
  const y = useTransform(lookY, (v) => v * REACH);

  // La luz de adentro se inclina hacia el puntero, esté donde esté en la pantalla.
  useEffect(() => {
    if (!follow || reduced) return;
    const look = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      lookX.set((e.clientX / window.innerWidth) * 2 - 1);
      lookY.set((e.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener("pointermove", look, { passive: true });
    return () => window.removeEventListener("pointermove", look);
  }, [follow, reduced, lookX, lookY]);

  // Antes de pintar: al cambiar de lugar no se llega a ver la versión CSS.
  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    const side = el.offsetWidth * ORB_BLEED * Math.min(window.devicePixelRatio || 1, 2);
    const tone = brandTone(el);
    const orb = takeOrbRenderer(Math.round(Math.max(side, MIN_PIXELS)), tone);
    if (!orb) return;
    let lost = false;
    const onLost = () => {
      lost = true;
      renderer.current = null;
      delete el.dataset.live;
    };
    orb.canvas.addEventListener("webglcontextlost", onLost);
    orb.draw({ turn: motion.turn.get(), energy: motion.mood.get(), look: [0, 0] });
    el.append(orb.canvas);
    el.dataset.live = "";
    renderer.current = orb;
    return () => {
      orb.canvas.removeEventListener("webglcontextlost", onLost);
      renderer.current = null;
      delete el.dataset.live;
      if (lost) orb.canvas.remove();
      else releaseOrbRenderer(orb, tone);
    };
  }, [motion.turn, motion.mood, theme]);

  useAnimationFrame(() => {
    if (reduced) return;
    renderer.current?.draw({ turn: motion.turn.get(), energy: motion.mood.get(), look: [lookX.get(), -lookY.get()] });
  });

  return (
    <m.span ref={host} aria-hidden className={cn("numa-orb", className)} style={{ scale: motion.breath }}>
      <span className="numa-orb-body">
        <m.span className="absolute inset-0" style={{ x, y }}>
          <m.span className="numa-orb-blob numa-orb-blob--deep" style={{ rotate: slow }} />
          <m.span className="numa-orb-blob numa-orb-blob--lime" style={{ rotate: back }} />
        </m.span>
      </span>
    </m.span>
  );
}
