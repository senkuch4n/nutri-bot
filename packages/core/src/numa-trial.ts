// HU-036: prueba propia de Numa (30 días sin tarjeta). Lógica pura (sin base ni red).
import {
  isAwaitingFirstCharge, numaAccessDeadline, resolveTenantLicense, tenantAccessEndsAt, type OwnAccessFacts, type TenantLicenseFacts,
} from "./tenant-license";

const DAY_MS = 24 * 3_600_000;

/** D2: 30 × 24 horas exactas desde que se completa el registro. */
export const NUMA_TRIAL_MS = 30 * DAY_MS;
/** D7: días que le pueden quedar a una prueba extendida. Es el tope de la prueba de un plan (validatePlanTerms). */
export const NUMA_TRIAL_MAX_REMAINING_DAYS = 90;
/** Último tramo de la prueba: se pide la tarjeta con tono de aviso. */
const URGENT_MS = 3 * DAY_MS;

/** Días enteros que se le piden a Mercado Pago, redondeados para arriba (D4): 12,5 → 13. null si no hay fin o ya pasó. */
export function freeDaysUntil(until: Date | null, now: Date): number | null {
  return until && until > now ? Math.ceil((until.getTime() - now.getTime()) / DAY_MS) : null;
}

/** Primer cobro si se suscribe ahora: nunca antes de `until`. null = se cobra al autorizar. */
export function deferredChargeAt(until: Date | null, now: Date): Date | null {
  const days = freeDaysUntil(until, now);
  return days === null ? null : new Date(now.getTime() + days * DAY_MS);
}

export type NumaTrialStage =
  | { kind: "none" }
  | { kind: "running"; endsAt: Date; daysLeft: number; urgent: boolean }
  | { kind: "card_ready"; endsAt: Date; firstChargeAt: Date }
  | { kind: "confirming_charge" }
  | { kind: "charge_rejected"; endsAt: Date }
  | { kind: "deadline"; trialEndsAt: Date; trialOver: boolean; endsAt: Date }
  | { kind: "ended"; endsAt: Date; alreadyUsed: boolean };

/** Una sola lectura para franja, pantalla y emails (SDD §4.1, en ese orden). "none": rige lo de la HU-030. */
export function resolveNumaTrialStage(facts: TenantLicenseFacts | null, own: OwnAccessFacts, at: Date): NumaTrialStage {
  const none: NumaTrialStage = { kind: "none" };
  if (own.exempt) return none;

  const license = resolveTenantLicense(facts, at, own);
  const operates = license.mode === "full";
  const { trial } = own;
  const daysLeft = freeDaysUntil(trial?.endsAt ?? null, at); // null: sin prueba de Numa, o ya terminó
  const running = (urgent: boolean): NumaTrialStage =>
    trial && daysLeft ? { kind: "running", endsAt: trial.endsAt, daysLeft, urgent } : none;

  // Tarjeta cargada y sin rechazo, también con una promoción sin prueba de Numa (D10).
  if (facts?.status === "TRIALING" && facts.trialEndsAt) {
    const firstChargeAt = facts.trialEndsAt;
    if (at < firstChargeAt) return { kind: "card_ready", endsAt: trial && daysLeft ? trial.endsAt : firstChargeAt, firstChargeAt };
    if (operates) return { kind: "confirming_charge" };
  }
  if (own.firstChargePendingSince && (operates || isAwaitingFirstCharge(own, at))) return { kind: "confirming_charge" };

  const deadline = numaAccessDeadline(own);
  if (!deadline) return running(false); // cobro apagado: no se pide la tarjeta

  const paid = Boolean(facts?.paidUntil || facts?.coverageRevokedAt);
  if (own.firstChargeRejectedAt || (facts?.status === "PAST_DUE" && !paid)) {
    const endsAt = operates ? tenantAccessEndsAt(facts, at, own) : null;
    return endsAt ? { kind: "charge_rejected", endsAt } : none;
  }
  if (!trial || paid || facts?.status === "ACTIVE") return none;

  const { startedAt, endsAt } = trial;
  if (deadline > endsAt && at < deadline) return { kind: "deadline", trialEndsAt: endsAt, trialOver: !daysLeft, endsAt: deadline };
  if (daysLeft) return running(endsAt.getTime() - at.getTime() <= URGENT_MS);
  return license.reason === "trial_ended" ? { kind: "ended", endsAt, alreadyUsed: endsAt.getTime() === startedAt.getTime() } : none;
}
