// HU-025 (025b-2 M5): marcar una consulta como respondida sobre el consultorio del contexto.
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ revalidatePath: vi.fn(), markInquiryAnswered: vi.fn(), sendInquiryReply: vi.fn(), retryInquiryReply: vi.fn(), requireTenantContext: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@nutri-bot/db/domain", () => ({
  INQUIRY_REPLY_MAX: 4000,
  markInquiryAnswered: mocks.markInquiryAnswered,
  sendInquiryReply: mocks.sendInquiryReply,
  retryInquiryReply: mocks.retryInquiryReply,
}));
vi.mock("@/lib/tenant-context", () => ({ requireTenantContext: mocks.requireTenantContext }));

import { markInquiryAnsweredAction, retryInquiryReplyAction, sendInquiryReplyAction } from "./actions";

const CTX_A = { userId: "u-a", tenantId: "tenant-a", agendaId: "agenda-a", professionalId: 1 };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireTenantContext.mockResolvedValue(CTX_A);
});

describe("markInquiryAnsweredAction", () => {
  it("marca con el consultorio del contexto y revalida la bandeja y el contador", async () => {
    mocks.markInquiryAnswered.mockResolvedValue("answered");
    await expect(markInquiryAnsweredAction("inq-a")).resolves.toEqual({ ok: true });
    expect(mocks.requireTenantContext).toHaveBeenCalledWith("write");
    expect(mocks.markInquiryAnswered).toHaveBeenCalledWith(CTX_A, "inq-a");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/mensajes");
  });

  it("una consulta de otro consultorio da el mismo resultado que una inexistente", async () => {
    mocks.markInquiryAnswered.mockResolvedValue("not_found");
    await expect(markInquiryAnsweredAction("inq-de-b")).resolves.toEqual({ ok: false, error: "La consulta ya no existe." });
    expect(mocks.markInquiryAnswered).toHaveBeenCalledWith(CTX_A, "inq-de-b");
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("sin contexto (membresía revocada) → error genérico, sin tocar el dominio", async () => {
    mocks.requireTenantContext.mockRejectedValue(new Error("tenant_access:no_context"));
    const res = await markInquiryAnsweredAction("inq-a");
    expect(res).toMatchObject({ ok: false, error: "No se pudo marcar la consulta. Probá de nuevo." });
    expect(mocks.markInquiryAnswered).not.toHaveBeenCalled();
  });
});

describe("sendInquiryReplyAction", () => {
  const input = { inquiryId: "inq-a", body: " Sí, dale ", key: "3f0c2a52-6a0e-4b57-9d0c-0d8a5b1f7a11" };

  it("encola con el consultorio del contexto y revalida la bandeja", async () => {
    mocks.sendInquiryReply.mockResolvedValue("queued");
    await expect(sendInquiryReplyAction(input)).resolves.toEqual({ ok: true });
    expect(mocks.requireTenantContext).toHaveBeenCalledWith("write");
    expect(mocks.sendInquiryReply).toHaveBeenCalledWith(CTX_A, { ...input, body: "Sí, dale" });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/mensajes");
  });

  it("vacía, larguísima o sin clave válida no llega al dominio", async () => {
    for (const bad of [{ body: "  " }, { body: "a".repeat(4001) }, { key: "x" }]) {
      expect((await sendInquiryReplyAction({ ...input, ...bad })).ok).toBe(false);
    }
    expect(mocks.sendInquiryReply).not.toHaveBeenCalled();
  });

  it("si no se pudo, lo dice y no revalida", async () => {
    mocks.sendInquiryReply.mockResolvedValueOnce("not_found").mockRejectedValueOnce(new Error("db"));
    await expect(sendInquiryReplyAction(input)).resolves.toEqual({ ok: false, error: "La consulta ya no existe." });
    await expect(sendInquiryReplyAction(input)).resolves.toMatchObject({ ok: false, error: "No se pudo enviar el mensaje. Probá de nuevo." });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

it("retryInquiryReplyAction reintenta con el consultorio del contexto", async () => {
  mocks.retryInquiryReply.mockResolvedValue(true);
  await expect(retryInquiryReplyAction("o1")).resolves.toEqual({ ok: true });
  expect(mocks.retryInquiryReply).toHaveBeenCalledWith(CTX_A, "o1");
});
