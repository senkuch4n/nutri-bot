import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  $transaction: vi.fn(),
  $queryRaw: vi.fn(),
  patientInquiry: { findFirst: vi.fn(), updateMany: vi.fn() },
  outboundMessage: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
}));
vi.mock("../index", () => ({ prisma: db }));

import { listInquiryReplies, retryInquiryReply, sendInquiryReply } from "./inquiryReplies";

const T = { tenantId: "t-a" };
const AT = new Date("2026-12-26T15:00:00Z");
const JID = "5493510000001@s.whatsapp.net";
const send = (over = {}) => sendInquiryReply(T, { inquiryId: "inq-1", body: "  Sí, dale 🙌 ", key: "k1", at: AT, ...over });

beforeEach(() => {
  vi.resetAllMocks();
  db.$transaction.mockImplementation((fn: (tx: typeof db) => unknown) => fn(db));
  db.patientInquiry.findFirst.mockResolvedValue({ id: "inq-1", patient: { whatsappJid: JID } });
  db.outboundMessage.findFirst.mockResolvedValue(null);
});

describe("sendInquiryReply", () => {
  it("encola al contacto de la consulta y la marca respondida en la misma transacción", async () => {
    await expect(send()).resolves.toBe("queued");
    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(db.$queryRaw.mock.calls[0]![0].join("?")).toContain("FOR UPDATE");
    expect(db.patientInquiry.findFirst.mock.calls[0]![0].where).toEqual({ id: "inq-1", patient: { tenantId: "t-a" } });
    expect(db.outboundMessage.create).toHaveBeenCalledWith({
      data: { tenantId: "t-a", toJid: JID, body: "Sí, dale 🙌", kind: "AD_HOC", dedupeKey: "inquiry:inq-1:k1", createdAt: AT },
    });
    expect(db.patientInquiry.updateMany).toHaveBeenCalledWith({
      where: { id: "inq-1", status: "PENDING", patient: { tenantId: "t-a" } },
      data: { status: "ANSWERED", answeredAt: AT },
    });
  });

  it("también responde a quien no muestra su número", async () => {
    db.patientInquiry.findFirst.mockResolvedValue({ id: "inq-1", patient: { whatsappJid: "123@lid" } });
    await expect(send()).resolves.toBe("queued");
    expect(db.outboundMessage.create.mock.calls[0]![0].data.toJid).toBe("123@lid");
  });

  it("el mismo envío repetido no manda dos veces", async () => {
    db.outboundMessage.findFirst.mockResolvedValue({ id: "ya" });
    await expect(send()).resolves.toBe("duplicate");
    expect(db.outboundMessage.create).not.toHaveBeenCalled();
  });

  it("de otro consultorio, a un grupo o vacía: no encola nada", async () => {
    db.patientInquiry.findFirst.mockResolvedValueOnce(null);
    await expect(send()).resolves.toBe("not_found");
    db.patientInquiry.findFirst.mockResolvedValueOnce({ id: "inq-1", patient: { whatsappJid: "123@g.us" } });
    await expect(send()).resolves.toBe("not_person");
    await expect(send({ body: "  " })).rejects.toThrow("vacía");
    expect(db.outboundMessage.create).not.toHaveBeenCalled();
    expect(db.patientInquiry.updateMany).not.toHaveBeenCalled();
  });
});

it("lista las respuestas con su consulta y su clave, solo del consultorio", async () => {
  db.outboundMessage.findMany.mockResolvedValue([{ id: "o1", dedupeKey: "inquiry:inq-1:k1", body: "Sí", status: "SENT", createdAt: AT }]);
  await expect(listInquiryReplies(T, [JID])).resolves.toEqual([
    { id: "o1", inquiryId: "inq-1", key: "k1", body: "Sí", status: "SENT", createdAt: AT },
  ]);
  expect(db.outboundMessage.findMany.mock.calls[0]![0].where).toEqual({
    tenantId: "t-a", kind: "AD_HOC", toJid: { in: [JID] }, dedupeKey: { startsWith: "inquiry:" },
  });
});

it("reintenta solo una respuesta fallida del consultorio", async () => {
  db.outboundMessage.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
  await expect(retryInquiryReply(T, "o1")).resolves.toBe(true);
  await expect(retryInquiryReply(T, "o1")).resolves.toBe(false);
  expect(db.outboundMessage.updateMany.mock.calls[0]![0].where).toEqual({
    id: "o1", tenantId: "t-a", kind: "AD_HOC", status: "FAILED", dedupeKey: { startsWith: "inquiry:" },
  });
});
