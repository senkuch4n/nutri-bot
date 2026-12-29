import "server-only";
// Lo que el PDF del plan dice de la persona: edad, último peso y altura de la ficha y el próximo turno. Siempre con el
// consultorio de la sesión. Lo que falta queda en null y no se imprime.
import { computeAgeYears } from "@nutri-bot/core";
import { prisma } from "@nutri-bot/db";
import { getLatestFormulaMeasurements, type TenantRef } from "@nutri-bot/db/domain";
import type { PlanPatientData } from "./types";

export async function loadPlanPatientData(
  t: TenantRef,
  patient: { id: string; birthDate: Date | null },
  now: Date,
  timeZone: string,
): Promise<PlanPatientData> {
  const [measurements, next] = await Promise.all([
    getLatestFormulaMeasurements(t, patient.id),
    prisma.appointment.findFirst({
      where: { patientId: patient.id, tenantId: t.tenantId, status: { in: ["CONFIRMED", "AWAITING_PAYMENT"] }, startsAt: { gte: now } },
      orderBy: { startsAt: "asc" },
      select: { startsAt: true },
    }),
  ]);
  return {
    ageYears: patient.birthDate ? computeAgeYears(patient.birthDate, now, timeZone) : null,
    weightKg: measurements.weightKg?.value ?? null,
    heightCm: measurements.heightCm?.value ?? null,
    nextAppointment: next?.startsAt ?? null,
  };
}
