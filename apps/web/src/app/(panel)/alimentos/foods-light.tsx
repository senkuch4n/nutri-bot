"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { animateSingleValue, cancelFrame, frame, motionValue, useReducedMotionConfig } from "motion/react";
import { springs } from "@/lib/motion";
import { LIGHTS, NARROW, SHEET_VARS, lightTarget } from "./foods-lights";

/** La luz se corre despacio y el pliegue acompaña a lo que se abrió. Los umbrales son finos: los tonos van de 0 a 1. */
const DRIFT = { ...springs.standard, visualDuration: 0.7, restDelta: 0.002, restSpeed: 0.02 };
const FOLD = { ...springs.standard, visualDuration: 0.45, restDelta: 0.0005, restSpeed: 0.005 };

const LEAF_AT = LIGHTS.length;
const FOLD_AT = LEAF_AT + SHEET_VARS.length;
const LIFT_AT = FOLD_AT + SHEET_VARS.length;

/** Las propiedades con las que arranca una lámina, para los dos anchos: el CSS elige, sin esperar a que cargue nada. */
function startVars(light: number, open: boolean, from: number): CSSProperties {
  const [wide, narrow] = [lightTarget(light, false), lightTarget(light, true)];
  return Object.fromEntries([
    ["--lift", wide[LIFT_AT]],
    ["--open", open ? 1 : 0],
    ...SHEET_VARS.flatMap((name, i) => [
      [`--wide-${name}`, wide[from + i]],
      [`--narrow-${name}`, narrow[from + i]],
    ]),
  ]);
}

/**
 * La superficie de Alimentos: una sola, con la hoja y el pliegue del logo. El estante elegido decide su tono y dónde está la luz; al
 * entrar a un grupo se pliega hasta ser su encabezado (alimentos.css). Solo cambian opacidades, transforms y un recorte.
 */
export function FoodsLight({ light, open }: { light: number; open: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const [first] = useState({ light, open });
  const [moving] = useState(() => ({
    light: lightTarget(first.light, false).map((v) => motionValue(v)),
    open: motionValue(first.open ? 1 : 0),
  }));
  const reduced = useReducedMotionConfig() ?? false;
  /** La luz que ya se ve; null antes de la primera. */
  const shown = useRef<number | null>(null);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const tones = [...el.querySelectorAll<HTMLElement>("[data-tone-layer]")];
    const [fold, leaf] = [...el.querySelectorAll<SVGElement>(".foods-sheet")];
    const paint = () => {
      const now = moving.light.map((v) => v.get());
      const weights = now.slice(0, LEAF_AT).map((w) => Math.max(0, w));
      const sum = weights.reduce((a, b) => a + b, 0) || 1;
      tones.forEach((tone, i) => (tone.style.opacity = String(weights[i]! / sum)));
      const open = String(moving.open.get());
      el.style.setProperty("--open", open);
      for (const [sheet, from] of [[leaf, LEAF_AT], [fold, FOLD_AT]] as const) {
        SHEET_VARS.forEach((name, i) => sheet?.style.setProperty(`--${name}`, String(now[from + i])));
        sheet?.style.setProperty("--lift", String(now[LIFT_AT]));
        sheet?.style.setProperty("--open", open);
      }
    };
    // Todo lo que cambió en un cuadro se escribe una sola vez.
    const stops = [...moving.light, moving.open].map((v) => v.on("change", () => frame.render(paint)));
    return () => {
      for (const stop of stops) stop();
      cancelFrame(paint);
    };
  }, [moving]);

  useLayoutEffect(() => {
    const narrow = window.matchMedia(NARROW);
    const aim = (still: boolean) => {
      const to = lightTarget(light, narrow.matches);
      moving.light.forEach((v, i) => {
        if (still) v.jump(to[i]!);
        else animateSingleValue(v, to[i]!, DRIFT);
      });
    };
    const before = shown.current;
    shown.current = light;
    aim(before === null || reduced);
    if (reduced && before !== null && before !== light) {
      root.current?.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 150, easing: "cubic-bezier(0.25, 1, 0.5, 1)" });
    }
    const onChange = () => aim(reduced);
    narrow.addEventListener("change", onChange);
    return () => narrow.removeEventListener("change", onChange);
  }, [light, moving, reduced]);

  useLayoutEffect(() => {
    const to = open ? 1 : 0;
    if (reduced) moving.open.jump(to);
    else if (moving.open.get() !== to || moving.open.isAnimating()) animateSingleValue(moving.open, to, FOLD);
  }, [open, moving, reduced]);

  useEffect(
    () => () => {
      for (const v of [...moving.light, moving.open]) v.stop();
    },
    [moving],
  );

  return (
    <div
      ref={root}
      aria-hidden
      className="foods-light"
      style={{ "--open": first.open ? 1 : 0 } as CSSProperties}
    >
      {LIGHTS.map(({ base }, i) => (
        <i key={base} data-tone-layer style={{ background: base, opacity: i === first.light ? 1 : 0 }} />
      ))}
      <FoldSheet style={startVars(first.light, first.open, FOLD_AT)} />
      <LeafSheet style={startVars(first.light, first.open, LEAF_AT)} />
    </div>
  );
}

// ── Las dos láminas ──────────────────────────────────────────────────────────────────────────────────────────────────
// La hoja y el pliegue del logo, tan cerca que solo se ve un borde. Son luz y sombra sin color propio: toman el tono de cada estante.

const LEAF =
  "M176,1090 C120,960 300,560 640,330 C790,228 930,150 1010,116 C1064,94 1096,124 1090,180 C1072,420 1010,720 800,930 C620,1106 330,1160 226,1136 C196,1128 186,1114 176,1090Z";
const FOLDED =
  "M600,60 C850,60 1010,300 1010,610 C1010,900 830,1140 600,1140 C370,1140 190,900 190,610 C190,300 350,60 600,60Z";

const WHITE = "oklch(0.985 0.018 var(--brand-hue))";
const INK = "oklch(0.27 0.06 var(--brand-hue))";
const CAST = "oklch(0.38 0.09 var(--brand-hue))";
const LIT = "oklch(0.955 0.045 var(--brand-hue))";
const MID = "oklch(0.84 0.1 var(--brand-hue))";

type Point = readonly [x: number, y: number];
function Gradient({ id, from, to, stops }: { id: string; from: Point; to: Point; stops: readonly (readonly [at: number, color: string, alpha: number])[] }) {
  return (
    <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]}>
      {stops.map(([at, stopColor, stopOpacity]) => (
        <stop key={at} offset={at} style={{ stopColor, stopOpacity }} />
      ))}
    </linearGradient>
  );
}

function Blur({ id, by }: { id: string; by: number }) {
  return (
    <filter id={id} x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation={by} />
    </filter>
  );
}

/** La sombra cae solo afuera de la lámina: lo que se ve a través queda limpio. */
function Outside({ id, d }: { id: string; d: string }) {
  return (
    <mask id={id} maskUnits="userSpaceOnUse" x="-200" y="-200" width="1600" height="1600">
      <rect x="-200" y="-200" width="1600" height="1600" fill="#fff" />
      <path d={d} fill="#000" />
    </mask>
  );
}

function FoldSheet({ style }: { style: CSSProperties }) {
  return (
    <svg className="foods-sheet" viewBox="0 0 1200 1200" focusable="false" style={style}>
      <defs>
        <Gradient id="foods-fold-fill" from={[300, 200]} to={[960, 1000]} stops={[[0, LIT, 0.42], [0.4, MID, 0.14], [0.62, INK, 0], [1, INK, 0.45]]} />
        <Gradient id="foods-fold-edge" from={[300, 200]} to={[960, 1000]} stops={[[0, WHITE, 0.9], [0.6, WHITE, 0.1], [1, WHITE, 0.35]]} />
        <Blur id="foods-fold-blur" by={34} />
        <Outside id="foods-fold-out" d={FOLDED} />
        <clipPath id="foods-fold-in">
          <path d={FOLDED} />
        </clipPath>
      </defs>
      <g mask="url(#foods-fold-out)">
        <path d={FOLDED} style={{ fill: CAST }} opacity="0.26" transform="translate(-14 26)" filter="url(#foods-fold-blur)" />
      </g>
      <g clipPath="url(#foods-fold-in)">
        <path d={FOLDED} fill="url(#foods-fold-fill)" />
        <path d={FOLDED} fill="none" stroke="url(#foods-fold-edge)" strokeWidth="3" />
      </g>
    </svg>
  );
}

function LeafSheet({ style }: { style: CSSProperties }) {
  return (
    <svg className="foods-sheet" viewBox="0 0 1200 1200" focusable="false" style={style}>
      <defs>
        <Gradient id="foods-leaf-fill" from={[430, 440]} to={[860, 900]} stops={[[0, LIT, 0.94], [0.26, LIT, 0.62], [0.55, MID, 0.3], [1, MID, 0.04]]} />
        <Gradient id="foods-leaf-edge" from={[160, 1140]} to={[1060, 90]} stops={[[0, WHITE, 0], [0.35, WHITE, 1], [1, WHITE, 0.5]]} />
        <Blur id="foods-leaf-blur" by={40} />
        <Blur id="foods-leaf-glow" by={12} />
        <Outside id="foods-leaf-out" d={LEAF} />
        <clipPath id="foods-leaf-in">
          <path d={LEAF} />
        </clipPath>
      </defs>
      <g mask="url(#foods-leaf-out)">
        <path d={LEAF} style={{ fill: CAST }} opacity="0.5" transform="translate(-20 10)" filter="url(#foods-leaf-blur)" />
      </g>
      <g clipPath="url(#foods-leaf-in)">
        <path d={LEAF} fill="url(#foods-leaf-fill)" />
        <path d={LEAF} fill="none" stroke="url(#foods-leaf-edge)" strokeWidth="26" opacity="0.5" filter="url(#foods-leaf-glow)" />
        <path d={LEAF} fill="none" stroke="url(#foods-leaf-edge)" strokeWidth="3" />
      </g>
    </svg>
  );
}
