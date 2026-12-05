import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  prisma: {
    $transaction: vi.fn(),
    $executeRaw: vi.fn(),
    patientInquiry: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
      groupBy: vi.fn(),
      count: vi.fn(),
    },
    outboundMessage: { create: vi.fn() },
    agenda: { findFirst: vi.fn() },
    agendaAbsence: { findFirst: vi.fn() },
    patient: { findFirst: vi.fn() },
  },
}));
vi.mock("../index", () => ({ prisma: mocks.prisma }));

import {
  INQUIRY_MESSAGE_MAX,
  countInquiriesByStatus,
  countPendingInquiries,
  enqueueAfterHoursDigest,
  listInquiries,
  markInquiryAnswered,
  recordInquiryMessage,
} from "./inquiries";

const T = { tenantId: "legacy-tenant" };
const primaryAgenda = (professional: unknown) => ({ id: "legacy-agenda", tenantId: "legacy-tenant", professionalId: 1, professional });
const TZ = "America/Argentina/Buenos_Aires";
const PRO = {
  id: 1,
  timezone: TZ,
  phoneJid: "5491100000000@s.whatsapp.net",
  afterHoursEnabled: true,
  afterHoursStart: "22:00",
  afterHoursEnd: "09:00",
};
const NIGHT_NOW = new Date("2026-10-03T02:10:00Z"); // 23:10 en BA
const DAY_NOW = new Date("2026-10-03T12:05:00Z"); // 09:05 en BA

function row(id: string, name: string | null, phone: string, receivedAt: Date) {
  return { id, receivedAt, patient: { name, phone } };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.prisma.agenda.findFirst.mockResolvedValue(primaryAgenda(PRO));
  mocks.prisma.patient.findFirst.mockResolvedValue({ id: "p1" });
  mocks.prisma.agendaAbsence.findFirst.mockResolvedValue(null);
  mocks.prisma.$transaction.mockImplementation((fn: (tx: typeof mocks.prisma) => unknown) => fn(mocks.prisma));
});

describe("enqueueAfterHoursDigest", () => {
  it("pauses during absence without marking unrelated eligible inquiries; resumes their usual digest at return", async () => {
    const now = new Date("2027-01-20T12:00:00Z");
    const returning = new Date("2027-01-21T12:00:00Z");
    mocks.prisma.agendaAbsence.findFirst.mockResolvedValueOnce({ id: "off", startsOn: new Date("2027-01-01"), endsOn: new Date("2027-01-20") });
    mocks.prisma.patientInquiry.findMany.mockResolvedValue([row("older", "Ana", "123", NIGHT_NOW)]);
    mocks.prisma.outboundMessage.create.mockResolvedValue({ id: "usual-digest" });
    mocks.prisma.patientInquiry.updateMany.mockResolvedValue({ count: 1 });

    await expect(enqueueAfterHoursDigest(T, { now })).resolves.toEqual({ digested: 0, outboundId: null });
    expect(mocks.prisma.outboundMessage.create).not.toHaveBeenCalled();
    expect(mocks.prisma.patientInquiry.updateMany).not.toHaveBeenCalled();
    await expect(enqueueAfterHoursDigest(T, { now: returning })).resolves.toEqual({ digested: 1, outboundId: "usual-digest" });
    expect(mocks.prisma.patientInquiry.findMany.mock.calls).toEqual([[expect.objectContaining({
      where: expect.objectContaining({ receivedAfterHours: true, patient: T }),
    })]]);
    expect(mocks.prisma.patientInquiry.updateMany.mock.calls).toEqual([[{
      where: { id: { in: ["older"] }, digestedAt: null, patient: T }, data: { digestedAt: returning },
    }]]);
  });

  it("dentro de la franja no hace nada", async () => {
    await expect(enqueueAfterHoursDigest(T, { now: NIGHT_NOW })).resolves.toEqual({ digested: 0, outboundId: null });
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });

  it("fuera de la franja con 2 consultas encola UN resumen a phoneJid y las marca", async () => {
    mocks.prisma.patientInquiry.findMany.mockResolvedValue([
      row("i1", "Ana", "5491111111111", new Date("2026-10-03T02:10:00Z")),
      row("i2", "Bruno", "5492222222222", new Date("2026-10-03T04:00:00Z")),
    ]);
    mocks.prisma.outboundMessage.create.mockResolvedValue({ id: "out1" });
    mocks.prisma.patientInquiry.updateMany.mockResolvedValue({ count: 2 });

    await expect(enqueueAfterHoursDigest(T, { now: DAY_NOW })).resolves.toEqual({ digested: 2, outboundId: "out1" });

    expect(mocks.prisma.outboundMessage.create).toHaveBeenCalledTimes(1);
    const data = mocks.prisma.outboundMessage.create.mock.calls[0]![0].data;
    expect(data.tenantId).toBe("legacy-tenant");
    expect(data.kind).toBe("PROFESSIONAL_ALERT");
    expect(data.toJid).toBe(PRO.phoneJid);
    expect(data.body).toContain("• Ana (23:10)");
    expect(data.body).toContain("• Bruno (01:00)");
    expect(data.body).toContain("2 consultas");
    expect(mocks.prisma.patientInquiry.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ["i1", "i2"] }, digestedAt: null, patient: { tenantId: "legacy-tenant" } },
      data: { digestedAt: DAY_NOW },
    });
    const where = mocks.prisma.patientInquiry.findMany.mock.calls[0]![0].where;
    expect(where).toMatchObject({ status: "PENDING", receivedAfterHours: true, digestedAt: null, receivedAt: { lte: DAY_NOW } });
    expect(where.patientId).toBeUndefined();
    expect(where.patient).toEqual({ tenantId: "legacy-tenant" });
  });

  it("sin agenda original no lee ni modifica consultas ni encola", async () => {
    mocks.prisma.agenda.findFirst.mockResolvedValue(null);
    await expect(enqueueAfterHoursDigest(T, { now: DAY_NOW })).rejects.toThrow("tenant_scope:tenant_scope_missing");
    expect(mocks.prisma.patientInquiry.findMany).not.toHaveBeenCalled();
    expect(mocks.prisma.patientInquiry.updateMany).not.toHaveBeenCalled();
    expect(mocks.prisma.outboundMessage.create).not.toHaveBeenCalled();
  });

  it("sin consultas no crea ni marca nada", async () => {
    mocks.prisma.patientInquiry.findMany.mockResolvedValue([]);
    await expect(enqueueAfterHoursDigest(T, { now: DAY_NOW })).resolves.toEqual({ digested: 0, outboundId: null });
    expect(mocks.prisma.outboundMessage.create).not.toHaveBeenCalled();
    expect(mocks.prisma.patientInquiry.updateMany).not.toHaveBeenCalled();
  });

  it("con phoneJid nulo no encola, pero las marca como resumidas", async () => {
    mocks.prisma.agenda.findFirst.mockResolvedValue(primaryAgenda({ ...PRO, phoneJid: null }));
    mocks.prisma.patientInquiry.findMany.mockResolvedValue([row("i1", "Ana", "549", NIGHT_NOW)]);
    mocks.prisma.patientInquiry.updateMany.mockResolvedValue({ count: 1 });
    await expect(enqueueAfterHoursDigest(T, { now: DAY_NOW })).resolves.toEqual({ digested: 1, outboundId: null });
    expect(mocks.prisma.outboundMessage.create).not.toHaveBeenCalled();
    expect(mocks.prisma.patientInquiry.updateMany).toHaveBeenCalledTimes(1);
  });

  it("alertJid reemplaza a phoneJid, y alertJid null no encola", async () => {
    mocks.prisma.patientInquiry.findMany.mockResolvedValue([row("i1", "Ana", "549", NIGHT_NOW)]);
    mocks.prisma.patientInquiry.updateMany.mockResolvedValue({ count: 1 });
    mocks.prisma.outboundMessage.create.mockResolvedValue({ id: "out9" });

    await enqueueAfterHoursDigest(T, { now: DAY_NOW, alertJid: "5490000000099@s.whatsapp.net" });
    expect(mocks.prisma.outboundMessage.create.mock.calls[0]![0].data.toJid).toBe("5490000000099@s.whatsapp.net");

    mocks.prisma.outboundMessage.create.mockClear();
    await expect(enqueueAfterHoursDigest(T, { now: DAY_NOW, alertJid: null })).resolves.toEqual({ digested: 1, outboundId: null });
    expect(mocks.prisma.outboundMessage.create).not.toHaveBeenCalled();
  });

  it("scope.patientIds llega al where y config reemplaza la franja", async () => {
    mocks.prisma.patientInquiry.findMany.mockResolvedValue([]);
    // Con config 08:00→10:00, las 09:05 son "de noche" → no consulta nada.
    await enqueueAfterHoursDigest(T, { now: DAY_NOW, config: { enabled: true, start: "08:00", end: "10:00" } });
    expect(mocks.prisma.patientInquiry.findMany).not.toHaveBeenCalled();

    await enqueueAfterHoursDigest(T, { now: DAY_NOW, scope: { patientIds: ["p1", "p2"] } });
    expect(mocks.prisma.patientInquiry.findMany.mock.calls[0]![0].where.patientId).toEqual({ in: ["p1", "p2"] });
  });

  it("si updateMany marca menos filas que las leídas, rechaza (la transacción revierte)", async () => {
    mocks.prisma.patientInquiry.findMany.mockResolvedValue([
      row("i1", "Ana", "549", NIGHT_NOW),
      row("i2", "Bruno", "548", NIGHT_NOW),
    ]);
    mocks.prisma.outboundMessage.create.mockResolvedValue({ id: "out1" });
    mocks.prisma.patientInquiry.updateMany.mockResolvedValue({ count: 1 });
    await expect(enqueueAfterHoursDigest(T, { now: DAY_NOW })).rejects.toThrow();
  });
});

describe("recordInquiryMessage", () => {
  const at = new Date("2026-10-03T02:12:00Z");

  it("con inquiryId de la sesión y UPDATE = 1 la agrega, sin crear", async () => {
    mocks.prisma.$executeRaw.mockResolvedValue(1);
    mocks.prisma.patientInquiry.findFirst.mockResolvedValue({ id: "i1", body: "a\nb" });
    const r = await recordInquiryMessage(T, { patientId: "p1", text: " b ", at, afterHours: true, inquiryId: "i1" });
    expect(r).toEqual({ inquiry: { id: "i1", body: "a\nb" }, created: false });
    expect(mocks.prisma.patientInquiry.create).not.toHaveBeenCalled();
    // El texto viaja como parámetro, con el salto de línea adelante y ya recortado.
    const [strings, ...values] = mocks.prisma.$executeRaw.mock.calls[0]!;
    expect((strings as string[]).join("?")).toContain(
      `"lastMessageAt" = (?::timestamptz AT TIME ZONE 'UTC'), "updatedAt" = (?::timestamptz AT TIME ZONE 'UTC')`,
    );
    expect(values.slice(1, 3)).toEqual([at, expect.any(Date)]);
    expect(values).toContain("\nb");
    expect(values).toContain("i1");
    expect(values).toContain("p1");
  });

  it("a deferred message cannot join a digest-eligible pending inquiry", async () => {
    // No matching update with the absence-specific eligibility guard.
    mocks.prisma.$executeRaw.mockImplementation((strings: TemplateStringsArray, ...values: unknown[]) =>
      strings.join("?").includes('"digestedAt" IS NOT NULL') && values.includes(true) ? 0 : 1);
    mocks.prisma.patientInquiry.findFirst.mockResolvedValue({ id: "eligible" });
    const pending = { id: "deferred", status: "PENDING", body: "nuevo", receivedAfterHours: false, digestedAt: null };
    mocks.prisma.patientInquiry.create.mockResolvedValue(pending);
    await expect(recordInquiryMessage(T, { patientId: "p1", text: "nuevo", at, afterHours: true, inquiryId: "eligible", deferred: true }))
      .resolves.toEqual({ inquiry: pending, created: true });
    expect(mocks.prisma.patientInquiry.findFirst).not.toHaveBeenCalled();
    expect(mocks.prisma.patientInquiry.create.mock.calls).toEqual([[{
      data: { patientId: "p1", body: "nuevo", receivedAt: at, lastMessageAt: at, receivedAfterHours: false },
    }]]);
    expect(mocks.prisma.outboundMessage.create).not.toHaveBeenCalled();
    expect(mocks.prisma.patientInquiry.updateMany).not.toHaveBeenCalled();
  });

  it("sin inquiryId, de noche, agrega a la consulta nocturna sin resumir", async () => {
    mocks.prisma.patientInquiry.findFirst.mockResolvedValue({ id: "tonight" });
    mocks.prisma.$executeRaw.mockResolvedValue(1);
    mocks.prisma.patientInquiry.findFirst.mockResolvedValue({ id: "tonight" });
    const r = await recordInquiryMessage(T, { patientId: "p1", text: "otra", at, afterHours: true });
    expect(r.created).toBe(false);
    expect(r.inquiry.id).toBe("tonight");
    expect(mocks.prisma.patientInquiry.findFirst.mock.calls[0]![0].where).toEqual({
      patientId: "p1",
      status: "PENDING",
      receivedAfterHours: true,
      digestedAt: null,
      patient: { tenantId: "legacy-tenant" },
    });
    expect(mocks.prisma.patientInquiry.create).not.toHaveBeenCalled();
  });

  it("de día crea una nueva con receivedAfterHours false y las dos fechas = at", async () => {
    mocks.prisma.patientInquiry.create.mockResolvedValue({ id: "new" });
    const r = await recordInquiryMessage(T, { patientId: "p1", text: "hola", at, afterHours: false });
    expect(r).toEqual({ inquiry: { id: "new" }, created: true });
    expect(mocks.prisma.patientInquiry.findFirst).not.toHaveBeenCalled();
    expect(mocks.prisma.patient.findFirst).toHaveBeenCalledWith({ where: { id: "p1", tenantId: "legacy-tenant" }, select: { id: true } });
    expect(mocks.prisma.patientInquiry.create).toHaveBeenCalledWith({
      data: { patientId: "p1", body: "hola", receivedAt: at, lastMessageAt: at, receivedAfterHours: false },
    });
  });

  it("si la de la sesión ya se respondió (UPDATE = 0) crea una nueva", async () => {
    mocks.prisma.$executeRaw.mockResolvedValue(0);
    mocks.prisma.patientInquiry.create.mockResolvedValue({ id: "new" });
    const r = await recordInquiryMessage(T, { patientId: "p1", text: "hola", at, afterHours: false, inquiryId: "old" });
    expect(r.created).toBe(true);
    expect(mocks.prisma.patientInquiry.create).toHaveBeenCalledTimes(1);
  });

  it("recorta a INQUIRY_MESSAGE_MAX", async () => {
    mocks.prisma.patientInquiry.create.mockResolvedValue({ id: "new" });
    await recordInquiryMessage(T, { patientId: "p1", text: "x".repeat(5000), at, afterHours: false });
    expect(INQUIRY_MESSAGE_MAX).toBe(4000);
    expect(mocks.prisma.patientInquiry.create.mock.calls[0]![0].data.body).toHaveLength(4000);
  });

  it("texto vacío lanza", async () => {
    await expect(recordInquiryMessage(T, { patientId: "p1", text: "   ", at, afterHours: false })).rejects.toThrow();
  });
});

describe("markInquiryAnswered", () => {
  it("count 1 → answered", async () => {
    mocks.prisma.patientInquiry.updateMany.mockResolvedValue({ count: 1 });
    const at = new Date();
    await expect(markInquiryAnswered(T, "i1", at)).resolves.toBe("answered");
    expect(mocks.prisma.patientInquiry.updateMany).toHaveBeenCalledWith({
      where: { id: "i1", status: "PENDING", patient: { tenantId: "legacy-tenant" } },
      data: { status: "ANSWERED", answeredAt: at },
    });
  });
  it("count 0 con fila → already_answered", async () => {
    mocks.prisma.patientInquiry.updateMany.mockResolvedValue({ count: 0 });
    mocks.prisma.patientInquiry.findFirst.mockResolvedValue({ id: "i1" });
    await expect(markInquiryAnswered(T, "i1")).resolves.toBe("already_answered");
  });
  it("count 0 sin fila → not_found", async () => {
    mocks.prisma.patientInquiry.updateMany.mockResolvedValue({ count: 0 });
    mocks.prisma.patientInquiry.findFirst.mockResolvedValue(null);
    await expect(markInquiryAnswered(T, "i1")).resolves.toBe("not_found");
  });
});

describe("countInquiriesByStatus", () => {
  it("completa con 0 los estados sin filas", async () => {
    mocks.prisma.patientInquiry.groupBy.mockResolvedValue([{ status: "PENDING", _count: { _all: 3 } }]);
    await expect(countInquiriesByStatus(T)).resolves.toEqual({ PENDING: 3, ANSWERED: 0 });
  });
});

describe("HU-025: consultas del consultorio del contexto", () => {
  const B = { tenantId: "tenant-b" };
  it("un paciente de otro consultorio no registra consulta ni toca filas", async () => {
    mocks.prisma.patient.findFirst.mockResolvedValue(null);
    await expect(recordInquiryMessage(B, { patientId: "p-a", text: "hola", at: DAY_NOW, afterHours: false, inquiryId: "i-a" }))
      .rejects.toThrow("paciente no encontrado");
    expect(mocks.prisma.$executeRaw).not.toHaveBeenCalled();
    expect(mocks.prisma.patientInquiry.create).not.toHaveBeenCalled();
  });
  it("el UPDATE de agregado exige que el paciente sea del consultorio", async () => {
    mocks.prisma.$executeRaw.mockResolvedValue(0);
    mocks.prisma.patientInquiry.create.mockResolvedValue({ id: "new" });
    await recordInquiryMessage(B, { patientId: "p1", text: "x", at: DAY_NOW, afterHours: false, inquiryId: "i1" });
    const [strings, ...values] = mocks.prisma.$executeRaw.mock.calls[0]!;
    expect((strings as string[]).join("?")).toContain('"Patient"."tenantId" = ?');
    expect(values).toContain("tenant-b");
  });
  it("listados y conteos filtran por el paciente del tenant", async () => {
    mocks.prisma.patientInquiry.findMany.mockResolvedValue([]);
    mocks.prisma.patientInquiry.groupBy.mockResolvedValue([]);
    mocks.prisma.patientInquiry.count.mockResolvedValue(0);
    await listInquiries(B);
    await countInquiriesByStatus(B);
    await countPendingInquiries(B);
    for (const [arg] of mocks.prisma.patientInquiry.findMany.mock.calls) expect(arg.where.patient).toEqual({ tenantId: "tenant-b" });
    expect(mocks.prisma.patientInquiry.groupBy.mock.calls[0]![0].where).toEqual({ patient: { tenantId: "tenant-b" } });
    expect(mocks.prisma.patientInquiry.count.mock.calls[0]![0].where).toEqual({ status: "PENDING", patient: { tenantId: "tenant-b" } });
  });
  it("marcar respondida una consulta de otro consultorio da not_found", async () => {
    mocks.prisma.patientInquiry.updateMany.mockResolvedValue({ count: 0 });
    mocks.prisma.patientInquiry.findFirst.mockResolvedValue(null);
    await expect(markInquiryAnswered(B, "i-a")).resolves.toBe("not_found");
    expect(mocks.prisma.patientInquiry.findFirst).toHaveBeenCalledWith({ where: { id: "i-a", patient: { tenantId: "tenant-b" } }, select: { id: true } });
  });
});
