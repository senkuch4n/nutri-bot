// El portal web le dice al paciente "Escribí portal por WhatsApp" (PORTAL_TEXT): el bot manda el link en
// cualquier estado y deja la conversación como estaba. Sin WhatsApp ni base: pacientes, estado y token son
// el dominio real sobre tablas en memoria.
import { messages, resolveBotAiEnv } from "@nutri-bot/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BotAiProvider } from "./ai/provider";

const db = vi.hoisted(() => ({
  agenda: { findFirst: vi.fn() },
  patient: { findUnique: vi.fn(), findUniqueOrThrow: vi.fn(), upsert: vi.fn() },
  conversationState: { findUnique: vi.fn(), createMany: vi.fn(), updateMany: vi.fn() },
  service: { findUniqueOrThrow: vi.fn() },
}));
const mocks = vi.hoisted(() => ({
  professional: vi.fn(), access: vi.fn(), createAppointment: vi.fn(), respondAttendance: vi.fn(), recordInquiry: vi.fn(), askAi: vi.fn(),
}));
vi.mock("@nutri-bot/db", () => ({ prisma: db }));
vi.mock("../../../packages/db/index", () => ({ prisma: db }));
vi.mock("@nutri-bot/db/domain", async () => ({
  ...await import("../../../packages/db/domain/patients"),
  ...await import("../../../packages/db/domain/patientAuth"),
  getTenantProfessional: mocks.professional,
  createAppointment: mocks.createAppointment,
  respondToAppointmentAttendance: mocks.respondAttendance,
  recordInquiryMessage: mocks.recordInquiry,
  getTenantAiSettings: async () => ({ botDailyPerPatient: null, botDailyPerTenant: null }),
  getTenantAccess: mocks.access,
}));
vi.mock("@nutri-bot/db/domain/absences", () => ({ getActiveAgendaAbsence: async () => null }));
vi.mock("./booking", () => ({}));
vi.mock("./ai/ask", () => ({ answerQuestion: mocks.askAi }));
vi.mock("./ai/runtime", () => ({ getBotAiRuntime: () => null, getBotAiConfig: () => resolveBotAiEnv({}) }));
vi.mock("./logger", () => ({ logger: { error: vi.fn() } }));
import { createPatientToken } from "../../../packages/db/domain/patientAuth";
import { handleIncoming } from "./conversation";

type PatientRow = { id: string; tenantId: string; whatsappJid: string; name: string | null };
type StateRow = { tenantId: string; patientJid: string; step: string; context: object; updatedAt: Date };

const NOW = new Date("2026-11-27T15:00:00Z");
const STARTS_AT = new Date("2026-11-30T15:00:00Z");
const TZ = "America/Argentina/Buenos_Aires";
const JID = "5490000000001@s.whatsapp.net";
const A = { tenantId: "clinic-a" };
const B = { tenantId: "clinic-b" };
const PRO = { name: "Prof", title: null, timezone: TZ, currency: "ARS", botPaused: false, botAiEnabled: true };
const ATTENDANCE = { serviceName: "Consulta", startsAt: STARTS_AT, tz: TZ };
const opts = {
  now: NOW, aiProvider: {} as BotAiProvider, alertJid: null, afterHours: { enabled: false, start: "22:00", end: "09:00" },
};

let patients: PatientRow[];
let states: StateRow[];

const findPatient = (key: { tenantId: string; whatsappJid: string }) =>
  patients.find((p) => p.tenantId === key.tenantId && p.whatsappJid === key.whatsappJid) ?? null;
const findState = (key: { tenantId: string; patientJid: string }) =>
  states.find((s) => s.tenantId === key.tenantId && s.patientJid === key.patientJid) ?? null;

/** Deja la conversación con el consultorio A en ese paso y devuelve una copia de la tabla. */
function inState(step: string, context: object = {}, minutesAgo = 1): StateRow[] {
  states = [{ ...A, patientJid: JID, step, context, updatedAt: new Date(NOW.getTime() - minutesAgo * 60_000) }];
  return structuredClone(states);
}

/** Le escribe al número del consultorio y devuelve los mensajes que mandó el bot. */
async function say(text: string, clinic = A): Promise<string[]> {
  const send = vi.fn();
  await handleIncoming(JID, text, send, opts, clinic);
  return send.mock.calls.map(([body]) => body);
}

/** El mensaje de la opción 4, con el token de ese paciente y ese consultorio por 15 minutos. */
function portalMessage(patientId: string, { tenantId } = A): string {
  return messages.portalLink(`https://numa.test/portal/login?token=${createPatientToken({ patientId, tenantId }, 15)}`);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.stubEnv("AUTH_SECRET", "secreto-de-prueba");
  vi.stubEnv("AUTH_URL", "https://numa.test");
  patients = [{ id: "patient-a", ...A, whatsappJid: JID, name: "Ana" }];
  states = [];
  db.agenda.findFirst.mockImplementation(async ({ where: { tenantId } }) => ({
    id: `agenda-${tenantId}`, tenantId, professionalId: 1, professional: { timezone: TZ, phoneJid: null },
  }));
  db.patient.findUnique.mockImplementation(async ({ where }) => findPatient(where.tenantId_whatsappJid));
  db.patient.findUniqueOrThrow.mockImplementation(async ({ where }) => {
    const found = findPatient(where.tenantId_whatsappJid);
    if (!found) throw new Error("P2025");
    return found;
  });
  db.patient.upsert.mockImplementation(async ({ where, create }) => {
    const found = findPatient(where.tenantId_whatsappJid);
    if (found) return found;
    const created = { id: "new", name: null, ...create };
    patients.push(created);
    return created;
  });
  db.conversationState.findUnique.mockImplementation(async ({ where }) => findState(where.tenantId_patientJid));
  db.conversationState.createMany.mockImplementation(async ({ data }) => {
    if (findState(data)) return { count: 0 };
    states.push({ ...data, updatedAt: new Date() });
    return { count: 1 };
  });
  db.conversationState.updateMany.mockImplementation(async ({ where, data }) => {
    Object.assign(findState(where)!, data, { updatedAt: new Date() });
    return { count: 1 };
  });
  db.service.findUniqueOrThrow.mockResolvedValue({ name: "Consulta", requiresDeposit: false });
  mocks.professional.mockResolvedValue(PRO);
  mocks.access.mockResolvedValue({ mode: "full", reason: "not_enrolled" });
  mocks.createAppointment.mockResolvedValue({ id: "a2", status: "CONFIRMED", startsAt: STARTS_AT });
  mocks.respondAttendance.mockResolvedValue(ATTENDANCE);
  mocks.recordInquiry.mockResolvedValue({ inquiry: { id: "inq-1", receivedAfterHours: false } });
  mocks.askAi.mockResolvedValue({ reply: "Respuesta de la IA", turn: null });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("\"portal\" por WhatsApp", () => {
  it("paciente que nunca abrió una conversación: un solo mensaje, con el link, y sin guardar estado", async () => {
    expect(await say("Portal!")).toEqual([portalMessage("patient-a")]);
    expect(states).toEqual([]);
  });

  it.each([
    ["dormida", "DORMANT", {}, 1],
    ["vencida a mitad de una reserva", "BOOK_DAY", { serviceId: "s1", days: [{ dayKey: "2026-11-30", label: "Lunes" }] }, 60],
    ["en el modo pregunta", "AWAIT_QUESTION", { aiHistory: [], lastQuestion: "¿Cuánto sale?" }, 1],
  ])("conversación %s: manda el link y la deja como estaba", async (_name, step, context, minutesAgo) => {
    const before = inState(step, context, minutesAgo);
    expect(await say("portal")).toEqual([portalMessage("patient-a")]);
    expect(states).toEqual(before);
    expect(mocks.askAi).not.toHaveBeenCalled();
  });

  it("a mitad de una reserva: conserva el paso y los datos, y el \"sí\" que sigue reserva lo mismo", async () => {
    const before = inState("BOOK_CONFIRM", { serviceId: "s1", startsAt: STARTS_AT.toISOString(), reason: "Control" });
    expect(await say("portal")).toEqual([portalMessage("patient-a")]);
    expect(states).toEqual(before);
    expect(mocks.createAppointment).not.toHaveBeenCalled();

    expect(await say("sí")).toEqual([messages.bookingConfirmed(ATTENDANCE)]);
    expect(mocks.createAppointment.mock.calls).toEqual([[A, expect.objectContaining({
      patientId: "patient-a", serviceId: "s1", startsAt: STARTS_AT, reason: "Control",
    })]]);
  });

  it.each([["recién", 1], ["ayer", 24 * 60]])("asistencia pedida %s: sigue pendiente y el \"sí\" que sigue la confirma", async (_when, minutesAgo) => {
    const before = inState("CONFIRM_ATTENDANCE", { apptId: "a1" }, minutesAgo);
    expect(await say("portal")).toEqual([portalMessage("patient-a")]);
    expect(states).toEqual(before);
    expect(mocks.respondAttendance).not.toHaveBeenCalled();

    expect(await say("sí")).toEqual([messages.attendanceConfirmedThanks(ATTENDANCE)]);
    expect(mocks.respondAttendance.mock.calls).toEqual([[A, {
      id: "a1", whatsappJid: JID, attending: true, now: NOW, promptUpdatedAt: before[0]!.updatedAt,
    }]]);
  });

  it("consulta abierta: no se guarda como consulta; \"el portal no me anda\" sí, en la misma", async () => {
    const before = inState("AWAIT_INQUIRY", { inquiryId: "inq-1", alerted: true, confirmed: true });
    expect(await say("portal")).toEqual([portalMessage("patient-a")]);
    expect(states).toEqual(before);
    expect(mocks.recordInquiry).not.toHaveBeenCalled();

    expect(await say("el portal no me anda")).toEqual([]);
    expect(mocks.recordInquiry.mock.calls).toEqual([[A, expect.objectContaining({
      patientId: "patient-a", text: "el portal no me anda", inquiryId: "inq-1",
    })]]);
  });

  it.each([["DORMANT", []], ["MENU", [messages.NOT_UNDERSTOOD]]])("\"el portal no me anda\" no es el comando (%s)", async (step, replies) => {
    const before = inState(step);
    expect(await say("el portal no me anda")).toEqual(replies);
    expect(states).toEqual(before);
  });

  it("silencio, sin alta, solo para quien nunca escribió otra cosa ni fue cargado en el panel", async () => {
    // Un paciente de A que le escribe al número de B, y un número que no es paciente de nadie.
    const before = structuredClone(patients);
    expect(await say("portal", B)).toEqual([]);
    expect(patients).toEqual(before);
    patients = [];
    expect(await say("portal")).toEqual([]);
    expect(patients).toEqual([]);
    expect(states).toEqual([]);
    // Cualquier otro mensaje lo da de alta, aunque el bot no conteste: desde ahí recibe el link.
    expect(await say("hola")).toEqual([]);
    expect(await say("portal")).toEqual([portalMessage("new")]);
  });

  it("con el bot apagado no responde", async () => {
    mocks.professional.mockResolvedValue({ ...PRO, botPaused: true });
    expect(await say("portal")).toEqual([]);
    expect(states).toEqual([]);
  });

  it("con el consultorio suspendido responde igual, sin tocar la conversación; el resto queda en silencio", async () => {
    mocks.access.mockResolvedValue({ mode: "read_only", reason: "suspended" });
    const before = inState("BOOK_CONFIRM", { serviceId: "s1", startsAt: STARTS_AT.toISOString(), reason: "Control" });
    expect(await say("portal")).toEqual([portalMessage("patient-a")]);
    expect(await say("sí")).toEqual([]);
    expect(await say("menú")).toEqual([]);
    expect(states).toEqual(before);
    expect(mocks.createAppointment).not.toHaveBeenCalled();
  });

  it("con dos consultorios, el link es del que recibió el mensaje", async () => {
    patients.push({ id: "patient-b", ...B, whatsappJid: JID, name: "Ana" });
    expect(await say("portal", A)).toEqual([portalMessage("patient-a", A)]);
    expect(await say("portal", B)).toEqual([portalMessage("patient-b", B)]);
  });

  it("la opción 4 del menú sigue igual", async () => {
    const before = inState("MENU");
    expect(await say("4")).toEqual([portalMessage("patient-a")]);
    expect(states).toEqual(before);
  });
});
