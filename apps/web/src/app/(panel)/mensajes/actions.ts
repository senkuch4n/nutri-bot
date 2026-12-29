"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { INQUIRY_REPLY_MAX, markInquiryAnswered, retryInquiryReply, sendInquiryReply } from "@nutri-bot/db/domain";
import { withReauth } from "@/lib/reauth";
import { requireTenantContext } from "@/lib/tenant-context";

export type InquiryActionState = { ok: boolean; error?: string; reauth?: true };

/** HU-011: marca una consulta como respondida. Idempotente ("ya respondida" cuenta como ok). */
export async function markInquiryAnsweredAction(id: string): Promise<InquiryActionState> {
  const parsed = z.string().min(1).safeParse(id);
  if (!parsed.success) return { ok: false, error: "La consulta ya no existe." };
  try {
    // HU-025: una consulta de otro consultorio da "ya no existe", igual que una inexistente.
    const ctx = await requireTenantContext("write");
    const result = await markInquiryAnswered(ctx, parsed.data);
    if (result === "not_found") return { ok: false, error: "La consulta ya no existe." };
  } catch (error) {
    return withReauth(error, { ok: false, error: "No se pudo marcar la consulta. Probá de nuevo." });
  }
  revalidatePath("/mensajes");
  // Refresca el contador de pendientes de la sidebar (layout del panel).
  revalidatePath("/", "layout");
  return { ok: true };
}

const replySchema = z.object({
  inquiryId: z.string().min(1),
  body: z.string().trim().min(1).max(INQUIRY_REPLY_MAX),
  // La genera el panel en cada envío: repetir la misma no manda dos veces.
  key: z.string().uuid(),
});

const REPLY_ERROR = "No se pudo enviar el mensaje. Probá de nuevo.";

/** Responde una consulta por el WhatsApp del consultorio (lo manda el bot) y la marca como respondida. */
export async function sendInquiryReplyAction(input: { inquiryId: string; body: string; key: string }): Promise<InquiryActionState> {
  const parsed = replySchema.safeParse(input);
  if (!parsed.success) {
    const tooLong = parsed.error.issues.some((i) => i.code === "too_big");
    return { ok: false, error: tooLong ? `El mensaje puede tener hasta ${INQUIRY_REPLY_MAX} caracteres.` : REPLY_ERROR };
  }
  try {
    const ctx = await requireTenantContext("write");
    const result = await sendInquiryReply(ctx, parsed.data);
    if (result === "not_found") return { ok: false, error: "La consulta ya no existe." };
    if (result === "not_person") return { ok: false, error: "A este contacto no se le puede escribir." };
  } catch (error) {
    return withReauth(error, { ok: false, error: REPLY_ERROR });
  }
  revalidatePath("/mensajes");
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Vuelve a intentar una respuesta que no salió. Si ya no está fallida, no hace nada y cuenta como ok. */
export async function retryInquiryReplyAction(id: string): Promise<InquiryActionState> {
  const parsed = z.string().min(1).safeParse(id);
  if (!parsed.success) return { ok: false, error: REPLY_ERROR };
  try {
    await retryInquiryReply(await requireTenantContext("write"), parsed.data);
  } catch (error) {
    return withReauth(error, { ok: false, error: REPLY_ERROR });
  }
  revalidatePath("/mensajes");
  return { ok: true };
}
