import { dayKeyFromDbDate, dayKeyInTz, dayRangeUtc, isValidDayKey, shiftDayKey } from "@nutri-bot/core";
import { prisma, type Prisma } from "../index";
import {
  lockTenantScheduling,
  resolveTenantSchedulingContext,
  TenantScopeError,
  type SchedulingContext,
  type TenantRef,
} from "./tenantScope";

type DateRange = { startsOn: string; endsOn: string };
type AbsenceDraft = DateRange & { id?: string };

function validateRange({ startsOn, endsOn }: DateRange) {
  if (!isValidDayKey(startsOn) || !isValidDayKey(endsOn) || startsOn > endsOn) {
    throw new Error("absence:invalid_date_range");
  }
}

function toCivilRange(row: { id: string; startsOn: Date; endsOn: Date }) {
  return { id: row.id, startsOn: dayKeyFromDbDate(row.startsOn), endsOn: dayKeyFromDbDate(row.endsOn) };
}

function withSchedulingLock<T>(tenant: TenantRef, run: (tx: Prisma.TransactionClient, context: SchedulingContext) => Promise<T>) {
  return prisma.$transaction(async (tx) => {
    if (!await lockTenantScheduling(tx, tenant.tenantId)) throw new TenantScopeError();
    return run(tx, await resolveTenantSchedulingContext(tx, tenant.tenantId));
  });
}

async function loadImpact(db: Prisma.TransactionClient, { scope, professional }: SchedulingContext, draft: AbsenceDraft) {
  if (draft.id !== undefined) {
    await db.agendaAbsence.findUniqueOrThrow({ where: { id: draft.id, ...scope }, select: { id: true } });
  }
  const { start } = dayRangeUtc(draft.startsOn, professional.timezone);
  const { end } = dayRangeUtc(draft.endsOn, professional.timezone);
  const appointments = await db.appointment.findMany({
    where: {
      ...scope,
      status: { in: ["CONFIRMED", "AWAITING_PAYMENT"] },
      startsAt: { lt: end },
      endsAt: { gt: start },
    },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    select: {
      id: true, startsAt: true, endsAt: true, status: true,
      patient: { select: { name: true } },
      service: { select: { name: true } },
    },
  });
  // Include the interval so a rescheduled appointment is shown again. A cancelled appointment
  // need not be acknowledged, and payment confirmation without a time change need not reprompt.
  const acknowledgement = appointments.map(({ id, startsAt, endsAt }) => JSON.stringify([id, startsAt, endsAt]));
  return { appointments, acknowledgement };
}

/** Civil dates are stored at UTC midnight; the lookup day comes from the agenda's zone. */
export function findActiveAgendaAbsence(
  db: Pick<Prisma.TransactionClient, "agendaAbsence">,
  { scope, professional }: SchedulingContext,
  at: Date,
) {
  const day = new Date(`${dayKeyInTz(at, professional.timezone)}T00:00:00Z`);
  return db.agendaAbsence.findFirst({
    where: { ...scope, startsOn: { lte: day }, endsOn: { gte: day } },
    orderBy: { endsOn: "desc" },
    select: { endsOn: true },
  });
}

/** End of the uninterrupted absence containing the agenda's current civil date. */
export async function getActiveAgendaAbsence(tenant: TenantRef, at: Date) {
  const { scope, professional } = await resolveTenantSchedulingContext(prisma, tenant.tenantId);
  const today = dayKeyInTz(at, professional.timezone);
  const candidates = await prisma.agendaAbsence.findMany({
    where: { ...scope, endsOn: { gte: new Date(`${today}T00:00:00Z`) } },
    orderBy: { startsOn: "asc" },
    select: { startsOn: true, endsOn: true },
  });

  let endsOn: string | null = null;
  for (const row of candidates) {
    const firstOpenDay = endsOn === null ? today : shiftDayKey(endsOn, 1);
    if (dayKeyFromDbDate(row.startsOn) > firstOpenDay) break;
    const candidateEnd = dayKeyFromDbDate(row.endsOn);
    if (endsOn === null || candidateEnd > endsOn) endsOn = candidateEnd;
  }
  return endsOn === null ? null : { endsOn };
}

export async function listAgendaAbsences(tenant: TenantRef) {
  const { scope } = await resolveTenantSchedulingContext(prisma, tenant.tenantId);
  const rows = await prisma.agendaAbsence.findMany({ where: scope, orderBy: [{ startsOn: "asc" }, { id: "asc" }] });
  return rows.map(toCivilRange);
}

export async function previewAgendaAbsence(tenant: TenantRef, draft: AbsenceDraft) {
  validateRange(draft);
  return loadImpact(prisma, await resolveTenantSchedulingContext(prisma, tenant.tenantId), draft);
}

/** Pass back the acknowledgement from the impact actually shown to the professional. */
export async function saveAgendaAbsence(tenant: TenantRef, draft: AbsenceDraft & { acknowledged?: readonly string[] }) {
  validateRange(draft);
  return withSchedulingLock(tenant, async (tx, context) => {
    const impact = await loadImpact(tx, context, draft);
    const acknowledged = new Set(draft.acknowledged);
    if (impact.acknowledgement.some((key) => !acknowledged.has(key))) {
      return { kind: "confirmation_required" as const, ...impact };
    }
    const data = {
      startsOn: new Date(`${draft.startsOn}T00:00:00Z`),
      endsOn: new Date(`${draft.endsOn}T00:00:00Z`),
    };
    const absence = draft.id === undefined
      ? await tx.agendaAbsence.create({ data: { ...context.scope, ...data } })
      : await tx.agendaAbsence.update({ where: { id: draft.id, ...context.scope }, data });
    return { kind: "saved" as const, absence: toCivilRange(absence) };
  });
}

export async function removeAgendaAbsence(tenant: TenantRef, id: string): Promise<void> {
  await withSchedulingLock(tenant, async (tx, { scope }) => {
    await tx.agendaAbsence.delete({ where: { id, ...scope } });
  });
}
