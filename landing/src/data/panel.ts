import type { IconName } from "./icons.ts";
import { panelPesos, type PersonId } from "./people.ts";

export type Section = "Calendario" | "Pagos";

interface NavItem {
  icon: IconName;
  label: string;
  badge?: string;
}

export const navigation: { title?: string; items: NavItem[] }[] = [
  {
    items: [
      { icon: "home", label: "Inicio" },
      { icon: "calendar", label: "Calendario" },
      { icon: "list", label: "Turnos" },
      { icon: "users", label: "Pacientes" },
      { icon: "inbox", label: "Mensajes", badge: "2" },
      { icon: "sparkle", label: "Asistente" },
    ],
  },
  {
    title: "Consultorio",
    items: [
      { icon: "tag", label: "Servicios" },
      { icon: "clock", label: "Disponibilidad" },
      { icon: "wallet", label: "Pagos" },
      { icon: "megaphone", label: "Avisos" },
    ],
  },
  {
    title: "Nutrición",
    items: [
      { icon: "apple", label: "Alimentos" },
      { icon: "chef", label: "Recetas" },
      { icon: "files", label: "Plantillas" },
    ],
  },
];

interface Payment {
  person: PersonId;
  detail: string;
  amount: string;
  /** Se cobró sola, con Mercado Pago. */
  automatic?: boolean;
  /** La fila donde aterriza la píldora. */
  target?: boolean;
}

export const payments = {
  collected: { before: panelPesos(88_000), after: panelPesos(98_000), expected: panelPesos(161_000) },
  pending: { total: panelPesos(63_000), detail: "2 turnos" },
  comparison: { title: "Contra el 2 de enero", value: `${panelPesos(12_000)} más` },
  /** Alto de lo esperado y, dentro, de lo cobrado, en porcentaje. */
  months: [
    { label: "Sep", expected: 70, collected: 83 },
    { label: "Oct", expected: 80, collected: 92 },
    { label: "Nov", expected: 90, collected: 90 },
    { label: "Dic", expected: 70, collected: 94 },
    { label: "Ene", expected: 103, collected: 89 },
    { label: "Feb", expected: 41, collected: 61, current: true },
  ],
  awaiting: { person: "florencia", detail: `Seña ${panelPesos(10_000)} de ${panelPesos(38_000)} · Mañana, 12:00`, due: "Vence en 12:41" },
  toCollect: [
    { person: "lara", detail: "Hoy, 16:30 · Control", amount: panelPesos(25_000) },
    { person: "andres", detail: "Hoy, 15:00 · Primera consulta", amount: panelPesos(38_000) },
  ] satisfies Payment[] as Payment[],
  history: [
    {
      day: "Hoy",
      total: panelPesos(35_000),
      rows: [
        { person: "sofia", detail: "Control", amount: panelPesos(10_000), automatic: true, target: true },
        { person: "valeria", detail: "Control", amount: panelPesos(25_000) },
      ],
    },
    {
      day: "Ayer",
      total: panelPesos(63_000),
      rows: [
        { person: "camila", detail: "Control", amount: panelPesos(25_000), automatic: true },
        { person: "joaquin", detail: "Primera consulta", amount: panelPesos(38_000) },
      ],
    },
  ] satisfies { day: string; total: string; rows: Payment[] }[] as { day: string; total: string; rows: Payment[] }[],
} as const;

export const directory = {
  stats: [
    { label: "Total", value: 21, highlighted: true },
    { label: "En proceso", value: 17 },
    { label: "De baja", value: 4 },
    { label: "Por completar", value: 2 },
    { label: "Archivados", value: 3 },
  ],
  patients: [
    { person: "martin", next: "Jueves 4 de febrero, 10:00", phone: "11 5555-0187", active: true },
    { person: "nahuel", next: "Mañana, 12:00", phone: "11 5555-0164", active: true },
    { person: "paula", next: "Mañana, 9:30", phone: "11 5555-0119", active: true },
    { person: "sofia", next: null, phone: "11 5555-0142", active: true },
    { person: "tomas", next: "Sin turno · Última consulta hace 4 meses", phone: "11 5555-0133", active: false },
    { person: "valeria", next: "Hoy, 10:30", phone: "11 5555-0176", active: true },
    { person: "camila", next: "Viernes 5 de febrero, 10:00", phone: "11 5555-0158", active: true },
    { person: "joaquin", next: "Viernes 5 de febrero, 11:30", phone: "11 5555-0121", active: true },
  ] satisfies DirectoryRow[] as DirectoryRow[],
};

interface DirectoryRow {
  person: PersonId;
  /** Null: es Sofía, y su próximo turno es el que se eligió en el chat. */
  next: string | null;
  phone: string;
  active: boolean;
}

export const templates = {
  tabs: ["Menús", "Diseños de PDF"],
  groups: [
    {
      title: "Un día",
      unit: "kcal por día",
      rows: [
        { name: "Primera semana", energy: "1.480" },
        { name: "Plan sin lácteos", energy: "1.234", selected: true },
        { name: "Vuelta a la rutina", energy: "1.760" },
        { name: "Embarazo, segundo trimestre", energy: "2.150" },
        { name: "Alta en proteínas", energy: "2.310" },
      ],
    },
    {
      title: "Semana completa",
      unit: "promedio por día",
      rows: [
        { name: "Vegetariano de 4 comidas", energy: "1.620" },
        { name: "Mantenimiento", energy: "1.850" },
        { name: "Viandas para el trabajo", energy: "1.700" },
      ],
    },
  ] as { title: string; unit: string; rows: { name: string; energy: string; selected?: boolean }[] }[],
};
