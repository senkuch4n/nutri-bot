import { formatPesos } from "../config/site.ts";
import { PATIENT } from "../scripts/slot.ts";

/** Un degradé por persona: dos focos (x, y) y cuánto se corren hacia el cálido y el frío. */
type Palette = readonly [x1: number, y1: number, x2: number, y2: number, warm: number, cool: number];

export interface Person {
  name: string;
  initials: string;
  palette: Palette;
}

/** Datos de muestra. Son personas inventadas. */
export const people = {
  lucia: { name: "Lucía Ferrari", initials: "LF", palette: [20, 20, 80, 90, 54, 66] },
  sofia: { name: PATIENT, initials: "SR", palette: [28, 12, 84, 86, 66, 62] },
  camila: { name: "Camila Bustos", initials: "CB", palette: [40, 6, 92, 70, 80, 75] },
  joaquin: { name: "Joaquín Paz", initials: "JP", palette: [22, 24, 66, 92, 58, 58] },
  lucas: { name: "Lucas Medina", initials: "LM", palette: [30, 4, 62, 80, 84, 104] },
  valeria: { name: "Valeria Sosa", initials: "VS", palette: [30, 4, 62, 80, 84, 104] },
  andres: { name: "Andrés Toledo", initials: "AT", palette: [34, 36, 78, 54, 72, 90] },
  lara: { name: "Lara Méndez", initials: "LM", palette: [8, 14, 96, 62, 46, 70] },
  paula: { name: "Paula Giménez", initials: "PG", palette: [30, 16, 74, 82, 68, 72] },
  nahuel: { name: "Nahuel Ríos", initials: "NR", palette: [10, 32, 90, 56, 52, 96] },
  martin: { name: "Martín Quiroga", initials: "MQ", palette: [12, 30, 72, 58, 50, 100] },
  emilia: { name: "Emilia Vera", initials: "EV", palette: [38, 12, 70, 60, 70, 66] },
  bruno: { name: "Bruno Acosta", initials: "BA", palette: [12, 30, 72, 58, 50, 100] },
  ana: { name: "Ana Ledesma", initials: "AL", palette: [22, 24, 66, 92, 58, 58] },
  florencia: { name: "Florencia Ibáñez", initials: "FI", palette: [24, 8, 82, 64, 80, 88] },
  tomas: { name: "Tomás Aguirre", initials: "TA", palette: [20, 28, 80, 62, 74, 58] },
} as const satisfies Record<string, Person>;

export type PersonId = keyof typeof people;

/** Los importes dentro del panel llevan espacio después del signo, como en el producto. */
export const panelPesos = (amount: number) => formatPesos(amount).replace("$", "$\u00a0");

export const DEPOSIT = panelPesos(10_000);
