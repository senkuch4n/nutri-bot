import { messages } from "@nutri-bot/core";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  load: vi.fn(), save: vi.fn(), patient: vi.fn(), absence: vi.fn(), record: vi.fn(), markHandedOff: vi.fn(), outbox: vi.fn(), updatePatient: vi.fn(),
}));
vi.mock("@nutri-bot/db", () => ({ prisma: { outboundMessage: { create: mocks.outbox }, patient: { update: mocks.updatePatient } } }));
vi.mock("@nutri-bot/db/domain", () => ({
  getTenantAccess: async () => ({ mode: "full", reason: "not_enrolled" }),
  findOrCreatePatientByJid: mocks.patient,
  findPatientByJidOrThrow: mocks.patient,
  recordInquiryMessage: mocks.record,
  markBotAiQuestionHandedOff: mocks.markHandedOff,
  getTenantProfessional: () => ({ timezone: "America/Argentina/Buenos_Aires" }),
}));
vi.mock("@nutri-bot/db/domain/conversationState", () => ({
  findConversationState: mocks.load,
  loadOrInitializeConversationState: mocks.load,
  saveConversationState: mocks.save,
}));
vi.mock("@nutri-bot/db/domain/tenantScope", () => ({
  resolveTenantSchedulingContext: () => ({ professional: { phoneJid: "fake-professional" } }),
}));
vi.mock("./tenant", () => ({}));
vi.mock("@nutri-bot/db/domain/absences", () => ({ getActiveAgendaAbsence: mocks.absence }));
vi.mock("./booking", () => ({}));
vi.mock("./ai/ask", () => ({}));
vi.mock("./ai/runtime", () => ({ getBotAiRuntime: () => null }));
vi.mock("./logger", () => ({ logger: {} }));

import { handleIncoming } from "./conversation";

const tenant = { tenantId: "clinic-a" };
const jid = "fake-patient";
const lastDay = new Date("2027-01-21T02:59:00Z"); // Jan 20 at 23:59 in Buenos Aires
const returnDay = new Date("2027-01-21T03:00:00Z");
const notice = "¡Hola! La nutricionista no está atendiendo hasta el 20 de enero inclusive. Retoma la atención a partir del 21 de enero. Mientras tanto, podés consultar los próximos turnos disponibles por acá.";
const saved = "Guardé tu consulta. No esperes una respuesta antes del 21 de enero.";
const send = vi.fn();
let state: { step: string; context: object; updatedAt: Date };
let clock: Date;
const incoming = (text: string) => handleIncoming(jid, text, send, { now: clock, afterHours: { enabled: true, start: "22:00", end: "09:00" } }, tenant);

beforeEach(() => {
  vi.resetAllMocks();
  clock = lastDay;
  state = { step: "DORMANT", context: {}, updatedAt: lastDay };
  mocks.load.mockImplementation(() => state);
  mocks.save.mockImplementation((_tenant, _jid, step, context) => { state = { step, context, updatedAt: clock }; });
  mocks.patient.mockResolvedValue({ id: "p1", name: "Ana", phone: "123" });
  mocks.absence.mockImplementation((_tenant, at) => at < returnDay ? { endsOn: "2027-01-20" } : null);
  mocks.record.mockResolvedValue({ inquiry: { id: "deferred", receivedAfterHours: false } });
});

it("shows the exact notice with the first menu, only once, and returns to the usual greeting", async () => {
  await incoming("turno");
  await incoming("menú");
  expect(send.mock.calls).toEqual([[`${notice}\n\n${messages.MENU}`], [messages.MENU]]);
  expect(mocks.absence.mock.calls).toEqual([[tenant, lastDay]]);
  clock = returnDay;
  state.step = "DORMANT";
  await incoming("turno");
  expect(send.mock.calls.at(-1)).toEqual([messages.welcomeBack("Ana")]);
  expect(mocks.record).not.toHaveBeenCalled();
  expect(mocks.outbox).not.toHaveBeenCalled();
});

it("keeps onboarding and shows the notice when the first menu is sent", async () => {
  mocks.patient.mockResolvedValue({ id: "p1", name: null });
  await incoming("turno");
  await incoming("Ana");
  expect(send.mock.calls).toEqual([[messages.ASK_NAME], [`${notice}\n\n${messages.MENU}`]]);
  expect(mocks.updatePatient).toHaveBeenCalledWith({ where: { id: "p1", ...tenant }, data: { name: "Ana" } });
});

it("defers a handoff during absence even at night, and does not alert on a daytime continuation", async () => {
  state.step = "MENU";
  await incoming("0");
  await incoming("Necesito una consulta");
  expect(send.mock.calls).toEqual([["Escribí tu consulta y la dejo pendiente. No esperes una respuesta antes del 21 de enero."], [saved]]);
  expect(mocks.record.mock.calls).toEqual([[tenant, { patientId: "p1", at: lastDay, text: "Necesito una consulta", afterHours: true, deferred: true, inquiryId: undefined }]]);
  expect(mocks.outbox).not.toHaveBeenCalled();
  clock = new Date("2027-01-21T12:00:00Z");
  state.updatedAt = clock;
  await incoming("Un detalle más");
  expect(mocks.record.mock.calls.at(-1)?.[1]).toMatchObject({ inquiryId: "deferred", deferred: false, afterHours: false });
  expect(mocks.outbox).not.toHaveBeenCalled();
  expect(send).toHaveBeenCalledTimes(2);
});

it("defers a question handed off during the day, without sending an immediate alert", async () => {
  clock = new Date("2027-01-20T12:00:00Z");
  state = { step: "AWAIT_QUESTION", context: { lastQuestion: "¿Qué puedo comer?", lastQuestionLogId: "question" }, updatedAt: clock };
  await incoming("0");
  expect(mocks.record.mock.calls).toEqual([[tenant, {
    patientId: "p1", at: clock, text: expect.stringContaining("¿Qué puedo comer?"),
    afterHours: false, deferred: true, inquiryId: null,
  }]]);
  expect(mocks.markHandedOff.mock.calls).toEqual([[{ id: "question", patientId: "p1", ...tenant, at: clock }]]);
  expect(send.mock.calls).toEqual([[saved]]);
  expect(mocks.outbox).not.toHaveBeenCalled();
});

it("rechecks absence for text in a previously open inquiry", async () => {
  state = { step: "AWAIT_INQUIRY", context: { inquiryId: "previous", alerted: true, confirmed: true }, updatedAt: clock };
  await incoming("Otro mensaje");
  expect(mocks.record.mock.calls).toEqual([[tenant, { patientId: "p1", at: lastDay, text: "Otro mensaje", afterHours: true, deferred: true, inquiryId: "previous" }]]);
  expect(send.mock.calls).toEqual([[saved]]);
  expect(mocks.outbox).not.toHaveBeenCalled();
});
