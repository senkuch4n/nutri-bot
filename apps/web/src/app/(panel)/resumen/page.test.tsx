// HU-025 (025b-2 M9): el Inicio arma todo con el consultorio del contexto.
import { describe, beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";

const mocks = vi.hoisted(() => ({
  ctx: vi.fn(), professional: vi.fn(), displayName: vi.fn(), listServices: vi.fn(), loadTurnos: vi.fn(),
  deferredDelete: vi.fn(), scheduleCancel: vi.fn(), cancelAction: vi.fn(), cancelAppointment: vi.fn(),
  revalidatePath: vi.fn(), refresh: vi.fn(), paymentModal: vi.fn(), info: vi.fn(),
  buttons: [] as { children?: ReactNode; onClick?: (e: unknown) => void }[],
  slots: [] as unknown[], cursor: 0,
}));
vi.mock("@/lib/tenant-context", () => ({ requirePageContext: mocks.ctx, requireTenantContext: mocks.ctx }));
// Lo que sigue es solo para el HomeClient real y cancelAppointmentAction (más abajo).
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useState: (initial: unknown) => {
    const i = mocks.cursor++;
    if (!(i in mocks.slots)) mocks.slots[i] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [mocks.slots[i], (next: unknown) => { mocks.slots[i] = next; }];
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("@nutri-bot/db", () => ({ prisma: {} }));
vi.mock("@/lib/appointments", () => ({ cancelAppointment: mocks.cancelAppointment }));
vi.mock("@/lib/patients", () => ({}));
vi.mock("@/components/confirm", () => ({ useConfirm: () => async () => true }));
vi.mock("@/lib/deferred-delete", () => ({ usePendingDeletions: () => new Set(), useDeferredDelete: () => mocks.deferredDelete }));
vi.mock("@/components/ui", () => ({
  cn: () => "",
  Button: (props: (typeof mocks.buttons)[number]) => {
    mocks.buttons.push(props);
    return null;
  },
}));
vi.mock("../actions", () => ({ cancelAppointmentAction: mocks.cancelAction }));
vi.mock("@/lib/notify", () => ({ notify: { info: mocks.info } }));
vi.mock("../appointment-cancel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../appointment-cancel")>()),
  useScheduleAppointmentCancel: () => mocks.scheduleCancel,
}));
vi.mock("../appointment-payment-modal", () => ({
  AppointmentPaymentModal: (props: unknown) => {
    mocks.paymentModal(props);
    return null;
  },
}));
vi.mock("../new-appointment-modal", () => ({ NewAppointmentModal: () => null }));
vi.mock("../turnos/appointment-detail-dialog", () => ({ AppointmentDetailDialog: () => null }));
vi.mock("../turnos/appointments-table", () => ({ StatusPill: () => null }));
vi.mock("@nutri-bot/db/domain", () => ({ getTenantProfessional: mocks.professional }));
vi.mock("@/lib/shell", () => ({ getProfessionalDisplayName: mocks.displayName }));
vi.mock("@/lib/services", () => ({ listServices: mocks.listServices }));
vi.mock("../turnos/data", () => ({ loadTurnos: mocks.loadTurnos }));
vi.mock("./home-client", () => ({ HomeClient: () => null }));

import HomePage from "./page";

const CTX_B = { userId: "u-b", tenantId: "tenant-b", agendaId: "agenda-b", professionalId: 7 };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.ctx.mockResolvedValue(CTX_B);
  mocks.professional.mockResolvedValue({ timezone: "UTC", currency: "ARS" });
  mocks.displayName.mockResolvedValue("Profesional B");
  mocks.listServices.mockResolvedValue([]);
  mocks.loadTurnos.mockResolvedValue([]);
});

it("profesional, nombre, servicios y turnos salen del tenant del contexto", async () => {
  const el = await HomePage();
  expect(mocks.professional).toHaveBeenCalledWith("tenant-b");
  expect(mocks.displayName).toHaveBeenCalledWith("tenant-b");
  expect(mocks.listServices).toHaveBeenCalledWith(CTX_B, { activeOnly: true });
  expect(mocks.loadTurnos).toHaveBeenCalledTimes(3);
  for (const call of mocks.loadTurnos.mock.calls) expect(call[0]).toBe(CTX_B);
  expect((el as { props: { greetingName: string } }).props.greetingName).toBe("Profesional");
});

it("sin contexto no lee nada", async () => {
  mocks.ctx.mockRejectedValue(new Error("NEXT_REDIRECT"));
  await expect(HomePage()).rejects.toThrow("NEXT_REDIRECT");
  expect(mocks.professional).not.toHaveBeenCalled();
  expect(mocks.loadTurnos).not.toHaveBeenCalled();
});

describe("turnos que esperan la seña", () => {
  const dto = {
    id: "appt-1", startsAt: "2026-10-12T13:00:00.000Z", endsAt: "2026-10-12T13:30:00.000Z",
    status: "AWAITING_PAYMENT" as const, cancelledBy: null, cancelReason: null, reason: null,
    price: 25000, priceSnapshot: "25000", approvedAmounts: [], depositAmount: "5000", googleSynced: false,
    service: { id: "s1", name: "Primera consulta" },
    patient: { id: "p1", name: "Ana (TEST)", phone: "5490000000031", whatsappJid: "5490000000031@s.whatsapp.net", archived: false },
    consultation: null,
  };

  async function renderHome() {
    const { HomeClient } = await vi.importActual<typeof import("./home-client")>("./home-client");
    mocks.cursor = 0;
    mocks.buttons = [];
    renderToStaticMarkup(
      <HomeClient greetingName={null} todayLabel="" today={[]} awaiting={[dto]} next={null}
        nowISO="2026-10-10T13:00:00.000Z" tz="UTC" currency="ARS" todayKey="2026-10-10" services={[]} />,
    );
  }

  async function click(label: string) {
    const { Children } = await import("react");
    const button = mocks.buttons.find((b) => Children.toArray(b.children).includes(label));
    expect(button, label).toBeDefined();
    button!.onClick!({});
    await Promise.resolve();
  }

  beforeEach(() => {
    mocks.slots = [];
    mocks.cancelAction.mockResolvedValue({ ok: true });
  });

  it("«Registrar seña» abre el pago en «Seña» con el monto de la seña", async () => {
    await renderHome();
    await click("Registrar seña");
    await renderHome();
    expect(mocks.paymentModal).toHaveBeenCalledWith(expect.objectContaining({
      appointment: expect.objectContaining({ id: "appt-1", defaultKind: "DEPOSIT", depositAmount: "5000", balanceAmount: "25000" }),
    }));
  });

  it("«Cancelar» pide cancelar solo si sigue esperando la seña, con «Deshacer» y aviso propio si no se pudo", async () => {
    await renderHome();
    await click("Cancelar");
    expect(mocks.scheduleCancel).not.toHaveBeenCalled();
    expect(mocks.deferredDelete).toHaveBeenCalledTimes(1);
    const options = mocks.deferredDelete.mock.calls[0]![0];
    expect(options).toMatchObject({
      key: "appointment-cancel:appt-1",
      guardUnload: true,
      errorMessage: "No se canceló el turno. Puede que haya cambiado mientras tanto: revisalo y probá de nuevo.",
    });
    expect(mocks.cancelAction).not.toHaveBeenCalled();
    await options.commit();
    expect(mocks.cancelAction).toHaveBeenCalledWith("appt-1", undefined, "AWAITING_PAYMENT");
    options.onCommitted();
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("«Cancelar» un turno que ya estaba cancelado lo dice, sin el aviso de error", async () => {
    mocks.cancelAction.mockResolvedValue({ ok: false, alreadyCancelled: true, error: "El turno ya estaba cancelado. No se mandó otro aviso." });
    await renderHome();
    await click("Cancelar");
    await expect(mocks.deferredDelete.mock.calls[0]![0].commit()).resolves.toEqual({ ok: true });
    expect(mocks.info).toHaveBeenCalledWith("El turno ya estaba cancelado. No se mandó otro aviso.");
  });

  it("si no se canceló nada, la action no informa éxito y refresca", async () => {
    const { cancelAppointmentAction } = await vi.importActual<typeof import("../actions")>("../actions");
    mocks.cancelAppointment.mockRejectedValue(Object.assign(new Error("x"), { code: "APPOINTMENT_NOT_CANCELLED" }));
    await expect(cancelAppointmentAction("appt-1", undefined, "AWAITING_PAYMENT")).resolves.toEqual({
      ok: false, error: "El turno cambió mientras tanto y no se canceló.",
    });
    expect(mocks.cancelAppointment).toHaveBeenCalledWith(CTX_B, {
      id: "appt-1", by: "PROFESSIONAL", reason: undefined, expectedStatus: "AWAITING_PAYMENT",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/turnos");
  });
});
