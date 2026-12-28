import { beforeEach, expect, it, vi } from "vitest";
import AvisosPage from "./page";

const { db, resolveScope, professional, botStatus } = vi.hoisted(() => ({
  db: {
    patient: { findMany: vi.fn() },
    outboundMessage: { findMany: vi.fn(), groupBy: vi.fn() },
  },
  resolveScope: vi.fn(),
  professional: vi.fn(),
  botStatus: vi.fn(),
}));
vi.mock("@nutri-bot/db", () => ({ prisma: db }));
vi.mock("@/lib/tenant-context", () => ({ requirePageContext: resolveScope }));
vi.mock("@nutri-bot/db/domain", () => ({ getTenantProfessional: professional, INQUIRY_REPLY_KEY_PREFIX: "inquiry:" }));
vi.mock("@/lib/shell", () => ({ getBotShellStatus: botStatus }));
vi.mock("./connection-notice", () => ({ ConnectionNotice: () => null }));
vi.mock("./avisos-view", () => ({ AvisosView: () => null }));
vi.mock("./broadcast-form", () => ({ BroadcastForm: () => null }));

beforeEach(() => {
  vi.resetAllMocks();
  resolveScope.mockResolvedValue({ userId: "u", tenantId: "legacy-tenant", agendaId: "legacy-agenda", professionalId: 1 });
  professional.mockResolvedValue({ timezone: "UTC", phoneJid: null });
  botStatus.mockResolvedValue("connected");
});

it("scopes message rows and totals together and resolves names only among original patients", async () => {
  const toJid = "5493515552345@s.whatsapp.net";
  const tenantId = "legacy-tenant";
  db.outboundMessage.findMany.mockResolvedValue([
    { id: "legacy", toJid, status: "SENT", kind: "REMINDER", body: "Recordatorio", lastError: null, createdAt: new Date() },
  ]);
  db.outboundMessage.groupBy.mockResolvedValueOnce([{ status: "SENT", _count: { _all: 3 } }]);
  const sentAt = new Date("2020-01-01T10:00:00Z");
  db.outboundMessage.groupBy.mockResolvedValueOnce([
    { createdAt: sentAt, body: "Vacaciones", status: "SENT", _count: { _all: 2 }, _min: { id: "aviso", toJid, lastError: null } },
  ]);
  db.patient.findMany.mockResolvedValueOnce([{ id: "p1", name: "Paciente original", whatsappJid: toJid, archivedAt: null }]);
  db.patient.findMany.mockResolvedValueOnce([{ id: "p1", whatsappJid: toJid, name: "Paciente original" }]);

  const page = await AvisosPage();
  const where = { OR: [
    { tenantId },
    { tenantId: null, AND: [
      { OR: [{ appointment: { tenantId } }, { plan: { tenantId } }, { anthropometricReport: { tenantId } }] },
      { OR: [{ appointmentId: null }, { appointment: { tenantId } }] },
      { OR: [{ planId: null }, { plan: { tenantId } }] },
      { OR: [{ anthropometricReportId: null }, { anthropometricReport: { tenantId } }] },
    ] },
  ] };
  const isReply = { dedupeKey: { startsWith: "inquiry:" } };
  expect(db.outboundMessage.findMany.mock.calls).toEqual([[{ where: { AND: [where, { OR: [{ kind: { not: "AD_HOC" } }, isReply] }] }, orderBy: { createdAt: "desc" }, take: 100 }]]);
  expect(db.outboundMessage.groupBy.mock.calls).toEqual([
    [{ where, by: ["status"], _count: { _all: true } }],
    [expect.objectContaining({ where: { ...where, kind: "AD_HOC", NOT: isReply }, by: ["createdAt", "body", "status"] })],
  ]);
  expect(db.patient.findMany.mock.calls.map(([args]) => args.where)).toEqual([
    { tenantId, archivedAt: null }, { tenantId, whatsappJid: { in: [toJid] } },
  ]);
  const [, form, notice, view] = page.props.children;
  // Al cliente no va ningún número de teléfono.
  expect(form.props).toEqual({ patientCount: 1, crowd: [{ id: "p1", initials: "PO" }], connected: true });
  expect(notice).toBeNull();
  // El aviso a dos pacientes es una sola fila.
  expect(view.props).toMatchObject({
    rows: [
      { id: "legacy", to: "Paciente original", broadcast: false, avatar: { seed: "p1", initials: "PO" } },
      { id: "aviso", to: "2 pacientes", broadcast: true, statusLabel: "Enviado", counts: { SENT: 2 } },
    ],
    counts: { PENDING: 0, SENT: 3, FAILED: 0 },
    intervalSeconds: 8,
  });
});

it("does not query messages or patients if the legacy scope cannot be resolved", async () => {
  resolveScope.mockRejectedValue(new Error("missing scope"));
  db.outboundMessage.findMany.mockResolvedValue([]);
  db.outboundMessage.groupBy.mockResolvedValue([]);
  db.patient.findMany.mockResolvedValue([]);
  await expect(AvisosPage()).rejects.toThrow("missing scope");
  expect(db.outboundMessage.findMany).not.toHaveBeenCalled();
  expect(db.outboundMessage.groupBy).not.toHaveBeenCalled();
  expect(db.patient.findMany).not.toHaveBeenCalled();
});

it("con WhatsApp desconectado dice cuántos mensajes esperan", async () => {
  botStatus.mockResolvedValue("disconnected");
  db.outboundMessage.findMany.mockResolvedValue([]);
  db.outboundMessage.groupBy.mockResolvedValueOnce([{ status: "PENDING", _count: { _all: 11 } }]).mockResolvedValueOnce([]);
  db.patient.findMany.mockResolvedValue([]);
  const page = await AvisosPage();
  const [, form, notice] = page.props.children;
  expect(form.props.connected).toBe(false);
  expect(notice.props).toEqual({ pending: 11 });
});

it("una respuesta desde Mensajes no figura como comunicado", async () => {
  const toJid = "5493515552345@s.whatsapp.net";
  db.outboundMessage.findMany.mockResolvedValue([
    { id: "r1", toJid, status: "SENT", kind: "AD_HOC", dedupeKey: "inquiry:i1:k", body: "Sí", lastError: null, createdAt: new Date() },
  ]);
  db.outboundMessage.groupBy.mockResolvedValue([]);
  db.patient.findMany.mockResolvedValue([]);
  const page = await AvisosPage();
  expect(page.props.children[3].props.rows).toMatchObject([{ id: "r1", broadcast: false, kindLabel: "Respuesta a una consulta" }]);
});
