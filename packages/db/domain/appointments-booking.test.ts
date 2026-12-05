import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  enqueue: vi.fn(),
  prisma: {
    $transaction: vi.fn(), $queryRaw: vi.fn(),
    agenda: { findFirst: vi.fn() },
    service: { findUnique: vi.fn() },
    patient: { findUnique: vi.fn(), updateMany: vi.fn() },
    availabilityRule: { findMany: vi.fn() }, availabilityException: { findMany: vi.fn() },
    agendaAbsence: { findMany: vi.fn() },
    appointment: { findMany: vi.fn(), create: vi.fn() },
  },
}));
vi.mock("../index", () => ({ prisma: mocks.prisma, Prisma: {} }));
vi.mock("./outbox", () => ({ enqueueMessage: mocks.enqueue }));
import { createAppointment, SlotUnavailableError } from "./appointments";
import { checkSlotAvailable, getAvailableSlotsForService } from "./availability";

const T = { tenantId: "legacy-tenant" };

describe("booking with the existing availability domain", () => {
  let service: any;
  let appointments: any[];
  let patient: { tenantId: string | null; whatsappJid: string; name: string; phone: string };
  const params = { patientId: "patient", serviceId: "service", startsAt: new Date("2026-10-05T15:00:00Z"), createdBy: "PATIENT" as const };
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-02T12:00:00Z"));
    service = { id: "service", name: "Consultation", active: true, durationMin: 30, price: 10000, requiresDeposit: false, depositKind: null, depositValue: null };
    service.tenantId = "legacy-tenant";
    patient = { tenantId: "legacy-tenant", whatsappJid: "fake-patient", name: "Test", phone: "fake" };
    appointments = [];
    const pro = { timezone: "America/Argentina/Buenos_Aires", phoneJid: "fake-pro" };
    mocks.prisma.agenda.findFirst.mockResolvedValue({ id: "legacy-agenda", tenantId: "legacy-tenant", professionalId: 1, professional: pro });
    mocks.prisma.service.findUnique.mockImplementation(async ({ where }) => where.id === service.id && where.tenantId === service.tenantId ? service : null);
    mocks.prisma.patient.findUnique.mockImplementation(async ({ where }) => where.tenantId === patient.tenantId ? patient : null);
    mocks.prisma.availabilityRule.findMany.mockResolvedValue([{ weekday: 1, startTime: "09:00", endTime: "18:00", active: true }]);
    mocks.prisma.availabilityException.findMany.mockResolvedValue([]);
    mocks.prisma.agendaAbsence.findMany.mockResolvedValue([]);
    mocks.prisma.appointment.findMany.mockImplementation(async () => appointments.filter((a) => ["CONFIRMED", "AWAITING_PAYMENT"].includes(a.status)));
    mocks.prisma.appointment.create.mockImplementation(async ({ data }) => {
      const appointment = { id: `appointment-${appointments.length}`, ...data };
      appointments.push(appointment);
      return appointment;
    });
    // Model transactions acquiring the shared calendar lock, without a real DB.
    let previous: Promise<unknown> = Promise.resolve();
    mocks.prisma.$transaction.mockImplementation((fn) => {
      const next = previous.then(() => fn(mocks.prisma));
      previous = next.catch(() => {});
      return next;
    });
  });
  afterEach(() => vi.useRealTimers());

  it("confirms a service without a deposit and enqueues normal notifications", async () => {
    const appointment = await createAppointment(T, params);
    expect(appointment).toMatchObject({ tenantId: "legacy-tenant", agendaId: "legacy-agenda", status: "CONFIRMED" });
    expect(mocks.prisma.patient.findUnique).toHaveBeenCalledWith({ where: { id: "patient", tenantId: "legacy-tenant" } });
    expect(mocks.prisma.service.findUnique).toHaveBeenCalledWith({ where: { id: "service", tenantId: "legacy-tenant" } });
    expect(appointment.needsGoogleSync).toBe(true);
    expect(mocks.enqueue).toHaveBeenCalledTimes(2);
    // HU-019 (T4): reservar desarchiva a la paciente.
    expect(mocks.prisma.patient.updateMany).toHaveBeenCalledWith({
      where: { id: "patient", tenantId: "legacy-tenant", archivedAt: { not: null } },
      data: { archivedAt: null },
    });
  });

  it("rejects a previously offered slot after an absence is saved, without booking side effects", async () => {
    const query = { serviceId: params.serviceId, from: params.startsAt, to: params.startsAt };
    await expect(getAvailableSlotsForService(T, query)).resolves.toEqual([params.startsAt]);
    const day = new Date("2026-10-05T00:00:00Z");
    mocks.prisma.agendaAbsence.findMany.mockResolvedValue([{ startsOn: day, endsOn: day }]);

    await expect(createAppointment(T, params)).rejects.toBeInstanceOf(SlotUnavailableError);
    expect(appointments).toEqual([]);
    expect(mocks.prisma.appointment.create).not.toHaveBeenCalled();
    expect(mocks.prisma.patient.updateMany).not.toHaveBeenCalled();
    expect(mocks.enqueue).not.toHaveBeenCalled();
    expect(mocks.prisma.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.prisma.agendaAbsence.findMany.mock.invocationCallOrder.at(-1)!,
    );
  });

  it("fails closed without the original primary agenda before touching booking data", async () => {
    mocks.prisma.agenda.findFirst.mockResolvedValue(null);
    await expect(createAppointment(T, params)).rejects.toThrow("tenant_scope:tenant_scope_missing");
    expect(mocks.prisma.appointment.create).not.toHaveBeenCalled();
    expect(mocks.prisma.patient.updateMany).not.toHaveBeenCalled();
    expect(mocks.enqueue).not.toHaveBeenCalled();
    expect(appointments).toEqual([]);
  });

  it.each(["other-tenant", null])("rejects a patient or service owned by %s without writes", async (tenantId) => {
    patient.tenantId = tenantId;
    await expect(createAppointment(T, params)).rejects.toThrow(/^La paciente no pertenece al consultorio\.$/);
    patient.tenantId = "legacy-tenant";
    service.tenantId = tenantId;
    await expect(createAppointment(T, params)).rejects.toThrow(/^El servicio no pertenece al consultorio\.$/);
    expect(mocks.prisma.appointment.create).not.toHaveBeenCalled();
    expect(mocks.prisma.patient.updateMany).not.toHaveBeenCalled();
    expect(mocks.enqueue).not.toHaveBeenCalled();
    expect(appointments).toEqual([]);
  });

  it("holds a deposit reservation without confirming or syncing Google", async () => {
    Object.assign(service, { requiresDeposit: true, depositKind: "PERCENT", depositValue: 30 });
    const appointment = await createAppointment(T, params);
    expect(appointment.status).toBe("AWAITING_PAYMENT");
    expect(appointment.needsGoogleSync).toBe(false);
    expect(mocks.enqueue).not.toHaveBeenCalled();
    expect(mocks.prisma.patient.updateMany).toHaveBeenCalledWith({
      where: { id: "patient", tenantId: "legacy-tenant", archivedAt: { not: null } },
      data: { archivedAt: null },
    });
    expect(await checkSlotAvailable(T, params)).toBe(false);
    expect(mocks.prisma.appointment.findMany).toHaveBeenLastCalledWith({
      where: {
        tenantId: "legacy-tenant", agendaId: "legacy-agenda",
        status: { in: ["CONFIRMED", "AWAITING_PAYMENT"] },
        startsAt: { lt: new Date("2026-10-05T15:30:00Z") }, endsAt: { gt: params.startsAt },
      },
      select: { startsAt: true, endsAt: true },
    });
    appointment.status = "CANCELLED";
    expect(await checkSlotAvailable(T, params)).toBe(true);
  });

  it.each([null, 0, NaN, 101])("rejects invalid percent value %s before creating an appointment", async (depositValue) => {
    Object.assign(service, { requiresDeposit: true, depositKind: "PERCENT", depositValue });
    await expect(createAppointment(T, params)).rejects.toThrow("seña válida");
    expect(mocks.prisma.appointment.create).not.toHaveBeenCalled();
  });

  it("rejects a missing deposit kind", async () => {
    Object.assign(service, { requiresDeposit: true, depositValue: 30 });
    await expect(createAppointment(T, params)).rejects.toThrow("seña válida");
    expect(mocks.prisma.appointment.create).not.toHaveBeenCalled();
  });

  it("allows only one of two patients competing for the same slot", async () => {
    const results = await Promise.allSettled([createAppointment(T, params), createAppointment(T, { ...params, patientId: "other-patient" })]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: expect.any(SlotUnavailableError) });
    expect(mocks.prisma.appointment.create).toHaveBeenCalledTimes(1);
    // HU-019: solo la reserva que entró desarchiva; la rechazada no escribe.
    expect(mocks.prisma.patient.updateMany).toHaveBeenCalledTimes(1);
    expect(mocks.prisma.$queryRaw).toHaveBeenCalledTimes(2);
    expect(mocks.prisma.$queryRaw.mock.calls[0]?.[0].join("")).toContain("FOR UPDATE OF p");
    expect(mocks.prisma.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(mocks.prisma.appointment.findMany.mock.invocationCallOrder[0]!);
  });
});
