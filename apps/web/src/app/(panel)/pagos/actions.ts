"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { registerManualPayment } from "@nutri-bot/db/domain";
import { withReauth } from "@/lib/reauth";
import { requireTenantContext } from "@/lib/tenant-context";

export type PaymentFormState = {
  ok: boolean;
  error?: string;
  kind?: "DEPOSIT" | "FULL";
  amount?: number;
  reauth?: true;
  /** El turno se canceló antes de registrar el pago: reintentar no sirve. */
  cancelled?: true;
};

const manualPaymentSchema = z.object({
  appointmentId: z.string().min(1),
  kind: z.enum(["DEPOSIT", "FULL"]),
  amount: z.coerce.number().positive(),
});

/** HU-017b-1 (SDD 4.6): en éxito devuelve kind y amount (para el toast con monto) y revalida también
 *  el calendario ("Registrar pago" desde el panel del turno). Si el dominio falla, mensaje claro. */
export async function registerManualPaymentAction(
  _prev: PaymentFormState,
  formData: FormData,
): Promise<PaymentFormState> {
  const parsed = manualPaymentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: "Datos inválidos" };
  try {
    // HU-025: el consultorio sale del contexto; un turno de otro consultorio falla igual que uno inexistente.
    const ctx = await requireTenantContext("write");
    await registerManualPayment(ctx, parsed.data.appointmentId, {
      kind: parsed.data.kind,
      amount: parsed.data.amount,
    });
  } catch (error) {
    if ((error as { code?: string } | null)?.code !== "APPOINTMENT_CANCELLED") {
      return withReauth(error, { ok: false, error: "No se pudo registrar el pago. Probá de nuevo." });
    }
    revalidatePayments();
    return { ok: false, cancelled: true, error: "El turno está cancelado: no se registró el pago." };
  }
  revalidatePayments();
  return { ok: true, kind: parsed.data.kind, amount: parsed.data.amount };
}

function revalidatePayments(): void {
  revalidatePath("/pagos");
  revalidatePath("/");
  revalidatePath("/turnos"); // HU-021
}
