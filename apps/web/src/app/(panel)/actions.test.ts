// HU-017b-1 (SDD 4.6, 9-1): "Nuevo turno" no pisa el nombre de una paciente existente ni la duplica.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AGENDA_TEXT, PHONE_INPUT_TEXT } from "@nutri-bot/core";

const mocks = vi.hoisted(() => {
  class SlotUnavailableError extends Error {}
  class InvalidBookingReasonError extends Error {}
  class RescheduleError extends Error {
    constructor(readonly code: string) {
      super(code);
    }
  }
  return {
    revalidatePath: vi.fn(),
    findUnique: vi.fn(),
    findService: vi.fn(),
    findMany: vi.fn(),
    groupBy: vi.fn(),
    consultationGroupBy: vi.fn(),
    update: vi.fn(),
    upsert: vi.fn(),
    createAppointment: vi.fn(),
    setAppointmentStatus: vi.fn(),
    cancelAppointment: vi.fn(),
    updateAppointmentReason: vi.fn(),
    findOrCreatePatient: vi.fn(),
    getTenantProfessional: vi.fn(async () => ({ timezone: "America/Argentina/Buenos_Aires" })),
    requireTenantContext: vi.fn(),
    SlotUnavailableError,
    InvalidBookingReasonError,
    RescheduleError,
    getRescheduleSlots: vi.fn(),
    rescheduleAppointment: vi.fn(),
  };
});

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@nutri-bot/db", () => ({
  prisma: {
    patient: { findUnique: mocks.findUnique, findMany: mocks.findMany, update: mocks.update, upsert: mocks.upsert },
    appointment: { groupBy: mocks.groupBy },
    consultation: { groupBy: mocks.consultationGroupBy },
    service: { findUnique: mocks.findService },
  },
}));
vi.mock("@nutri-bot/db/domain", () => ({
  enqueueReminderNow: vi.fn(),
  getAppointmentReminderStatus: vi.fn(),
  getTenantProfessional: mocks.getTenantProfessional,
  getRescheduleSlots: mocks.getRescheduleSlots,
  rescheduleAppointment: mocks.rescheduleAppointment,
  RescheduleError: mocks.RescheduleError,
}));
vi.mock("@/lib/appointments", () => ({
  cancelAppointment: mocks.cancelAppointment,
  createAppointment: mocks.createAppointment,
  setAppointmentStatus: mocks.setAppointmentStatus,
  updateAppointmentReason: mocks.updateAppointmentReason,
  SlotUnavailableError: mocks.SlotUnavailableError,
  InvalidBookingReasonError: mocks.InvalidBookingReasonError,
}));
vi.mock("@/lib/tenant-context", () => ({ requireTenantContext: mocks.requireTenantContext }));
vi.mock("@/lib/patients", () => ({
  findOrCreatePatient: mocks.findOrCreatePatient,
  phoneToJid: (phone: string) => `${phone.replace(/\D/g, "")}@s.whatsapp.net`,
}));

import {
  cancelAppointmentAction,
  createAppointmentAction,
  getRescheduleSlotsAction,
  listAppointmentPatientsAction,
  rescheduleAppointmentAction,
  saveAppointmentReasonAction,
  setStatusAction,
} from "./actions";

const T = AGENDA_TEXT.create;
const STARTS = "2026-10-08T13:00:00.000Z";

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

const CTX = {
  userId: "u-a", tenantId: "legacy-tenant", agendaId: "legacy-agenda", professionalId: 1,
  access: { kind: "member", tenantId: "legacy-tenant", role: "OWNER" },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireTenantContext.mockResolvedValue(CTX);
  mocks.groupBy.mockResolvedValue([]);
  mocks.consultationGroupBy.mockResolvedValue([]);
  mocks.findService.mockResolvedValue({ id: "svc-1" });
  mocks.createAppointment.mockResolvedValue({ id: "appt-1" });
  mocks.findOrCreatePatient.mockResolvedValue({ id: "pat-new" });
});

describe("createAppointmentAction, paciente existente", () => {
  it("usa el patientId y no toca la paciente", async () => {
    mocks.findUnique.mockResolvedValue({ id: "pat-1", whatsappJid: "5493515552345@s.whatsapp.net" });
    const res = await createAppointmentAction(
      { ok: false },
      form({ patientId: "pat-1", serviceId: "svc-1", startsAt: STARTS, reason: "" }),
    );
    expect(res).toEqual({ ok: true });
    expect(mocks.createAppointment).toHaveBeenCalledWith(CTX, {
      patientId: "pat-1",
      serviceId: "svc-1",
      startsAt: new Date(STARTS),
      createdBy: "PROFESSIONAL",
      reason: null,
    });
    expect(mocks.findOrCreatePatient).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.upsert).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/pacientes"); // HU-019: crear el turno desarchiva
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/turnos"); // HU-021
  });

  it("paciente inexistente o un canal → patientGone, sin crear el turno", async () => {
    mocks.findUnique.mockResolvedValueOnce(null);
    expect(await createAppointmentAction({ ok: false }, form({ patientId: "x", serviceId: "svc-1", startsAt: STARTS }))).toEqual({
      ok: false,
      error: T.patientGone,
    });
    mocks.findUnique.mockResolvedValueOnce({ id: "ch", whatsappJid: "120363@newsletter" });
    expect(await createAppointmentAction({ ok: false }, form({ patientId: "ch", serviceId: "svc-1", startsAt: STARTS }))).toEqual({
      ok: false,
      error: T.patientGone,
    });
    expect(mocks.createAppointment).not.toHaveBeenCalled();
  });
});

describe("createAppointmentAction, paciente nueva", () => {
  it("normaliza el teléfono escrito a mano y crea la paciente", async () => {
    mocks.findUnique.mockResolvedValue(null);
    const res = await createAppointmentAction(
      { ok: false },
      form({ patientName: " Lucía Pérez ", patientPhone: "351 555 2345", serviceId: "svc-1", startsAt: STARTS, tenantId: "foreign" }),
    );
    expect(res).toEqual({ ok: true });
    expect(mocks.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId_whatsappJid: { whatsappJid: "5493515552345@s.whatsapp.net", tenantId: "legacy-tenant" } } }),
    );
    expect(mocks.findOrCreatePatient).toHaveBeenCalledWith(CTX, { phone: "5493515552345", name: "Lucía Pérez" });
    expect(mocks.createAppointment).toHaveBeenCalledWith(CTX, expect.objectContaining({ patientId: "pat-new" }));
  });

  it("no revela datos de la paciente cuando la escritura choca con la unicidad global", async () => {
    mocks.findUnique.mockResolvedValueOnce(null);
    mocks.findOrCreatePatient.mockRejectedValueOnce(Object.assign(new Error("private details"), { code: "P2002" }));
    const result = await createAppointmentAction({ ok: false }, form({
      patientName: "Lucía", patientPhone: "351 555 2345", serviceId: "svc-1", startsAt: STARTS,
    }));
    expect(result).toEqual({ ok: false, error: "Ese número ya está registrado" });
    expect(mocks.findUnique).toHaveBeenCalledTimes(1);
    expect(mocks.createAppointment).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("no crea una paciente si el servicio no pertenece al consultorio original", async () => {
    mocks.findUnique.mockResolvedValue(null);
    mocks.findService.mockResolvedValueOnce(null);
    const result = await createAppointmentAction({ ok: false }, form({
      patientName: "Lucía Pérez", patientPhone: "351 555 2345", serviceId: "foreign", startsAt: STARTS,
    }));
    expect(result).toEqual({ ok: false, error: T.genericError });
    expect(mocks.findService).toHaveBeenCalledWith({ where: { id: "foreign", tenantId: "legacy-tenant" }, select: { id: true } });
    expect(mocks.findOrCreatePatient).not.toHaveBeenCalled();
    expect(mocks.createAppointment).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("número que ya es de otra paciente → existingPatient, sin escribir nada", async () => {
    mocks.findUnique.mockResolvedValue({
      id: "pat-9",
      name: "María José Gómez",
      phone: "5493515552345",
      whatsappJid: "5493515552345@s.whatsapp.net",
      archivedAt: null,
    });
    const res = await createAppointmentAction(
      { ok: false },
      form({ patientName: "Lucía Pérez", patientPhone: "0351 15 555 2345", serviceId: "svc-1", startsAt: STARTS }),
    );
    expect(res).toEqual({
      ok: false,
      error: "Ese número es de María José Gómez",
      existingPatient: { id: "pat-9", name: "María José Gómez", label: "María José Gómez", archived: false },
    });
    expect(mocks.findOrCreatePatient).not.toHaveBeenCalled();
    expect(mocks.createAppointment).not.toHaveBeenCalled();
  });

  it("HU-019: número de una archivada → aviso de archivada y existingPatient.archived, sin crear turno", async () => {
    mocks.findUnique.mockResolvedValue({
      id: "pat-7",
      name: "Ana López",
      phone: "5491155551234",
      whatsappJid: "5491155551234@s.whatsapp.net",
      archivedAt: new Date("2026-10-01T12:00:00Z"),
    });
    const res = await createAppointmentAction(
      { ok: false },
      form({ patientName: "Ana", patientPhone: "11 5555-1234", serviceId: "svc-1", startsAt: STARTS }),
    );
    expect(res).toEqual({
      ok: false,
      error: "Ese número es de Ana López, que está archivada.",
      existingPatient: { id: "pat-7", name: "Ana López", label: "Ana López", archived: true },
    });
    expect(mocks.findOrCreatePatient).not.toHaveBeenCalled();
    expect(mocks.createAppointment).not.toHaveBeenCalled();
  });

  it("validaciones: teléfono, nombre y servicio", async () => {
    expect(
      await createAppointmentAction(
        { ok: false },
        form({ patientName: "Lucía", patientPhone: "555 2345", serviceId: "svc-1", startsAt: STARTS }),
      ),
    ).toEqual({ ok: false, error: PHONE_INPUT_TEXT.invalid });
    expect(
      await createAppointmentAction(
        { ok: false },
        form({ patientName: "Lucía", patientPhone: "", serviceId: "svc-1", startsAt: STARTS }),
      ),
    ).toEqual({ ok: false, error: PHONE_INPUT_TEXT.empty });
    expect(
      await createAppointmentAction(
        { ok: false },
        form({ patientName: " ", patientPhone: "351 555 2345", serviceId: "svc-1", startsAt: STARTS }),
      ),
    ).toEqual({ ok: false, error: T.nameRequired });
    expect(
      await createAppointmentAction({ ok: false }, form({ patientId: "pat-1", startsAt: STARTS })),
    ).toEqual({ ok: false, error: T.serviceRequired });
    expect(mocks.findOrCreatePatient).not.toHaveBeenCalled();
    expect(mocks.createAppointment).not.toHaveBeenCalled();
  });
});

describe("createAppointmentAction, errores del dominio", () => {
  beforeEach(() => {
    mocks.findUnique.mockResolvedValue({ id: "pat-1", whatsappJid: "5493515552345@s.whatsapp.net" });
  });
  const send = () =>
    createAppointmentAction({ ok: false }, form({ patientId: "pat-1", serviceId: "svc-1", startsAt: STARTS }));

  it("horario ocupado → slotGone", async () => {
    mocks.createAppointment.mockRejectedValue(new mocks.SlotUnavailableError("x"));
    expect(await send()).toEqual({ ok: false, error: T.slotGone });
  });
  it("motivo inválido → su mensaje", async () => {
    mocks.createAppointment.mockRejectedValue(new mocks.InvalidBookingReasonError("Motivo muy largo"));
    expect(await send()).toEqual({ ok: false, error: "Motivo muy largo" });
  });
  it("otro error → genericError, sin revalidar", async () => {
    mocks.createAppointment.mockRejectedValue(new Error("db"));
    expect(await send()).toEqual({ ok: false, error: T.genericError });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("listAppointmentPatientsAction", () => {
  it("descarta canales, pone los con nombre primero y devuelve solo los campos del tipo", async () => {
    const createdAt = new Date("2026-01-01T00:00:00Z");
    mocks.findMany.mockResolvedValue([
      { id: "u1", name: null, phone: "5493510000001", whatsappJid: "5493510000001@s.whatsapp.net", createdAt, appointments: [] },
      { id: "n1", name: "Zoe Ruiz", phone: "5493510000002", whatsappJid: "5493510000002@s.whatsapp.net", createdAt, appointments: [] },
      { id: "c1", name: null, phone: "120363", whatsappJid: "120363@newsletter", createdAt, appointments: [] },
      { id: "n2", name: "Ana Díaz", phone: "93127792677049", whatsappJid: "93127792677049@lid", createdAt, appointments: [] },
    ]);
    const rows = await listAppointmentPatientsAction();
    expect(rows.map((r) => r.id)).toEqual(["n2", "n1", "u1"]);
    expect(Object.keys(rows[0]!).sort()).toEqual(
      ["ageYears", "contactKind", "id", "initials", "name", "phoneDigits", "phoneLabel", "recentAt", "searchName", "stage", "statusLine"].sort(),
    );
    expect(rows[0]).toMatchObject({ name: "Ana Díaz", contactKind: "hidden", phoneLabel: null, statusLine: "Sin turno" });
    expect(rows[1]).toMatchObject({ phoneLabel: "+54 9 351 000-0002", phoneDigits: "5493510000002" });
  });

  it("recentAt: el último turno ya pasado (no cancelado) o el alta, el que sea más nuevo", async () => {
    const old = new Date("2026-01-01T00:00:00Z");
    const fresh = new Date("2026-10-28T00:00:00Z");
    mocks.findMany.mockResolvedValue([
      { id: "seen", name: "Ana Díaz", phone: "5493510000001", whatsappJid: "5493510000001@s.whatsapp.net", createdAt: old, appointments: [] },
      { id: "new", name: "Bea Gil", phone: "5493510000002", whatsappJid: "5493510000002@s.whatsapp.net", createdAt: fresh, appointments: [] },
      { id: "none", name: "Cami Paz", phone: "5493510000003", whatsappJid: "5493510000003@s.whatsapp.net", createdAt: old, appointments: [] },
    ]);
    mocks.groupBy.mockResolvedValue([
      { patientId: "seen", _max: { startsAt: new Date("2026-10-20T13:00:00Z") } },
      { patientId: "new", _max: { startsAt: new Date("2026-03-01T13:00:00Z") } },
    ]);
    const rows = await listAppointmentPatientsAction();
    const byId = Object.fromEntries(rows.map((r) => [r.id, r.recentAt]));
    expect(byId).toEqual({
      seen: "2026-10-20T13:00:00.000Z",
      new: "2026-10-28T00:00:00.000Z",
      none: "2026-01-01T00:00:00.000Z",
    });
    const args = mocks.groupBy.mock.calls[0]![0];
    expect(args.by).toEqual(["patientId"]);
    expect(args.where.status).toEqual({ not: "CANCELLED" });
    expect(args.where.startsAt.lt).toBeInstanceOf(Date);
  });

  it("edad, etapa y última consulta, para distinguir a dos con el mismo nombre", async () => {
    const createdAt = new Date("2026-01-01T00:00:00Z");
    const yearsAgo = new Date(Date.UTC(new Date().getUTCFullYear() - 34, 0, 1));
    mocks.findMany.mockResolvedValue([
      { id: "r1", name: "Rocío Paz", phone: "5493510000001", whatsappJid: "5493510000001@s.whatsapp.net", createdAt, birthDate: yearsAgo, appointments: [] },
      { id: "r2", name: "Rocío Paz", phone: "5493510000002", whatsappJid: "5493510000002@s.whatsapp.net", createdAt, birthDate: null, appointments: [] },
    ]);
    mocks.consultationGroupBy.mockResolvedValue([{ patientId: "r1", _max: { consultedAt: new Date() } }]);
    const [r1, r2] = await listAppointmentPatientsAction();
    expect(r1).toMatchObject({ ageYears: 34, stage: "in_progress", initials: "RP", statusLine: "Sin turno · Última consulta hoy" });
    expect(r2).toMatchObject({ ageYears: null, stage: "dropped", statusLine: "Sin turno" });
    expect(mocks.consultationGroupBy.mock.calls[0]![0].where).toEqual({
      tenantId: "legacy-tenant",
      patient: { tenantId: "legacy-tenant", archivedAt: null },
    });
  });

  it("HU-019: pide solo activas y, si igual llega una archivada, core la descarta", async () => {
    const createdAt = new Date("2026-01-01T00:00:00Z");
    mocks.findMany.mockResolvedValue([
      { id: "a1", name: "Ana López", phone: "5493510000003", whatsappJid: "5493510000003@s.whatsapp.net", createdAt, archivedAt: new Date(), appointments: [] },
      { id: "n1", name: "Zoe Ruiz", phone: "5493510000002", whatsappJid: "5493510000002@s.whatsapp.net", createdAt, archivedAt: null, appointments: [] },
    ]);
    const rows = await listAppointmentPatientsAction();
    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { tenantId: "legacy-tenant", archivedAt: null } }));
    expect(mocks.findMany.mock.calls[0]![0].select.archivedAt).toBe(true);
    expect(rows.map((r) => r.id)).toEqual(["n1"]);
  });
});

describe("HU-021: las actions del turno revalidan /turnos", () => {
  it("setStatusAction ok → revalida el calendario y la lista de turnos", async () => {
    mocks.setAppointmentStatus.mockResolvedValue({
      appointment: { patientId: "pat-1" },
      consultation: null,
      removedEmptyConsultation: false,
    });
    expect(await setStatusAction("appt-1", "COMPLETED")).toEqual({ ok: true, consultation: null });
    expect(mocks.setAppointmentStatus).toHaveBeenCalledWith(CTX, { id: "appt-1", status: "COMPLETED" });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/turnos");
  });

  it("setStatusAction con error del dominio → mensaje y sin revalidar", async () => {
    mocks.setAppointmentStatus.mockRejectedValue(new Error("db down"));
    expect(await setStatusAction("appt-1", "NO_SHOW")).toEqual({ ok: false, error: "No se pudo actualizar el turno." });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("cancelAppointmentAction ok → revalida el calendario y la lista de turnos", async () => {
    mocks.cancelAppointment.mockResolvedValue(undefined);
    expect(await cancelAppointmentAction("appt-1")).toEqual({ ok: true });
    expect(mocks.cancelAppointment).toHaveBeenCalledWith(CTX, { id: "appt-1", by: "PROFESSIONAL", reason: undefined });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/turnos");
  });

  it("saveAppointmentReasonAction ok → también revalida /turnos", async () => {
    mocks.updateAppointmentReason.mockResolvedValue({ patientId: "pat-1", reason: "Control" });
    expect(await saveAppointmentReasonAction("appt-1", "Control")).toEqual({ ok: true, reason: "Control" });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/turnos");
  });
});

describe("HU-022: reprogramar un turno", () => {
  it("getRescheduleSlotsAction → ISO ordenados del día", async () => {
    mocks.getRescheduleSlots.mockResolvedValue([
      new Date("2026-11-05T16:00:00.000Z"),
      new Date("2026-11-05T14:00:00.000Z"),
    ]);
    expect(await getRescheduleSlotsAction("appt-1", "2026-11-05")).toEqual({
      ok: true,
      slots: ["2026-11-05T14:00:00.000Z", "2026-11-05T16:00:00.000Z"],
    });
    expect(mocks.getRescheduleSlots).toHaveBeenCalledWith(CTX, { appointmentId: "appt-1", dayKey: "2026-11-05" });
  });

  it.each(["", "05/11/2026", "2026-02-30"])("getRescheduleSlotsAction con día inválido (%j) → error sin consultar", async (day) => {
    expect(await getRescheduleSlotsAction("appt-1", day)).toEqual({ ok: false, error: "Elegí un día válido." });
    expect(mocks.getRescheduleSlots).not.toHaveBeenCalled();
  });

  it("getRescheduleSlotsAction con error del dominio → mensaje", async () => {
    mocks.getRescheduleSlots.mockRejectedValue(new Error("db down"));
    expect(await getRescheduleSlotsAction("appt-1", "2026-11-05")).toEqual({
      ok: false,
      error: "No se pudieron cargar los horarios. Probá de nuevo.",
    });
  });

  it("S4: rescheduleAppointmentAction ok → start/end nuevos y revalida calendario, turnos, avisos y ficha", async () => {
    mocks.rescheduleAppointment.mockResolvedValue({
      patientId: "pat-1",
      startsAt: new Date("2026-11-05T14:00:00.000Z"),
      endsAt: new Date("2026-11-05T14:45:00.000Z"),
    });
    expect(await rescheduleAppointmentAction("appt-1", "2026-11-05T14:00:00.000Z")).toEqual({
      ok: true,
      start: "2026-11-05T14:00:00.000Z",
      end: "2026-11-05T14:45:00.000Z",
    });
    expect(mocks.rescheduleAppointment).toHaveBeenCalledWith(CTX, { id: "appt-1", startsAt: new Date("2026-11-05T14:00:00.000Z") });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/turnos");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/avisos");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/pacientes/pat-1", "layout");
  });

  it("rescheduleAppointmentAction con fecha inválida → error sin llamar al dominio", async () => {
    expect(await rescheduleAppointmentAction("appt-1", "mañana")).toEqual({ ok: false, error: "Elegí un horario válido." });
    expect(mocks.rescheduleAppointment).not.toHaveBeenCalled();
  });

  it.each([
    ["SLOT_TAKEN", "Ese horario ya no está libre. Elegí otro."],
    ["NOT_RESCHEDULABLE", "Este turno ya no se puede reprogramar."],
    ["SAME_TIME", "El turno ya está en ese horario."],
  ])("S4/S5: RescheduleError %s → %j y sin revalidar", async (code, error) => {
    mocks.rescheduleAppointment.mockRejectedValue(new mocks.RescheduleError(code));
    expect(await rescheduleAppointmentAction("appt-1", "2026-11-05T14:00:00.000Z")).toEqual({ ok: false, error });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("rescheduleAppointmentAction con otro error → mensaje genérico", async () => {
    mocks.rescheduleAppointment.mockRejectedValue(new Error("db down"));
    expect(await rescheduleAppointmentAction("appt-1", "2026-11-05T14:00:00.000Z")).toEqual({
      ok: false,
      error: "No se pudo reprogramar el turno. Probá de nuevo.",
    });
  });
});

describe("HU-025: el consultorio sale del contexto, nunca del formulario", () => {
  it("createAppointmentAction ignora tenantId/agendaId/professionalId del form y pasa el contexto al dominio", async () => {
    mocks.findUnique.mockResolvedValue({ id: "pat-1", whatsappJid: "5493515552345@s.whatsapp.net" });
    await createAppointmentAction(
      { ok: false },
      form({ patientId: "pat-1", serviceId: "svc-1", startsAt: STARTS, tenantId: "tenant-b", agendaId: "agenda-b", professionalId: "9" }),
    );
    const [t, params] = mocks.createAppointment.mock.calls[0]!;
    expect(t).toBe(CTX);
    expect(params).not.toHaveProperty("tenantId");
    expect(mocks.findUnique.mock.calls[0]![0].where).toEqual({ id: "pat-1", tenantId: "legacy-tenant" });
  });

  it("paciente de otro consultorio → mismo error que inexistente (patientGone)", async () => {
    mocks.findUnique.mockResolvedValue(null); // el where con tenantId del contexto no la encuentra
    const res = await createAppointmentAction({ ok: false }, form({ patientId: "pat-de-b", serviceId: "svc-1", startsAt: STARTS }));
    expect(res).toEqual({ ok: false, error: T.patientGone });
    expect(mocks.createAppointment).not.toHaveBeenCalled();
  });

  it("sin contexto → error genérico y sin llamar al dominio", async () => {
    mocks.requireTenantContext.mockRejectedValue(new Error("tenant_access:no_context"));
    expect(await createAppointmentAction({ ok: false }, form({ patientId: "pat-1", serviceId: "svc-1", startsAt: STARTS })))
      .toEqual({ ok: false, error: T.genericError });
    expect(await cancelAppointmentAction("appt-1")).toEqual({ ok: false, error: "No se pudo cancelar el turno." });
    expect((await setStatusAction("appt-1", "COMPLETED")).ok).toBe(false);
    expect(mocks.createAppointment).not.toHaveBeenCalled();
    expect(mocks.cancelAppointment).not.toHaveBeenCalled();
    expect(mocks.setAppointmentStatus).not.toHaveBeenCalled();
  });

  it("turno de otro consultorio: el dominio (acotado por el contexto) lo trata como inexistente", async () => {
    mocks.cancelAppointment.mockRejectedValue(new Error("No record found"));
    expect(await cancelAppointmentAction("appt-de-b")).toEqual({ ok: false, error: "No se pudo cancelar el turno." });
    expect(mocks.cancelAppointment).toHaveBeenCalledWith(CTX, { id: "appt-de-b", by: "PROFESSIONAL", reason: undefined });
  });

  it("listAppointmentPatientsAction filtra pacientes y turnos por el tenant del contexto", async () => {
    mocks.findMany.mockResolvedValue([]);
    await listAppointmentPatientsAction();
    expect(mocks.findMany.mock.calls[0]![0].where).toEqual({ tenantId: "legacy-tenant", archivedAt: null });
    expect(mocks.groupBy.mock.calls[0]![0].where).toMatchObject({ tenantId: "legacy-tenant", patient: { tenantId: "legacy-tenant" } });
  });
});
