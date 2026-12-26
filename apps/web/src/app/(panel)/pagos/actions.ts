"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { collectAppointmentBalances, registerManualPayment, voidManualPayments, type CollectedBalance } from "@nutri-bot/db/domain";
import { withReauth } from "@/lib/reauth";
import { requireTenantContext } from "@/lib/tenant-context";

export type PaymentFormState = {
  ok: boolean;
  error?: string;
  kind?: "DEPOSIT" | "FULL";
  amount?: number;
  /** El pago registrado, para «Deshacer». */
  paymentId?: string;
  reauth?: true;
};

const manualPaymentSchema = z.object({
  appointmentId: z.string().min(1),
  kind: z.enum(["DEPOSIT", "FULL"]),
  amount: z.coerce.number().positive(),
});

/** Las pantallas que muestran pagos o el estado del turno (registrar una seña lo confirma). */
function revalidatePayments() {
  revalidatePath("/pagos");
  revalidatePath("/");
  revalidatePath("/turnos"); // HU-021
  revalidatePath("/resumen");
}

/** HU-017b-1 (SDD 4.6): en éxito devuelve kind y amount (para el toast con monto) y revalida también
 *  el calendario ("Registrar pago" desde el panel del turno). Si el dominio falla, mensaje claro. */
export async function registerManualPaymentAction(
  _prev: PaymentFormState,
  formData: FormData,
): Promise<PaymentFormState> {
  const parsed = manualPaymentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: "Datos inválidos" };
  let paymentId: string;
  try {
    // HU-025: el consultorio sale del contexto; un turno de otro consultorio falla igual que uno inexistente.
    const ctx = await requireTenantContext("write");
    ({ id: paymentId } = await registerManualPayment(ctx, parsed.data.appointmentId, {
      kind: parsed.data.kind,
      amount: parsed.data.amount,
    }));
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === "APPOINTMENT_CANCELLED") {
      revalidatePayments();
      return { ok: false, error: "Ese turno ya se canceló: el pago no se guardó." };
    }
    return withReauth(error, { ok: false, error: "No se pudo registrar el pago. Probá de nuevo." });
  }
  revalidatePayments();
  return { ok: true, kind: parsed.data.kind, amount: parsed.data.amount, paymentId };
}

const idsSchema = z.array(z.string().min(1)).min(1).max(500);

type ActionError = { ok: false; error: string; reauth?: true };

/** «Cobrar» y «Cobrar todos»: registra el saldo de esos turnos. Repetirlo no cobra dos veces. */
export async function collectBalancesAction(
  appointmentIds: string[],
): Promise<{ ok: true; collected: CollectedBalance[] } | ActionError> {
  const failed: ActionError = { ok: false, error: "No se pudo cobrar. Probá de nuevo." };
  const ids = idsSchema.safeParse(appointmentIds);
  if (!ids.success) return failed;
  try {
    const collected = await collectAppointmentBalances(await requireTenantContext("write"), ids.data);
    revalidatePayments();
    return { ok: true, collected };
  } catch (error) {
    revalidatePayments();
    return withReauth(error, failed);
  }
}

/** «Deshacer»: anula los pagos manuales recién registrados. */
export async function undoPaymentsAction(paymentIds: string[]): Promise<{ ok: true } | ActionError> {
  const failed: ActionError = { ok: false, error: "No se pudo deshacer. El pago sigue registrado." };
  const ids = idsSchema.safeParse(paymentIds);
  if (!ids.success) return failed;
  try {
    const voided = await voidManualPayments(await requireTenantContext("write"), ids.data);
    revalidatePayments();
    return voided > 0 ? { ok: true } : failed;
  } catch (error) {
    revalidatePayments();
    return withReauth(error, failed);
  }
}
