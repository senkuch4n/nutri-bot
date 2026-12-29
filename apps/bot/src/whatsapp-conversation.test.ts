import { beforeEach, expect, it, vi } from "vitest";
import { messages } from "@nutri-bot/core";

const db = vi.hoisted(() => ({
  read: vi.fn(), insert: vi.fn(), update: vi.fn(), patient: vi.fn(), professional: vi.fn(), legacy: vi.fn(),
  access: vi.fn(), existingPatient: vi.fn(), token: vi.fn(),
}));
vi.mock("@nutri-bot/db", () => ({ prisma: {} }));
vi.mock("../../../packages/db/index", () => ({ prisma: { conversationState: {
  findUnique: db.read, createMany: db.insert, updateMany: db.update,
} } }));
vi.mock("@nutri-bot/db/domain", () => ({
  findOrCreatePatientByJid: db.patient, getTenantProfessional: db.professional,
  getTenantAccess: db.access, findPatientByJidOrThrow: db.existingPatient, createPatientToken: db.token,
}));
vi.mock("./tenant", () => ({ getConversationTenant: db.legacy }));
vi.mock("./logger", () => ({ logger: { warn: vi.fn() } }));
vi.mock("./ai/runtime", () => ({ getBotAiRuntime: () => null }));

import { receiveText, receiveMedia } from "./whatsapp-conversation";

const connection = (tenantId: string) => ({ tenantId, sendText: vi.fn(), sendTyping: vi.fn(), sendDocument: vi.fn() });

beforeEach(() => {
  vi.resetAllMocks();
  db.access.mockResolvedValue({ mode: "full", reason: "not_enrolled" });
  db.professional.mockResolvedValue({ botPaused: false, botAiEnabled: false });
});

it("offers only the explicit portal option on the suspended binding, without initializing anything", async () => {
  const jid = "5491100000000@s.whatsapp.net";
  const suspended = connection("suspended");
  db.access.mockResolvedValue({ mode: "read_only", reason: "suspended" });
  db.read.mockResolvedValue({ step: "DORMANT", context: {}, updatedAt: new Date() });
  db.patient.mockResolvedValue({ id: "own", name: null });
  db.insert.mockResolvedValue({ count: 0 });
  db.update.mockResolvedValue({ count: 1 });
  db.existingPatient.mockResolvedValueOnce({ id: "own", tenantId: suspended.tenantId })
    .mockResolvedValueOnce({ id: "foreign", tenantId: "another" });
  db.token.mockReturnValue("test-token");

  for (const text of ["menu", "turno", "mi turno es a las 4", "sí", "salir"]) {
    await receiveText(jid, text, suspended);
  }
  await receiveMedia(jid, suspended);
  expect(db.existingPatient).not.toHaveBeenCalled();
  expect(suspended.sendText).not.toHaveBeenCalled();
  await receiveText(jid, "4️⃣", suspended);
  await expect(receiveText(jid, "4", suspended)).rejects.toThrow("portal_link_without_tenant");
  const notFound = new Error("patient not found");
  db.existingPatient.mockRejectedValueOnce(notFound);
  await expect(receiveText(jid, "4", suspended)).rejects.toBe(notFound);

  expect(db.access.mock.calls.map(([tenant]) => tenant)).toEqual(Array(9).fill("suspended"));
  expect(db.existingPatient.mock.calls).toEqual(Array(3).fill([{ tenantId: "suspended" }, jid]));
  expect(db.token.mock.calls).toEqual([[{ patientId: "own", tenantId: "suspended" }, 15]]);
  expect(suspended.sendText.mock.calls).toEqual([[jid, messages.portalLink(`${process.env.AUTH_URL}/portal/login?token=test-token`)]]);
  for (const mock of [db.patient, db.legacy, db.read, db.insert, db.update, suspended.sendTyping, suspended.sendDocument]) {
    expect(mock).not.toHaveBeenCalled();
  }
});

it("routes same-JID text and attachments through the receiving consultorio and never falls back", async () => {
  const jid = "5491100000000@s.whatsapp.net";
  const states = new Map([
    ["a", { step: "AWAIT_INQUIRY", context: { inquiryId: "only-a" }, updatedAt: new Date() }],
    ["b", { step: "BOOK_REASON", context: { serviceId: "only-b" }, updatedAt: new Date() }],
  ]);
  db.read.mockImplementation(async ({ where: { tenantId_patientJid: key } }) => {
    expect(key.patientJid).toBe(jid);
    return states.get(key.tenantId);
  });
  db.insert.mockResolvedValue({ count: 0 });
  db.update.mockImplementation(async ({ where, data }) => {
    expect(where.patientJid).toBe(jid);
    states.set(where.tenantId, { ...data, updatedAt: new Date() });
    return { count: 1 };
  });
  db.patient.mockResolvedValue({ id: "patient-a", name: "Paciente A" });
  const a = connection("a");
  const b = connection("b");

  await receiveMedia(jid, a);
  await receiveMedia(jid, b);
  await receiveText(jid, "salir", a);
  await receiveMedia(jid);
  await receiveText(jid, "salir");

  expect(db.professional.mock.calls).toEqual([["a"], ["b"], ["a"]]);
  expect(db.patient.mock.calls).toEqual([[{ tenantId: "a" }, jid]]);
  expect(db.legacy).not.toHaveBeenCalled();
  expect(a.sendText.mock.calls.map(([to]) => to)).toEqual([jid, jid]);
  expect(a.sendText.mock.calls[0]).toEqual([jid, messages.INQUIRY_TEXT_ONLY]);
  expect(b.sendText.mock.calls).toEqual([[jid, messages.BOOKING_REASON_TEXT_ONLY]]);
  expect(states.get("a")).toMatchObject({ step: "DORMANT", context: {} });
  expect(states.get("b")).toMatchObject({ step: "BOOK_REASON", context: { serviceId: "only-b" } });
  expect(db.update.mock.calls.map(([p]) => p.where.tenantId)).toEqual(["a", "b", "a"]);
});
