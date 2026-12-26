"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@nutri-bot/db";
import { OUTBOX_TEXT, broadcastRecipients } from "@nutri-bot/core";
import { requireTenantContext } from "@/lib/tenant-context";
import { avisosOutboxWhere } from "./outbox-scope";

export type BroadcastState = { ok: boolean; error?: string; sent?: number; reauth?: true };

const broadcastSchema = z.object({ body: z.string().trim().min(3, "Escribí un mensaje").max(1000) });

export async function broadcastMessageAction(
  _prev: BroadcastState,
  formData: FormData,
): Promise<BroadcastState> {
  const parsed = broadcastSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  let tenantId: string;
  try {
    ({ tenantId } = await requireTenantContext("write"));
  } catch {
    return { ok: false, error: OUTBOX_TEXT.error, reauth: true };
  }
  const patients = await prisma.patient.findMany({
    // HU-019 (D5): sin archivadas (core también las descarta).
    where: { tenantId, archivedAt: null },
    select: { whatsappJid: true, archivedAt: true },
  });
  // HU-017b-3 (D13): solo contactos persona (teléfonos y @lid), sin canales, grupos ni difusiones,
  // y sin repetidos. El mismo criterio y el mismo número que la lista de Pacientes.
  const recipients = broadcastRecipients(patients);
  if (recipients.length === 0) return { ok: false, error: OUTBOX_TEXT.noRecipients };

  try {
    await prisma.outboundMessage.createMany({
      data: recipients.map((toJid) => ({ tenantId, toJid, body: parsed.data.body, kind: "AD_HOC" as const })),
    });
  } catch {
    return { ok: false, error: OUTBOX_TEXT.error };
  }

  revalidatePath("/avisos");
  return { ok: true, sent: recipients.length };
}

export async function retryMessageAction(id: string) {
  const { tenantId } = await requireTenantContext("write");
  // Ronda 2 (017b-3): solo si sigue FAILED; una fila que ya se envió (o ya se reintentó) no se vuelve a mandar.
  await prisma.outboundMessage.updateMany({
    where: { ...avisosOutboxWhere(tenantId), id, status: "FAILED" },
    data: { status: "PENDING", lastError: null },
  });
  revalidatePath("/avisos");
}

/** Reintenta lo que falló de un aviso entero. `id` es el de cualquiera de sus mensajes. */
export async function retryBroadcastAction(id: string) {
  const { tenantId } = await requireTenantContext("write");
  const where = avisosOutboxWhere(tenantId);
  const message = await prisma.outboundMessage.findFirst({
    where: { ...where, id, kind: "AD_HOC" },
    select: { body: true, createdAt: true },
  });
  if (!message) return;
  await prisma.outboundMessage.updateMany({
    where: { ...where, kind: "AD_HOC", status: "FAILED", body: message.body, createdAt: message.createdAt },
    data: { status: "PENDING", lastError: null },
  });
  revalidatePath("/avisos");
}

export async function retryAllFailedAction() {
  const { tenantId } = await requireTenantContext("write");
  await prisma.outboundMessage.updateMany({
    where: { ...avisosOutboxWhere(tenantId), status: "FAILED" },
    data: { status: "PENDING", lastError: null },
  });
  revalidatePath("/avisos");
}
