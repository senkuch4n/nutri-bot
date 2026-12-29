// Pantalla Pagos: lo cobrado y lo que falta cobrar de un mes. Puro: la web lo usa para armar la pantalla y para
// mostrar un cobro (o su «Deshacer») antes de que conteste el servidor.

import { formatInTimeZone } from "date-fns-tz";
import { es as esLocale } from "date-fns/locale";
import { formatPrice } from "./format";
import { monthKeyInTz, monthName, shiftMonthKey } from "./month-range";
import { calendarDaysBetween, capitalizeFirst } from "./relative-date";
import { dayKeyInTz } from "./time";
import { normalize } from "./wake";

export interface PaymentPatient {
  id: string;
  /** null: todavía sin nombre; `label` es su teléfono. */
  name: string | null;
  label: string;
}

/** Turno que ya pasó y tiene saldo. */
export interface OwedAppointment {
  appointmentId: string;
  /** ISO. */
  startsAt: string;
  patient: PaymentPatient;
  service: string;
  balance: number;
}

export interface CollectedPayment {
  id: string;
  appointmentId: string;
  /** ISO. */
  paidAt: string;
  amount: number;
  provider: "manual" | "mercadopago";
  patient: PaymentPatient;
  service: string;
}

export interface PaymentMonthTotals {
  /** "yyyy-MM". */
  key: string;
  /** Pagos que entraron ese mes. */
  collected: number;
  /** Saldo de los turnos de ese mes. */
  owed: number;
  owedCount: number;
}

export interface PaymentsMonth {
  month: string;
  currentMonth: string;
  /** Los meses del gráfico, del más viejo al más nuevo. */
  months: PaymentMonthTotals[];
  owed: OwedAppointment[];
  /** Del más nuevo al más viejo. */
  collected: CollectedPayment[];
}

const cents = (n: number) => Math.round(n * 100) / 100;

/** Mueve `rows` de por cobrar a cobrado (sign 1) o al revés (sign -1) en los totales. La plata cuenta en el mes en
 *  que entra; la deuda, en el del turno. */
function shiftTotals(state: PaymentsMonth, rows: readonly OwedAppointment[], sign: 1 | -1): PaymentMonthTotals[] {
  const amount = rows.reduce((sum, r) => sum + r.balance, 0) * sign;
  return state.months.map((m) => ({
    key: m.key,
    collected: m.key === state.currentMonth ? cents(m.collected + amount) : m.collected,
    owed: m.key === state.month ? cents(m.owed - amount) : m.owed,
    owedCount: m.key === state.month ? m.owedCount - rows.length * sign : m.owedCount,
  }));
}

/** Los turnos de `ids` que siguen debiendo pasan a cobrados. Los que ya no deben (el servidor llegó antes) se saltean. */
export function applyCollection(state: PaymentsMonth, ids: readonly string[], paidAt: string): PaymentsMonth {
  const rows = state.owed.filter((o) => ids.includes(o.appointmentId));
  if (rows.length === 0) return state;
  const paid = rows.map(
    (r): CollectedPayment => ({
      id: `cobro-${r.appointmentId}`,
      appointmentId: r.appointmentId,
      paidAt,
      amount: r.balance,
      provider: "manual",
      patient: r.patient,
      service: r.service,
    }),
  );
  return {
    ...state,
    months: shiftTotals(state, rows, 1),
    owed: state.owed.filter((o) => !rows.includes(o)),
    collected: state.month === state.currentMonth ? [...paid, ...state.collected] : state.collected,
  };
}

/** Deshace el cobro de `rows` (las filas como estaban al cobrarlas). Las que ya figuran pendientes se saltean. */
export function revertCollection(state: PaymentsMonth, rows: readonly OwedAppointment[]): PaymentsMonth {
  const back = rows.filter((r) => !state.owed.some((o) => o.appointmentId === r.appointmentId));
  if (back.length === 0) return state;
  const undone = new Set(
    back.map((r) => state.collected.find((p) => p.provider === "manual" && p.appointmentId === r.appointmentId && p.amount === r.balance)),
  );
  return {
    ...state,
    months: shiftTotals(state, back, -1),
    owed: [...state.owed, ...back].sort(newestAppointmentFirst),
    collected: state.collected.filter((p) => !undone.has(p)),
  };
}

export function newestAppointmentFirst(a: OwedAppointment, b: OwedAppointment): number {
  return b.startsAt.localeCompare(a.startsAt) || a.appointmentId.localeCompare(b.appointmentId);
}

const WINDOW = 6;

/** Los meses del gráfico: los últimos seis, o los seis que terminan en `month` si es más viejo. */
export function paymentMonthWindow(month: string, currentMonth: string): string[] {
  const last = month < shiftMonthKey(currentMonth, 1 - WINDOW) ? month : currentMonth;
  return Array.from({ length: WINDOW }, (_, i) => shiftMonthKey(last, i + 1 - WINDOW));
}

export function summarizePaymentMonths(
  keys: readonly string[],
  payments: readonly { paidAt: Date; amount: number }[],
  owed: readonly { startsAt: Date; balance: number }[],
  tz: string,
): PaymentMonthTotals[] {
  const byKey = new Map(keys.map((key) => [key, { key, collected: 0, owed: 0, owedCount: 0 }]));
  for (const p of payments) {
    const month = byKey.get(monthKeyInTz(p.paidAt, tz));
    if (month) month.collected += p.amount;
  }
  for (const o of owed) {
    const month = byKey.get(monthKeyInTz(o.startsAt, tz));
    if (!month) continue;
    month.owed += o.balance;
    month.owedCount += 1;
  }
  return [...byKey.values()].map((m) => ({ ...m, collected: cents(m.collected), owed: cents(m.owed) }));
}

export interface PaymentMonthBaseline {
  label: string;
  collected: number;
}

/** Con qué se compara `month`: el mes anterior entero si ya cerró, o hasta el mismo día si es el que corre. */
export function paymentMonthBaseline(input: {
  month: string;
  currentMonth: string;
  payments: readonly { paidAt: Date; amount: number }[];
  now: Date;
  tz: string;
}): PaymentMonthBaseline {
  const { month, tz } = input;
  const previousMonth = shiftMonthKey(month, -1);
  const dayOf = (d: Date) => Number(dayKeyInTz(d, tz).slice(8));
  const lastDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 0)).getUTCDate();
  const throughDay = month === input.currentMonth ? Math.min(dayOf(input.now), lastDay) : null;
  const collected = input.payments
    .filter((p) => monthKeyInTz(p.paidAt, tz) === previousMonth && (throughDay === null || dayOf(p.paidAt) <= throughDay))
    .reduce((sum, p) => sum + p.amount, 0);
  return {
    label: throughDay === null ? `Contra ${monthName(previousMonth)}` : `Contra el ${throughDay} de ${monthName(previousMonth)}`,
    collected: cents(collected),
  };
}

/** "$ 30.000 menos", "$ 10.000 más", "Lo mismo". */
export function paymentDifference(collected: number, before: number, currency: string): string {
  const diff = cents(collected - before);
  return diff === 0 ? "Lo mismo" : `${formatPrice(Math.abs(diff), currency)} ${diff > 0 ? "más" : "menos"}`;
}

export interface CollectedDay {
  key: string;
  label: string;
  /** null con un solo pago: sería repetir su monto. */
  total: number | null;
  rows: CollectedPayment[];
}

/** Hoy, Ayer, Mañana o "Jueves 3": el mes ya se lee arriba. */
function dayLabel(instant: Date, todayKey: string, tz: string): string {
  const days = calendarDaysBetween(dayKeyInTz(instant, tz), todayKey);
  if (days === 0) return "Hoy";
  if (days === 1) return "Ayer";
  if (days === -1) return "Mañana";
  return capitalizeFirst(formatInTimeZone(instant, tz, "EEEE d", { locale: esLocale }));
}

/** `payments` del más nuevo al más viejo. */
export function collectedByDay(payments: readonly CollectedPayment[], tz: string, todayKey: string): CollectedDay[] {
  const days = new Map<string, CollectedPayment[]>();
  for (const p of payments) {
    const key = dayKeyInTz(new Date(p.paidAt), tz);
    days.set(key, [...(days.get(key) ?? []), p]);
  }
  return [...days].map(([key, rows]) => ({
    key,
    label: dayLabel(new Date(rows[0]!.paidAt), todayKey, tz),
    total: rows.length > 1 ? cents(rows.reduce((sum, r) => sum + r.amount, 0)) : null,
    rows,
  }));
}

/** Lo que ocupa el título de un día, medido en filas. */
const DAY_TITLE = 0.6;

/** Páginas de días completos que ocupan como mucho `size` filas (un día más largo va solo), repartidas parejo: con
 *  once días de un cobro son 6 y 5. */
export function collectedPages<D extends { rows: readonly unknown[] }>(days: readonly D[], size: number): D[][] {
  const fill = (limit: number) => {
    const pages: D[][] = [];
    let used = 0;
    for (const day of days) {
      const height = day.rows.length + DAY_TITLE;
      const page = pages.at(-1);
      if (page && used + height <= limit) {
        page.push(day);
        used += height;
      } else {
        pages.push([day]);
        used = height;
      }
    }
    return pages;
  };
  // La medida más chica que no agrega páginas es la que las deja parejas.
  let pages = fill(size);
  for (let limit = size - 0.5; limit > 0; limit -= 0.5) {
    const tighter = fill(limit);
    if (tighter.length > pages.length) break;
    pages = tighter;
  }
  return pages;
}

/** "Ayer, 11:00", "Jueves 3, 18:30". */
export function owedWhen(startsAt: Date, now: Date, tz: string): string {
  return `${dayLabel(startsAt, dayKeyInTz(now, tz), tz)}, ${formatInTimeZone(startsAt, tz, "H:mm")}`;
}

/** Como `owedWhen`, para listas que mezclan meses: "Lunes 21, 18:00", "30 de noviembre, 11:00". */
export function paymentWhen(startsAt: Date, now: Date, tz: string): string {
  const near = Math.abs(calendarDaysBetween(dayKeyInTz(startsAt, tz), dayKeyInTz(now, tz))) <= 1;
  if (near || monthKeyInTz(startsAt, tz) === monthKeyInTz(now, tz)) return owedWhen(startsAt, now, tz);
  return formatInTimeZone(startsAt, tz, "d 'de' MMMM, H:mm", { locale: esLocale });
}

/** Cada palabra tiene que estar en el paciente o en el servicio; un número busca en el teléfono. */
export function matchesPaymentQuery(row: { patient: PaymentPatient; service: string }, query: string): boolean {
  const text = normalize(`${row.patient.label} ${row.service}`);
  const digits = row.patient.label.replace(/\D/g, "");
  return normalize(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => text.includes(word) || (/^\d{3,}$/.test(word) && digits.includes(word)));
}

export const PAYMENT_MONTH_TEXT = {
  title: "Pagos",
  search: "Paciente o servicio",
  clearSearch: "Borrar búsqueda",
  noMatches: "Sin resultados",
  collected: "Cobrado",
  owed: "Por cobrar",
  register: "Registrar pago",
  collect: "Cobrar",
  collectAll: "Cobrar todos",
  /** Segundo toque de «Cobrar todos»: dice cuánto y cuántos. */
  collectAllConfirm: (count: number, amount: string) => `Cobrar ${count} · ${amount}`,
  undo: "Deshacer",
  undoAll: "Deshacer todos",
  collectOf: (patient: string, amount: string) => `Cobrar ${amount} a ${patient}`,
  undoOf: (patient: string) => `Deshacer el cobro de ${patient}`,
  /** Lo cobrado ahora de un turno viejo cuenta en el mes que corre. */
  countsIn: (month: string) => `Suma en ${month}`,
  appointments: (n: number) => (n === 1 ? "1 turno" : `${n} turnos`),
  ofTotal: (total: string) => `de ${total}`,
  /** El título del gráfico cuando no hay con qué comparar. */
  lastMonths: "Últimos meses",
  allPaid: (month: string) => `Nadie te debe en ${month}`,
  nothingYet: (month: string) => `Sin cobros en ${month}`,
  earlier: (month: string) => `De ${month}`,
  deposit: (deposit: string) => `Seña ${deposit}`,
  registerDeposit: "Registrar seña",
  expiresIn: (clock: string) => `Vence en ${clock}`,
  whoPaid: "¿Quién pagó?",
  otherPatient: "Cambiar paciente",
  noBalance: "No hay turnos con saldo",
  remaining: (balance: string) => `Queda ${balance}`,
  settles: "Queda pago",
  over: (extra: string) => `${extra} más que el saldo`,
  confirmsAppointment: "El turno queda confirmado y le llega el aviso por WhatsApp.",
} as const;
