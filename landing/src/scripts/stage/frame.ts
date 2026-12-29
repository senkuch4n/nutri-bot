import type { FilmPosition } from "../timeline.ts";
import type { Pose, PoseSet, TrackName } from "../poses/types.ts";
import type { Appointment } from "../slot.ts";
import type { Measures, Refs } from "./refs.ts";

/** Cómo se ve la escena en esta pantalla. */
export interface View {
  /** Escala de las distancias de diseño. */
  unit: number;
  mobile: boolean;
  /** Tamaño de la ventana, en px. */
  width: number;
  height: number;
  poses: PoseSet;
}

export interface HeroState {
  flight: number;
  chat: number;
  shift: number;
  bounce: number;
}

/** Todo lo que un pintor necesita para dibujar un cuadro. */
export interface Frame {
  refs: Refs;
  measures: Measures;
  view: View;
  position: FilmPosition;
  /** Escena de la que se sale, 0..10. */
  scene: number;
  /** Avance hacia la siguiente. */
  travel: number;
  /** Quieta en una escena. */
  resting: boolean;
  poses: Record<TrackName, Pose | null>;
  hero: HeroState;
  appointment: Appointment;
}

/** Avance dentro de la escena `scene`: 0 antes de llegar, 1 después de irse. */
export function heldAt({ position }: Frame, scene: number): number {
  if (position.scene < scene) return 0;
  return position.scene > scene ? 1 : position.hold;
}

export function isNear({ position }: Frame, scene: number): boolean {
  return position.scene > scene - 1 && position.scene < scene + 1;
}

export function show(el: HTMLElement, opacity: number): void {
  el.style.opacity = `${opacity}`;
  el.style.visibility = opacity > 0.01 ? "inherit" : "hidden";
}
