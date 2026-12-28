import { prisma } from "@nutri-bot/db";
import { getTenantProfessional, listInquiries, listInquiryReplies } from "@nutri-bot/db/domain";
import {
  HIDDEN_NUMBER_TEXT,
  classifyWhatsappJid,
  dayKeyInTz,
  formatAppointmentWhen,
  formatInTimeZone,
  formatPhone,
  formatTimeAgo,
  outboxDayLabel,
  patientInitials,
  whatsappChatUrl,
} from "@nutri-bot/core";
import { getBotShellStatus } from "@/lib/shell";
import { requirePageContext } from "@/lib/tenant-context";
import { MensajesView, type InquiryRow } from "./mensajes-view";

export const dynamic = "force-dynamic";

/** HU-011 / HU-017b-3: bandeja de consultas que dejan los pacientes por WhatsApp (opción 0 del bot). */
export default async function MensajesPage() {
  const ctx = await requirePageContext();
  const { tenantId } = ctx;
  const [pro, inquiries, bot] = await Promise.all([getTenantProfessional(tenantId), listInquiries(ctx), getBotShellStatus(tenantId)]);
  const tz = pro.timezone;
  const now = new Date();

  // Solo lectura de la web: el JID dice si el contacto muestra el número (los @lid no); el turno y el plan son el
  // contexto para responder.
  const patientIds = [...new Set(inquiries.map((i) => i.patient.id))];
  const [patients, appointments, plans] = await Promise.all([
    prisma.patient.findMany({ where: { id: { in: patientIds }, tenantId }, select: { id: true, whatsappJid: true } }),
    prisma.appointment.groupBy({
      by: ["patientId"],
      where: { patientId: { in: patientIds }, tenantId, status: { in: ["CONFIRMED", "AWAITING_PAYMENT"] }, startsAt: { gte: now } },
      _min: { startsAt: true },
    }),
    prisma.nutritionPlan.findMany({
      where: { patientId: { in: patientIds }, patient: { tenantId }, status: "ACTIVE" },
      select: { patientId: true, title: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  const jidById = new Map(patients.map((p) => [p.id, p.whatsappJid]));
  // Lo que se respondió desde el panel; lo escrito en el celular no pasa por acá.
  const replies = await listInquiryReplies(ctx, patients.map((p) => p.whatsappJid));
  const nextById = new Map(appointments.map((a) => [a.patientId, a._min.startsAt]));
  const planById = new Map(plans.map((p) => [p.patientId, p.title]));

  const rows: InquiryRow[] = inquiries.map((i) => {
    const whatsappJid = jidById.get(i.patient.id) ?? "";
    const hidden = classifyWhatsappJid(whatsappJid) !== "phone";
    const time = formatInTimeZone(i.receivedAt, tz, "H:mm");
    const day = outboxDayLabel(i.receivedAt, now, tz);
    const next = nextById.get(i.patient.id);
    return {
      id: i.id,
      status: i.status,
      patientId: i.patient.id,
      name: i.patient.name?.trim() || null,
      initials: patientInitials(i.patient.name),
      phoneLabel: hidden ? HIDDEN_NUMBER_TEXT : formatPhone(i.patient.phone),
      waUrl: whatsappChatUrl({ whatsappJid, phone: i.patient.phone }),
      nextAppointment: next ? formatAppointmentWhen(next, now, tz) : null,
      plan: planById.get(i.patient.id) ?? null,
      whenLabel: dayKeyInTz(i.receivedAt, tz) === dayKeyInTz(now, tz) ? time : formatTimeAgo(i.receivedAt, now, tz),
      receivedLabel: `${day}, ${time}`,
      receivedISO: i.receivedAt.toISOString(),
      answeredLabel: i.answeredAt ? `Respondida ${formatTimeAgo(i.answeredAt, now, tz)}` : null,
      answeredSort: i.answeredAt?.getTime() ?? 0,
      receivedSort: i.receivedAt.getTime(),
      afterHours: i.receivedAfterHours,
      body: i.body,
      replies: replies
        .filter((r) => r.inquiryId === i.id)
        .map((r) => ({
          id: r.id,
          key: r.key,
          body: r.body,
          status: r.status,
          sentLabel: `${outboxDayLabel(r.createdAt, now, tz)}, ${formatInTimeZone(r.createdAt, tz, "H:mm")}`,
        })),
    };
  });

  return <MensajesView rows={rows} connected={bot !== "disconnected"} />;
}
