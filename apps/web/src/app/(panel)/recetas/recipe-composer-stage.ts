"use client";

import { createContext, useMemo, useSyncExternalStore } from "react";
import { animateSingleValue, motionValue, type MotionValue } from "motion/react";
import {
  POSE_KEYS,
  composerPose,
  isSheet,
  type ButtonBox,
  type ComposerPose,
  type ComposerSizes,
  type ComposerStep,
  type ComposerView,
  type PoseKey,
} from "./recipe-composer-frame";

/** Lo que va de 0 a 1 no descansa a la misma distancia que lo que se mide en píxeles. */
const SHARES = new Set<PoseKey>(["ink", "on", "card", "side", "dim", "seen", "nk"]);

/** Con lo que tarda cada cosa. Sin rebote: nada de esto lo soltó una mano. */
export const PACE = { open: 0.36, grow: 0.36, shrink: 0.3, close: 0.3, fit: 0.26 } as const;
/** Lo que tarda en volver al botón: recién ahí cambia la dirección. */
export const CLOSE_MS = 420;

/** La pantalla ahora. */
export const viewNow = (keyboard = 0): ComposerView => {
  const { innerWidth: width, innerHeight: height } = window;
  return { width, height, phone: isSheet({ width, height }), keyboard };
};
const onResize = (change: () => void) => {
  window.addEventListener("resize", change);
  return () => window.removeEventListener("resize", change);
};
/** La pantalla, al día: girar el celular o achicar la ventana cambia de forma al modal sin volver a montar lo escrito. */
export function useComposerView(): ComposerView {
  const size = useSyncExternalStore(
    onResize,
    () => `${window.innerWidth} ${window.innerHeight}`,
    () => "1440 900",
  );
  return useMemo(() => {
    const [width = 0, height = 0] = size.split(" ").map(Number);
    return { width, height, phone: isSheet({ width, height }), keyboard: 0 };
  }, [size]);
}

/**
 * El modal en movimiento: un resorte para todos sus bordes, que sale siempre de lo que se ve, con su velocidad. El diálogo dice cuándo
 * nace y cuándo se va (recipe-modal.tsx) y el formulario, qué hay adentro y cuánto mide (recipe-composer.tsx).
 */
export function createComposerStage() {
  let step: ComposerStep = "card";
  /** A dónde vuelve si se lo reabre mientras se iba. */
  let inside: ComposerStep = "card";
  let view: ComposerView = { width: 1440, height: 900, phone: false, keyboard: 0 };
  let button: ButtonBox | null = null;
  let sizes: ComposerSizes = { name: 38, pill: 114, list: 0, side: 0 };
  let reduced = false;
  let held = false;
  let run = 0;
  const first = composerPose(step, view, sizes, null);
  const pose = Object.fromEntries(POSE_KEYS.map((key) => [key, motionValue(first[key])])) as Record<PoseKey, MotionValue<number>>;

  function jump(goal: ComposerPose) {
    run += 1;
    for (const key of POSE_KEYS) pose[key].jump(goal[key]);
  }
  function go(goal: ComposerPose, visualDuration: number, onRest?: () => void, flick = 0) {
    if (reduced) {
      jump(goal);
      onRest?.();
      return;
    }
    const mine = ++run;
    const coarse = onRest !== undefined;
    const moves = POSE_KEYS.filter((key) => pose[key].get() !== goal[key] || pose[key].isAnimating()).map((key) => {
      const share = SHARES.has(key);
      return animateSingleValue(pose[key], goal[key], {
        type: "spring",
        bounce: 0,
        visualDuration,
        // Con la velocidad del dedo que la soltó.
        ...(key === "y" && flick ? { velocity: flick } : null),
        restDelta: share ? 0.001 : coarse ? 0.8 : 0.1,
        restSpeed: share ? 0.05 : coarse ? 40 : 2,
      });
    });
    if (onRest) void Promise.all(moves.map((move) => new Promise<void>((done) => void (move ? move.then(() => done()) : done())))).then(() => mine === run && onRest());
  }
  /** Con la pregunta sola, lo de atrás queda acomodado como estaba: se lo tapa, no se lo aplasta. */
  const goal = () => {
    // La hoja se va hacia abajo como está.
    if (view.phone && step === "button") return { ...composerPose(inside, view, sizes, null), y: view.height, dim: 0, ih: pose.ih.get(), ft: pose.ft.get() };
    const next = composerPose(step, view, sizes, button);
    return step === "full" ? next : { ...next, ih: pose.ih.get(), ft: pose.ft.get() };
  };
  /** Lo que se descubre no se estira: alto, nombre y márgenes van directo a su lugar. */
  function fit() {
    const next = composerPose("full", view, sizes, null);
    for (const key of ["ih", "ft", "pad", "ny", "nk"] as const) pose[key].jump(next[key]);
  }
  /** Con movimiento reducido solo aparece y desaparece. */
  function fade(to: 0 | 1, onRest?: () => void) {
    const mine = ++run;
    const tween = { type: "tween", duration: 0.15 } as const;
    animateSingleValue(pose.dim, to * composerPose(inside, view, sizes, null).dim, tween);
    animateSingleValue(pose.seen, to, { ...tween, onComplete: () => mine === run && onRest?.() });
  }
  function settle(pace: number = PACE.fit) {
    if (!held && step !== "button") go(goal(), pace);
  }

  return {
    pose,
    get reduced() {
      return reduced;
    },
    setReduced(next: boolean) {
      reduced = next;
    },
    resize(next: ComposerView) {
      const turned = next.width !== view.width || next.phone !== view.phone;
      view = next;
      if (step === "button") return;
      if (turned) jump(goal());
      else settle();
    },
    /** Nace del botón. Si todavía se estaba yendo, vuelve desde donde está. */
    open(from: ButtonBox | null, next: ComposerView, resumed: boolean, first: "card" | "full" = "card") {
      view = next;
      button = from;
      if (!resumed) {
        inside = first;
        held = false;
        sizes = { ...sizes, name: 38, list: 0 };
      }
      if (reduced) {
        step = inside;
        jump({ ...goal(), dim: resumed ? pose.dim.get() : 0, seen: resumed ? pose.seen.get() : 0 });
        fade(1);
        return;
      }
      if (!resumed) {
        step = "button";
        jump(goal());
        // Con el lado blanco desde el principio, lo de adentro ya se acomoda con las medidas que va a tener.
        if (first === "full") fit();
      }
      const mine = run;
      const start = () => {
        if (mine !== run) return;
        step = inside;
        if (!resumed && first === "full") fit();
        go(goal(), PACE.open);
      };
      // El primer cuadro monta el formulario y tarda: el movimiento empieza después, y no se saltea nada.
      if (resumed) start();
      else requestAnimationFrame(() => requestAnimationFrame(start));
    },
    /** `pulled`: cuánto la había bajado el dedo, y con qué velocidad la soltó. */
    close(to: ButtonBox | null, onRest: () => void, pulled = { by: 0, velocity: 0 }) {
      pose.y.jump(pose.y.get() + pulled.by);
      button = to;
      step = "button";
      held = false;
      if (reduced) fade(0, onRest);
      else go(goal(), PACE.close, onRest, pulled.velocity);
    },
    /** Con la pregunta sola o con el lado blanco afuera. */
    show(next: "card" | "full") {
      held = false;
      if (inside === next) return settle();
      inside = next;
      if (step === "button") return;
      step = next;
      // Lo de adentro ya se acomoda con el alto que va a tener: al crecer se lo descubre, no se lo estira.
      if (next === "full") pose.ih.jump(goal().ih);
      go(goal(), next === "full" ? PACE.grow : PACE.shrink);
    },
    /** Quieto mientras se lee lo que se acaba de elegir. Lo que sigue lo suelta. */
    hold() {
      held = true;
    },
    measure(next: Partial<ComposerSizes>) {
      const now = { ...sizes, ...next };
      if (POSE_SIZES.every((key) => Math.abs(now[key] - sizes[key]) < 0.5)) return;
      sizes = now;
      if (held && next.list !== undefined && !reduced) animateSingleValue(pose.fh, goal().fh, { type: "spring", bounce: 0, visualDuration: 0.1 });
      settle();
    },
  };
}
const POSE_SIZES = ["name", "pill", "list", "side"] as const;

export type ComposerStage = ReturnType<typeof createComposerStage>;
export const ComposerStageContext = createContext<ComposerStage | null>(null);
