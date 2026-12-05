import { prisma } from "@nutri-bot/db";
import { dayKeyInTz } from "@nutri-bot/core";
import { getTenantProfessional } from "@nutri-bot/db/domain";
import { listAgendaAbsences } from "@nutri-bot/db/domain/absences";
import { requirePageContext } from "@/lib/tenant-context";
import { DisponibilidadView } from "./view";

export const dynamic = "force-dynamic";

export default async function DisponibilidadPage() {
  const { agendaId, tenantId } = await requirePageContext();
  const agendaWhere = { agendaId, agenda: { tenantId } };
  const [professional, rules, exceptions, absences] = await Promise.all([
    getTenantProfessional(tenantId),
    // HU-017b-2 (Q16): solo las reglas activas, igual que el bot y el calendario. Las inactivas (cargas
    // viejas) no se muestran ni se tocan.
    prisma.availabilityRule.findMany({
      where: { ...agendaWhere, active: true },
      orderBy: [{ weekday: "asc" }, { startTime: "asc" }],
      select: { id: true, weekday: true, startTime: true, endTime: true },
    }),
    prisma.availabilityException.findMany({ where: agendaWhere, orderBy: { date: "asc" } }),
    listAgendaAbsences({ tenantId }),
  ]);

  // Solo datos planos al cliente (T9a): nada de funciones ni componentes.
  return (
    <DisponibilidadView
      todayKey={dayKeyInTz(new Date(), professional.timezone)}
      rules={rules}
      absences={absences}
      timezone={professional.timezone}
      exceptions={exceptions.map((e) => ({
        id: e.id,
        // `date` es un día calendario guardado a medianoche UTC.
        dayKey: e.date.toISOString().slice(0, 10),
        type: e.type,
        startTime: e.startTime,
        endTime: e.endTime,
        reason: e.reason,
      }))}
    />
  );
}
