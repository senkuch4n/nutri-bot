import { ease, progress } from "./math.ts";
import { SCENE } from "./timeline.ts";

/** Los textos que la píldora puede mostrar a la derecha, en el orden del marcado. */
export const LABELS = { time: 0, waiting: 1, paid: 2, plan: 3, amount: 4, status: 5 } as const;

const LABEL_BY_SCENE: readonly number[] = [
  LABELS.time,
  LABELS.paid,
  LABELS.amount,
  LABELS.status,
  LABELS.time,
  LABELS.plan,
  LABELS.plan,
  LABELS.plan,
  LABELS.time,
  LABELS.time,
  LABELS.time,
  LABELS.time,
];

/** Avance del viaje de la píldora entre dos escenas: deja quietas las puntas y llega antes que el texto. */
export const tokenTravel = (travel: number) => ease(progress(travel, 0.04, 0.8));

interface LabelState {
  scene: number;
  travel: number;
  /** Avance de la plata de la seña hacia el turno. */
  money: number;
  flight: number;
}

/** Opacidad de cada texto. Entre dos textos hay un hueco: nunca se leen encimados. */
export function tokenLabels({ scene, travel, money, flight }: LabelState): number[] {
  const labels = Object.values(LABELS).map(() => 0);
  const add = (label: number, amount: number) => (labels[label] = (labels[label] ?? 0) + amount);
  const here = LABEL_BY_SCENE[scene]!;
  const next = LABEL_BY_SCENE[scene + 1] ?? here;
  if (scene === SCENE.deposit && !travel) {
    add(LABELS.waiting, 1 - progress(money, 0.62, 0.8));
    add(LABELS.paid, progress(money, 0.86, 1));
    return labels;
  }
  const e = tokenTravel(travel);
  if (here === next) {
    add(here, 1);
    return labels;
  }
  const leaving = 1 - progress(e, 0.12, 0.34);
  const arriving = progress(e, 0.6, 0.8);
  if (scene === SCENE.hero) {
    add(LABELS.time, leaving * progress(flight, 0.4, 0.62));
    add(LABELS.waiting, arriving);
  } else {
    add(here, leaving);
    add(next, arriving);
  }
  return labels;
}

/** Al achicarse hasta ser un avatar, la píldora suelta primero el texto y después el nombre. */
export const compactLabel = (width: number) => progress(width, 440, 530);
export const compactName = (width: number) => progress(width, 340, 420);
