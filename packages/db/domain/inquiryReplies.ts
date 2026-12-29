import { isPersonJid } from "@nutri-bot/core";
import { prisma, type MessageStatus } from "../index";
import type { TenantRef } from "./tenantScope";

/** Tope de una respuesta escrita en el panel. */
export const INQUIRY_REPLY_MAX = 4000;

/** Las respuestas del panel son AD_HOC con dedupeKey `inquiry:<consulta>:<clave del envío>`: así se sabe de qué
 *  consulta son sin una columna propia, y no se confunden con un comunicado. */
export const INQUIRY_REPLY_KEY_PREFIX = "inquiry:";

export type InquiryReply = {
  id: string;
  inquiryId: string;
  /** La clave que puso el panel al enviar. */
  key: string;
  body: string;
  status: MessageStatus;
  createdAt: Date;
};

/**
 * WEB. Responde una consulta por el WhatsApp del consultorio: encola el mensaje y, en la misma transacción, la marca
 * como respondida. `key` identifica el envío: repetir la misma no manda dos veces (doble clic, reintento de red).
 * Una consulta de otro consultorio da lo mismo que una inexistente.
 */
export async function sendInquiryReply(
  t: TenantRef,
  params: { inquiryId: string; body: string; key: string; at?: Date },
): Promise<"queued" | "duplicate" | "not_found" | "not_person"> {
  const body = params.body.trim();
  if (!body) throw new Error("sendInquiryReply: la respuesta está vacía");
  const at = params.at ?? new Date();
  const { tenantId } = t;
  return prisma.$transaction(async (tx) => {
    // El lock serializa dos envíos de la misma consulta: con appointmentId null, la restricción única no los frena.
    await tx.$queryRaw`SELECT "id" FROM "PatientInquiry" WHERE "id" = ${params.inquiryId} FOR UPDATE`;
    const inquiry = await tx.patientInquiry.findFirst({
      where: { id: params.inquiryId, patient: { tenantId } },
      select: { id: true, patient: { select: { whatsappJid: true } } },
    });
    if (!inquiry) return "not_found";
    const toJid = inquiry.patient.whatsappJid;
    if (!isPersonJid(toJid)) return "not_person";

    const dedupeKey = `${INQUIRY_REPLY_KEY_PREFIX}${inquiry.id}:${params.key}`;
    if (await tx.outboundMessage.findFirst({ where: { tenantId, dedupeKey }, select: { id: true } })) return "duplicate";
    await tx.outboundMessage.create({ data: { tenantId, toJid, body, kind: "AD_HOC", dedupeKey, createdAt: at } });
    await tx.patientInquiry.updateMany({
      where: { id: inquiry.id, status: "PENDING", patient: { tenantId } },
      data: { status: "ANSWERED", answeredAt: at },
    });
    return "queued";
  });
}

/** WEB. Las respuestas del panel a esos contactos, de la más vieja a la más nueva. */
export async function listInquiryReplies(t: TenantRef, toJids: string[]): Promise<InquiryReply[]> {
  if (toJids.length === 0) return [];
  const rows = await prisma.outboundMessage.findMany({
    where: { tenantId: t.tenantId, kind: "AD_HOC", toJid: { in: toJids }, dedupeKey: { startsWith: INQUIRY_REPLY_KEY_PREFIX } },
    select: { id: true, dedupeKey: true, body: true, status: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });
  return rows.map(({ dedupeKey, ...row }) => {
    const [inquiryId = "", key = ""] = dedupeKey.slice(INQUIRY_REPLY_KEY_PREFIX.length).split(":");
    return { ...row, inquiryId, key };
  });
}

/** WEB. Vuelve a encolar una respuesta que falló. false si ya no estaba fallida o no es del consultorio. */
export async function retryInquiryReply(t: TenantRef, id: string): Promise<boolean> {
  const { count } = await prisma.outboundMessage.updateMany({
    where: { id, tenantId: t.tenantId, kind: "AD_HOC", status: "FAILED", dedupeKey: { startsWith: INQUIRY_REPLY_KEY_PREFIX } },
    data: { status: "PENDING", attempts: 0, lastError: null },
  });
  return count > 0;
}
