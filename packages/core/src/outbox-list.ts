// Filas de "Mensajes que mandó el bot": un aviso a muchas pacientes es una sola fila con su avance.
import { es as esLocale } from "date-fns/locale";
import { OUTBOX_STATUS_TEXT } from "./outbox-text";
import { calendarDaysBetween, capitalizeFirst } from "./relative-date";
import { dayKeyInTz, formatInTimeZone } from "./time";

export type OutboxStatus = "PENDING" | "SENT" | "FAILED";
export type OutboxCounts = Record<OutboxStatus, number>;

/** Mensajes sueltos del mismo texto, encolados juntos y con el mismo estado. */
export interface BroadcastGroupInput {
  /** El menor id del grupo. */
  id: string;
  toJid: string;
  body: string;
  createdAt: Date;
  status: OutboxStatus;
  count: number;
  lastError: string | null;
}

export interface BroadcastSummary {
  id: string;
  /** Solo dice a quién le llegó cuando `total` es 1. */
  toJid: string;
  body: string;
  createdAt: Date;
  lastError: string | null;
  total: number;
  counts: OutboxCounts;
}

/** Junta los estados de cada aviso: mismo texto, encolado en el mismo instante (createMany). */
export function groupBroadcasts(groups: readonly BroadcastGroupInput[]): BroadcastSummary[] {
  const byKey = new Map<string, BroadcastSummary>();
  for (const g of groups) {
    const key = `${g.createdAt.getTime()}|${g.body}`;
    const row = byKey.get(key);
    if (!row) {
      byKey.set(key, {
        id: g.id,
        toJid: g.toJid,
        body: g.body,
        createdAt: g.createdAt,
        lastError: g.lastError,
        total: g.count,
        counts: { PENDING: 0, SENT: 0, FAILED: 0, [g.status]: g.count },
      });
      continue;
    }
    // El menor de todos: no cambia a medida que los mensajes pasan de un estado a otro.
    if (g.id < row.id) row.id = g.id;
    row.lastError ??= g.lastError;
    row.total += g.count;
    row.counts[g.status] += g.count;
  }
  return [...byKey.values()];
}

export function outboxRowStatus(counts: OutboxCounts): OutboxStatus {
  if (counts.PENDING > 0) return "PENDING";
  return counts.FAILED > 0 ? "FAILED" : "SENT";
}

/** "18 de 27 enviados" si el aviso va por la mitad; si no, el estado en palabras. */
export function outboxProgressText(counts: OutboxCounts): string {
  const total = counts.PENDING + counts.SENT + counts.FAILED;
  if (counts.SENT > 0 && counts.SENT < total) return `${counts.SENT} de ${total} enviados`;
  return OUTBOX_STATUS_TEXT[outboxRowStatus(counts)];
}

/** "Hoy" · "Ayer" · "Miércoles 25 de noviembre" · "Martes 25 de noviembre de 2025". */
export function outboxDayLabel(at: Date, now: Date, tz: string): string {
  const day = dayKeyInTz(at, tz);
  const today = dayKeyInTz(now, tz);
  const days = calendarDaysBetween(day, today);
  if (days <= 0) return "Hoy";
  if (days === 1) return "Ayer";
  const pattern = day.slice(0, 4) === today.slice(0, 4) ? "EEEE d 'de' MMMM" : "EEEE d 'de' MMMM 'de' yyyy";
  return capitalizeFirst(formatInTimeZone(at, tz, pattern, { locale: esLocale }));
}
