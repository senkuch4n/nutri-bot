"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AVAILABILITY_TEXT, exceptionFields, findOverlap, isValidDayKey } from "@nutri-bot/core";
import { prisma } from "@nutri-bot/db";
import { removeAgendaAbsence, saveAgendaAbsence } from "@nutri-bot/db/domain/absences";
import { requireTenantContext } from "@/lib/tenant-context";

// HU-017b-2 (SDD 4.3 de 017b-2). Solo se leen, validan y tocan las reglas ACTIVAS (Q16): las inactivas
// que vienen de cargas viejas no se muestran, no se borran ni se reactivan, igual que las ignora el bot.

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Elegí una hora válida");

const ruleFields = {
  weekday: z.coerce.number().int().min(0).max(6),
  startTime: hhmm,
  endTime: hhmm,
};

const RULE_GONE = "Ese horario ya no está. Recargá la página.";
const SAVE_ERROR = "No se pudo guardar. Probá de nuevo.";
const DELETE_ERROR = "No se pudo borrar. Probá de nuevo.";

/** field: para mostrar el error junto al campo. */
export type FormState = { ok: boolean; error?: string; field?: "startTime" | "endTime" };

type RuleInput = { weekday: number; startTime: string; endTime: string };

function parseRule(fd: FormData): { ok: true; data: RuleInput } | { ok: false; state: FormState } {
  const parsed = z.object(ruleFields).safeParse({
    weekday: fd.get("weekday"),
    startTime: fd.get("startTime"),
    endTime: fd.get("endTime"),
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path[0];
    return {
      ok: false,
      state: {
        ok: false,
        error: issue?.message ?? SAVE_ERROR,
        field: path === "startTime" || path === "endTime" ? path : undefined,
      },
    };
  }
  if (parsed.data.startTime >= parsed.data.endTime) {
    return { ok: false, state: { ok: false, error: AVAILABILITY_TEXT.startBeforeEnd, field: "endTime" } };
  }
  return { ok: true, data: parsed.data };
}

/** HU-025: agenda principal del consultorio de la sesión (nunca un agendaId del formulario).
 *  Sin contexto tira TenantAccessError, que cada acción convierte en su error genérico. */
async function originalAgendaWhere() {
  const { agendaId, tenantId } = await requireTenantContext("write");
  return { agendaId, agenda: { tenantId } };
}

/** Superposición contra las reglas ACTIVAS del mismo día (sin la propia al editar). */
async function overlapState(agenda: Awaited<ReturnType<typeof originalAgendaWhere>>, rule: RuleInput, excludeId?: string): Promise<FormState | null> {
  const sameDay = await prisma.availabilityRule.findMany({
    where: { ...agenda, weekday: rule.weekday, active: true },
    select: { id: true, startTime: true, endTime: true },
  });
  const hit = findOverlap(rule, sameDay, excludeId);
  return hit ? { ok: false, error: AVAILABILITY_TEXT.overlap(hit), field: "startTime" } : null;
}

function isNotFound(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2025";
}

export async function addRuleAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const parsed = parseRule(fd);
  if (!parsed.ok) return parsed.state;
  // HU-017b-3 (R4): un error de base queda inline en el panel, no en el error boundary.
  try {
    const agenda = await originalAgendaWhere();
    const overlap = await overlapState(agenda, parsed.data);
    if (overlap) return overlap;
    await prisma.availabilityRule.create({ data: { ...parsed.data, agendaId: agenda.agendaId } });
  } catch {
    return { ok: false, error: SAVE_ERROR };
  }
  revalidatePath("/disponibilidad");
  return { ok: true };
}

/** fd: id, weekday, startTime, endTime. Valida como add, excluyendo el propio id. Solo actualiza esas 3
 *  columnas. Inexistente (o inactiva, que no se muestra) → "Ese horario ya no está. Recargá la página." */
export async function updateRuleAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const id = String(fd.get("id") ?? "");
  if (!id) return { ok: false, error: RULE_GONE };
  const parsed = parseRule(fd);
  if (!parsed.ok) return parsed.state;

  try {
    const agenda = await originalAgendaWhere();
    const where = { id, ...agenda, active: true };
    const current = await prisma.availabilityRule.findFirst({ where, select: { id: true } });
    if (!current) return { ok: false, error: RULE_GONE };

    const overlap = await overlapState(agenda, parsed.data, id);
    if (overlap) return overlap;

    await prisma.availabilityRule.update({
      where,
      data: parsed.data,
    });
  } catch (error) {
    if (isNotFound(error)) return { ok: false, error: RULE_GONE };
    return { ok: false, error: SAVE_ERROR };
  }
  revalidatePath("/disponibilidad");
  return { ok: true };
}

/** Commit del borrado diferido. Ya borrado → { ok: true }. Solo borra si la regla está activa: una
 *  inactiva (que no se muestra) nunca se borra desde acá. */
export async function deleteRuleAction(id: string): Promise<FormState> {
  try {
    await prisma.availabilityRule.deleteMany({ where: { id, ...await originalAgendaWhere(), active: true } });
  } catch {
    return { ok: false, error: DELETE_ERROR };
  }
  revalidatePath("/disponibilidad");
  return { ok: true };
}

const exceptionSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Elegí la fecha"),
  kind: z.enum(["closed_day", "closed_range", "custom_hours"], { message: "Elegí qué pasa ese día" }),
  startTime: z.union([hhmm, z.literal("")]).optional(),
  endTime: z.union([hhmm, z.literal("")]).optional(),
  reason: z.string().trim().max(200, "El motivo es muy largo").optional(),
});

/** fd: date, kind ("closed_day" | "closed_range" | "custom_hours"), startTime?, endTime?, reason? →
 *  exceptionFields(kind,…). */
export async function addExceptionAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const parsed = exceptionSchema.safeParse({
    date: fd.get("date") ?? "",
    kind: fd.get("kind") ?? "",
    startTime: fd.get("startTime") ?? undefined,
    endTime: fd.get("endTime") ?? undefined,
    reason: fd.get("reason") ?? undefined,
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path[0];
    return {
      ok: false,
      error: issue?.message ?? SAVE_ERROR,
      field: path === "startTime" || path === "endTime" ? path : undefined,
    };
  }
  const { date, kind, reason } = parsed.data;
  const startTime = parsed.data.startTime || null;
  const endTime = parsed.data.endTime || null;
  if (kind !== "closed_day") {
    if (!startTime) return { ok: false, error: "Elegí desde qué hora", field: "startTime" };
    if (!endTime) return { ok: false, error: "Elegí hasta qué hora", field: "endTime" };
    if (startTime >= endTime) return { ok: false, error: AVAILABILITY_TEXT.startBeforeEnd, field: "endTime" };
  }
  const fields = exceptionFields(kind, startTime, endTime);
  try {
    const { agendaId } = await originalAgendaWhere();
    await prisma.availabilityException.create({
      data: {
        agendaId,
        date: new Date(`${date}T00:00:00Z`),
        type: fields.type,
        startTime: fields.startTime,
        endTime: fields.endTime,
        reason: reason || null,
      },
    });
  } catch {
    return { ok: false, error: SAVE_ERROR };
  }
  revalidatePath("/disponibilidad");
  return { ok: true };
}

const ABSENCE_GONE = "Esa ausencia ya no está. Recargá la página.";
type AbsenceError = { kind: "error"; error: string };
export type AbsenceActionState =
  | AbsenceError
  | { kind: "saved" | "removed" }
  | Extract<Awaited<ReturnType<typeof saveAgendaAbsence>>, { kind: "confirmation_required" }>;

export async function saveAbsenceAction(fd: FormData): Promise<AbsenceActionState> {
  const startsOn = fd.get("startsOn");
  const endsOn = fd.get("endsOn");
  if (typeof startsOn !== "string" || typeof endsOn !== "string" ||
      !isValidDayKey(startsOn) || !isValidDayKey(endsOn) || startsOn > endsOn) {
    return { kind: "error", error: "Elegí un rango de fechas válido." };
  }
  const id = fd.get("id");
  if (id !== null && (typeof id !== "string" || !id.trim())) {
    return { kind: "error", error: ABSENCE_GONE };
  }

  try {
    const { tenantId } = await requireTenantContext("write");
    const acknowledged = fd.getAll("acknowledged").filter((key): key is string => typeof key === "string");
    // El dominio vuelve a leer el impacto bajo el lock, incluso al confirmar.
    const result = await saveAgendaAbsence({ tenantId }, {
      ...(id === null ? {} : { id }), startsOn, endsOn, acknowledged,
    });
    if (result.kind === "confirmation_required") return result;
  } catch (error) {
    return { kind: "error", error: isNotFound(error) ? ABSENCE_GONE : SAVE_ERROR };
  }
  revalidatePath("/disponibilidad");
  return { kind: "saved" };
}

export async function removeAbsenceAction(id: string): Promise<AbsenceActionState> {
  if (typeof id !== "string" || !id.trim()) return { kind: "error", error: ABSENCE_GONE };
  try {
    const { tenantId } = await requireTenantContext("write");
    await removeAgendaAbsence({ tenantId }, id);
  } catch (error) {
    return { kind: "error", error: isNotFound(error) ? ABSENCE_GONE : DELETE_ERROR };
  }
  revalidatePath("/disponibilidad");
  return { kind: "removed" };
}

/** Commit del borrado diferido. Ya borrada → { ok: true }. */
export async function deleteExceptionAction(id: string): Promise<FormState> {
  try {
    await prisma.availabilityException.deleteMany({ where: { id, ...await originalAgendaWhere() } });
  } catch {
    return { ok: false, error: DELETE_ERROR };
  }
  revalidatePath("/disponibilidad");
  return { ok: true };
}
