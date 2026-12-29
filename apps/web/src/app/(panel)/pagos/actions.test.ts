// HU-017b-1 (SDD 4.6, 9-1): pago manual (también desde el panel del turno).
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  revalidatePath: vi.fn(),
  registerManualPayment: vi.fn(),
  collectAppointmentBalances: vi.fn(),
  voidManualPayments: vi.fn(),
  requireTenantContext: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@nutri-bot/db/domain", () => ({
  registerManualPayment: mocks.registerManualPayment,
  collectAppointmentBalances: mocks.collectAppointmentBalances,
  voidManualPayments: mocks.voidManualPayments,
}));
vi.mock("@/lib/tenant-context", () => ({ requireTenantContext: mocks.requireTenantContext }));
const CTX = { userId: "u-a", tenantId: "tenant-a", agendaId: "agenda-a", professionalId: 1 };

import { collectBalancesAction, registerManualPaymentAction, undoPaymentsAction } from "./actions";

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.registerManualPayment.mockResolvedValue({ id: "pay-1" });
  mocks.requireTenantContext.mockResolvedValue(CTX);
});

describe("registerManualPaymentAction", () => {
  it("éxito: devuelve tipo y monto y revalida pagos y calendario", async () => {
    const res = await registerManualPaymentAction(
      { ok: false },
      form({ appointmentId: "appt-1", kind: "FULL", amount: "15000" }),
    );
    expect(res).toEqual({ ok: true, kind: "FULL", amount: 15000, paymentId: "pay-1" });
    expect(mocks.registerManualPayment).toHaveBeenCalledWith(CTX, "appt-1", { kind: "FULL", amount: 15000 });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/pagos");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/turnos"); // HU-021
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/resumen");
  });

  it("si el dominio falla → mensaje claro, sin revalidar", async () => {
    mocks.registerManualPayment.mockRejectedValue(new Error("db"));
    const res = await registerManualPaymentAction(
      { ok: false },
      form({ appointmentId: "appt-1", kind: "DEPOSIT", amount: "5000" }),
    );
    expect(res).toEqual({ ok: false, error: "No se pudo registrar el pago. Probá de nuevo." });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("si el turno se canceló mientras tanto, lo dice y refresca la lista", async () => {
    mocks.registerManualPayment.mockRejectedValue(Object.assign(new Error("cancelado"), { code: "APPOINTMENT_CANCELLED" }));
    const res = await registerManualPaymentAction({ ok: false }, form({ appointmentId: "appt-1", kind: "DEPOSIT", amount: "5000" }));
    expect(res).toEqual({ ok: false, error: "Ese turno ya se canceló: el pago no se guardó." });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/pagos");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/resumen");
  });

  it.each(["0", ""])("monto %j → Datos inválidos, sin llamar al dominio", async (amount) => {
    const res = await registerManualPaymentAction({ ok: false }, form({ appointmentId: "appt-1", kind: "FULL", amount }));
    expect(res).toEqual({ ok: false, error: "Datos inválidos" });
    expect(mocks.registerManualPayment).not.toHaveBeenCalled();
  });

  it("HU-025: el consultorio sale del contexto aunque el form mande otro tenant", async () => {
    await registerManualPaymentAction(
      { ok: false },
      form({ appointmentId: "appt-b", kind: "FULL", amount: "100", tenantId: "tenant-b", agendaId: "agenda-b", professionalId: "2" }),
    );
    expect(mocks.requireTenantContext).toHaveBeenCalledWith("write");
    expect(mocks.registerManualPayment).toHaveBeenCalledWith(CTX, "appt-b", { kind: "FULL", amount: 100 });
  });

  it("HU-025: sin contexto (membresía revocada) → error genérico con reauth, sin llamar al dominio", async () => {
    mocks.requireTenantContext.mockRejectedValue(Object.assign(new Error("tenant_access:no_context"), { name: "TenantAccessError" }));
    const res = await registerManualPaymentAction({ ok: false }, form({ appointmentId: "appt-1", kind: "FULL", amount: "1" }));
    expect(res).toEqual({ ok: false, error: "No se pudo registrar el pago. Probá de nuevo.", reauth: true });
    expect(mocks.registerManualPayment).not.toHaveBeenCalled();
  });
});

describe("cobrar y deshacer", () => {
  const collected = [{ appointmentId: "appt-1", paymentId: "pay-1", amount: 100 }];

  it("cobra con el consultorio del contexto, devuelve lo cobrado y refresca", async () => {
    mocks.collectAppointmentBalances.mockResolvedValue(collected);
    await expect(collectBalancesAction(["appt-1", "appt-2"])).resolves.toEqual({ ok: true, collected });
    expect(mocks.requireTenantContext).toHaveBeenCalledWith("write");
    expect(mocks.collectAppointmentBalances).toHaveBeenCalledWith(CTX, ["appt-1", "appt-2"]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/pagos");
  });

  it("si falla en el medio, avisa y refresca igual: algo pudo quedar cobrado", async () => {
    mocks.collectAppointmentBalances.mockRejectedValue(new Error("db"));
    await expect(collectBalancesAction(["appt-1"])).resolves.toEqual({ ok: false, error: "No se pudo cobrar. Probá de nuevo." });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/pagos");
  });

  it("deshace esos pagos", async () => {
    mocks.voidManualPayments.mockResolvedValue(1);
    await expect(undoPaymentsAction(["pay-1"])).resolves.toEqual({ ok: true });
    expect(mocks.voidManualPayments).toHaveBeenCalledWith(CTX, ["pay-1"]);
  });

  it("si ya no se puede deshacer, lo dice", async () => {
    mocks.voidManualPayments.mockResolvedValue(0);
    await expect(undoPaymentsAction(["pay-1"])).resolves.toEqual({ ok: false, error: "No se pudo deshacer. El pago sigue registrado." });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/pagos");
  });

  it.each([[[]], ["appt-1"], [[""]], [[1]]])("pedido inválido %j: no llega al dominio", async (ids) => {
    expect((await collectBalancesAction(ids as string[])).ok).toBe(false);
    expect((await undoPaymentsAction(ids as string[])).ok).toBe(false);
    expect(mocks.collectAppointmentBalances).not.toHaveBeenCalled();
    expect(mocks.voidManualPayments).not.toHaveBeenCalled();
  });
});
