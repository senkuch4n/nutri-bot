import { beforeEach, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  $transaction: vi.fn(), $queryRaw: vi.fn(),
  agenda: { findFirst: vi.fn() },
  agendaAbsence: { findFirst: vi.fn(), findUniqueOrThrow: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
  appointment: { findMany: vi.fn(), update: vi.fn(), delete: vi.fn() },
  availabilityException: { update: vi.fn(), delete: vi.fn() },
  outboundMessage: { create: vi.fn() },
}));
vi.mock("../index", () => ({ prisma: db }));

import { getActiveAgendaAbsence, listAgendaAbsences, previewAgendaAbsence, removeAgendaAbsence, saveAgendaAbsence } from "./absences";

const tenant = { tenantId: "tenant" };
const scope = { ...tenant, agendaId: "agenda" };
const range = { startsOn: "2027-01-01", endsOn: "2027-01-20" };
const civil = (day: string) => new Date(`${day}T00:00:00.000Z`);
const row = { id: "absence", startsOn: civil(range.startsOn), endsOn: civil(range.endsOn) };
const existing = {
  id: "existing", startsAt: new Date("2027-01-21T02:00:00Z"), endsAt: new Date("2027-01-21T02:30:00Z"),
  status: "CONFIRMED", patient: { name: "Example patient" }, service: { name: "Consultation" },
};

beforeEach(() => {
  vi.resetAllMocks();
  db.$transaction.mockImplementation((run) => run(db));
  db.$queryRaw.mockResolvedValue([{ id: 1 }]);
  db.agenda.findFirst.mockResolvedValue({ id: scope.agendaId, tenantId: scope.tenantId, professional: { timezone: "America/Argentina/Buenos_Aires" } });
  db.appointment.findMany.mockResolvedValue([]);
  db.agendaAbsence.create.mockImplementation(async ({ data }) => ({ id: row.id, ...data }));
  db.agendaAbsence.update.mockImplementation(async ({ data }) => ({ id: row.id, ...data }));
  db.agendaAbsence.findUniqueOrThrow.mockResolvedValue(row);
  db.agendaAbsence.findMany.mockResolvedValue([row]);
});

it("looks up inclusive civil dates in the tenant's primary agenda", async () => {
  db.agendaAbsence.findFirst.mockImplementation(async ({ where }) =>
    row.startsOn <= where.startsOn.lte && row.endsOn >= where.endsOn.gte ? row : null);
  db.agendaAbsence.findMany.mockImplementation(async ({ where }) => {
    expect(where).toMatchObject(scope);
    return row.endsOn >= where.endsOn.gte ? [row] : [];
  });
  await expect(getActiveAgendaAbsence(tenant, new Date("2027-01-01T02:59:59Z"))).resolves.toBeNull();
  await expect(getActiveAgendaAbsence(tenant, new Date("2027-01-01T03:00:00Z"))).resolves.toEqual({ endsOn: range.endsOn });
  await expect(getActiveAgendaAbsence(tenant, new Date("2027-01-21T02:59:59Z"))).resolves.toEqual({ endsOn: range.endsOn });
  await expect(getActiveAgendaAbsence(tenant, new Date("2027-01-21T03:00:00Z"))).resolves.toBeNull();
  expect(db.agenda.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { ...tenant, isPrimary: true } }));
  expect(db.agendaAbsence.create).not.toHaveBeenCalled();
  expect(db.outboundMessage.create).not.toHaveBeenCalled();
});

it("extends an active range across overlaps and consecutive days, but stops at the first open civil day", async () => {
  const ranges = [
    ["2027-01-01", "2027-01-20"],
    ["2027-01-15", "2027-01-21"],
    ["2027-01-20", "2027-01-20"], // contained; must not shorten the chain
    ["2027-01-22", "2027-01-24"],
    ["2027-01-26", "2027-01-31"], // Jan 25 is open
  ].map(([starts, ends]) => ({ startsOn: civil(starts!), endsOn: civil(ends!) }));
  db.agendaAbsence.findFirst.mockImplementation(async ({ where }) => ranges
    .filter((range) => range.startsOn <= where.startsOn.lte && range.endsOn >= where.endsOn.gte)
    .sort((a, b) => b.endsOn.getTime() - a.endsOn.getTime())[0] ?? null);
  db.agendaAbsence.findMany.mockImplementation(async ({ where }) => {
    expect(where).toMatchObject(scope);
    return ranges.filter((range) => range.endsOn >= where.endsOn.gte);
  });

  await expect(getActiveAgendaAbsence(tenant, new Date("2027-01-21T02:59:59Z"))).resolves.toEqual({ endsOn: "2027-01-24" });
  expect(db.agendaAbsence.findMany).toHaveBeenCalledTimes(1);
  expect(db.agendaAbsence.findMany).toHaveBeenCalledWith(expect.objectContaining({ orderBy: { startsOn: "asc" } }));
  await expect(getActiveAgendaAbsence(tenant, new Date("2027-01-25T03:00:00Z"))).resolves.toBeNull();
  await expect(getActiveAgendaAbsence(tenant, new Date("2027-01-26T03:00:00Z"))).resolves.toEqual({ endsOn: "2027-01-31" });
  expect(db.agendaAbsence.update).not.toHaveBeenCalled();
  expect(db.outboundMessage.create).not.toHaveBeenCalled();
});

it.each([
  { startsOn: "2027-01-20", endsOn: "2027-01-19" },
  { startsOn: "2027-02-30", endsOn: "2027-03-01" },
])("rejects invalid ranges before reading or writing (%o)", async (draft) => {
  await expect(previewAgendaAbsence(tenant, draft)).rejects.toThrow("absence:invalid_date_range");
  await expect(saveAgendaAbsence(tenant, draft)).rejects.toThrow("absence:invalid_date_range");
  expect(db.$transaction).not.toHaveBeenCalled();
  expect(db.agenda.findFirst).not.toHaveBeenCalled();
  expect(db.agendaAbsence.create).not.toHaveBeenCalled();
  expect(db.agendaAbsence.update).not.toHaveBeenCalled();
});

it("previews local inclusive boundaries, then requires reconfirmation for a newly booked slot under the scheduling lock", async () => {
  db.appointment.findMany.mockResolvedValue([existing]);
  const preview = await previewAgendaAbsence(tenant, range);
  expect(preview.appointments).toEqual([existing]);
  expect(db.appointment.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: {
    ...scope, status: { in: ["CONFIRMED", "AWAITING_PAYMENT"] },
    startsAt: { lt: new Date("2027-01-21T03:00:00Z") }, endsAt: { gt: new Date("2027-01-01T03:00:00Z") },
  } }));
  await expect(saveAgendaAbsence(tenant, range)).resolves.toEqual({ kind: "confirmation_required", ...preview });
  const added = { ...existing, id: "added", status: "AWAITING_PAYMENT" };
  db.appointment.findMany.mockResolvedValue([existing, added]);
  const next = await saveAgendaAbsence(tenant, { ...range, acknowledged: preview.acknowledgement });
  expect(next).toMatchObject({ kind: "confirmation_required", appointments: [existing, added] });
  expect(db.agendaAbsence.create).not.toHaveBeenCalled();
  expect(db.$queryRaw.mock.calls[0]?.[0].join("")).toContain("FOR UPDATE OF p");
  expect(db.$queryRaw.mock.calls[0]?.[1]).toBe(tenant.tenantId);
  expect(db.$queryRaw.mock.invocationCallOrder.at(-1)!).toBeLessThan(db.appointment.findMany.mock.invocationCallOrder.at(-1)!);
  if (next.kind !== "confirmation_required") throw new Error("Expected reconfirmation");
  await expect(saveAgendaAbsence(tenant, { ...range, acknowledged: next.acknowledgement })).resolves.toEqual({
    kind: "saved", absence: { id: row.id, ...range },
  });
  expect(db.agendaAbsence.create).toHaveBeenCalledTimes(1);
  expect(db.agendaAbsence.create).toHaveBeenCalledWith({ data: { ...scope, startsOn: row.startsOn, endsOn: row.endsOn } });
  expect(db.appointment.update).not.toHaveBeenCalled();
  expect(db.appointment.delete).not.toHaveBeenCalled();
  expect(db.outboundMessage.create).not.toHaveBeenCalled();
});

it("lists, edits to one day, and removes an absence by its tenant and agenda, without touching exceptions", async () => {
  await expect(listAgendaAbsences(tenant)).resolves.toEqual([{ id: row.id, ...range }]);
  expect(db.agendaAbsence.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: scope }));
  const single = { startsOn: range.endsOn, endsOn: range.endsOn };
  await expect(saveAgendaAbsence(tenant, { id: row.id, ...single })).resolves.toEqual({
    kind: "saved", absence: { id: row.id, ...single },
  });
  expect(db.agendaAbsence.update).toHaveBeenCalledWith({ where: { id: row.id, ...scope }, data: {
    startsOn: row.endsOn, endsOn: row.endsOn,
  } });
  await removeAgendaAbsence(tenant, row.id);
  expect(db.agendaAbsence.delete).toHaveBeenCalledWith({ where: { id: row.id, ...scope } });
  expect(db.$queryRaw).toHaveBeenCalledTimes(2);
  expect(db.$queryRaw.mock.invocationCallOrder.at(-1)!).toBeLessThan(db.agendaAbsence.delete.mock.invocationCallOrder[0]!);
  expect(db.availabilityException.update).not.toHaveBeenCalled();
  expect(db.availabilityException.delete).not.toHaveBeenCalled();
});

it("does not preview or update an absence outside the resolved tenant and agenda", async () => {
  const foreign = new Error("Record not found");
  db.agendaAbsence.findUniqueOrThrow.mockRejectedValue(foreign);
  const draft = { id: "foreign", ...range };
  await expect(previewAgendaAbsence(tenant, draft)).rejects.toBe(foreign);
  await expect(saveAgendaAbsence(tenant, draft)).rejects.toBe(foreign);
  expect(db.agendaAbsence.findUniqueOrThrow).toHaveBeenCalledTimes(2);
  expect(db.agendaAbsence.findUniqueOrThrow).toHaveBeenLastCalledWith({ where: { id: draft.id, ...scope }, select: { id: true } });
  expect(db.appointment.findMany).not.toHaveBeenCalled();
  expect(db.agendaAbsence.update).not.toHaveBeenCalled();
});
