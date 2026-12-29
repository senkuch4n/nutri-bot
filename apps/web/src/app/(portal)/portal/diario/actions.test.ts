// HU-017d-2 (SDD 9-2): actions del diario del portal, con la base y la sesión mockeadas.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PORTAL_DIARY_TEXT as T, resolveTenantLicense } from "@nutri-bot/core";

const mocks = vi.hoisted(() => ({
  getPortalSession: vi.fn(),
  getTenantAccess: vi.fn(),
  findUnique: vi.fn(),
  addDiaryEntry: vi.fn(),
  deleteDiaryEntry: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/lib/patient-session", () => ({ getPortalSession: mocks.getPortalSession }));
vi.mock("@nutri-bot/db", () => ({ prisma: { diaryEntry: { findFirst: mocks.findUnique } } }));
vi.mock("@nutri-bot/db/domain", () => ({
  getTenantAccess: mocks.getTenantAccess,
  addDiaryEntry: mocks.addDiaryEntry,
  deleteDiaryEntry: mocks.deleteDiaryEntry,
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import { addDiaryEntryAction, deleteDiaryEntryAction } from "./actions";

const MB = 1024 * 1024;
const add = (fields: Record<string, string | File>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return addDiaryEntryAction({ ok: false }, fd);
};
const photo = (type: string, bytes: number) => new File([new Uint8Array(bytes)], "foto", { type });
const errors: string[] = [];
const SESSION = { patient: { id: "pat1", tenantId: "tenant-a" }, tenantId: "tenant-a" };
const READ_ONLY = { ok: false, error: "Por ahora solo podés consultar tu diario." };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getPortalSession.mockResolvedValue(SESSION);
  mocks.getTenantAccess.mockResolvedValue({ mode: "full", reason: "not_enrolled" });
});

describe("HU-030: permiso de escritura del diario", () => {
  it("bloquea ambas acciones al vencer el período y deja operar a otro consultorio", async () => {
    const expires = new Date("2026-12-06T00:00:00-03:00");
    vi.useFakeTimers();
    try {
      const activeTenant = { patient: { id: "pat2" }, tenantId: "tenant-b" };
      mocks.getTenantAccess.mockImplementation(async (tenantId: string, at: Date) =>
        resolveTenantLicense({
          enrolled: true, status: "CANCELED", authorizedAt: new Date(0), canceledAt: new Date(0),
          trialEndsAt: null, renewalRejectedAt: null, coverageRevokedAt: null,
          paidUntil: new Date(expires.getTime() + (tenantId === "tenant-b" ? 1000 : 0)),
        }, at),
      );
      mocks.findUnique.mockResolvedValue({ id: "d1" });
      vi.setSystemTime(expires);
      expect(await add({ note: "x", tenantId: "tenant-b" })).toEqual(READ_ONLY);
      expect(await deleteDiaryEntryAction("d1")).toEqual(READ_ONLY);
      expect(mocks.getTenantAccess.mock.calls).toEqual([["tenant-a", expires], ["tenant-a", expires]]);
      expect(mocks.addDiaryEntry).not.toHaveBeenCalled();
      expect(mocks.findUnique).not.toHaveBeenCalled();
      expect(mocks.deleteDiaryEntry).not.toHaveBeenCalled();
      expect(mocks.revalidatePath).not.toHaveBeenCalled();

      mocks.getPortalSession.mockResolvedValue(activeTenant);
      expect(await add({ note: "x", tenantId: "tenant-a" })).toEqual({ ok: true });
      expect(await deleteDiaryEntryAction("d1")).toEqual({ ok: true });
      expect(mocks.getTenantAccess.mock.calls.slice(2)).toEqual([["tenant-b", expires], ["tenant-b", expires]]);
      expect(mocks.addDiaryEntry.mock.calls).toEqual([[{ tenantId: "tenant-b" }, "pat2", {
        note: "x", photoData: null, photoMimeType: null,
      }]]);
      expect(mocks.deleteDiaryEntry.mock.calls).toEqual([[{ tenantId: "tenant-b" }, "d1"]]);
      expect(mocks.revalidatePath.mock.calls).toEqual([["/portal/diario"], ["/portal"], ["/portal/diario"], ["/portal"]]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("no modifica el diario si no se puede verificar la licencia", async () => {
    mocks.getTenantAccess.mockRejectedValue(new Error("db caída"));
    expect(await add({ note: "x" })).toEqual({ ok: false, error: T.errorSave });
    expect(await deleteDiaryEntryAction("d1")).toEqual({ ok: false, error: T.deleteError });
    expect(mocks.addDiaryEntry).not.toHaveBeenCalled();
    expect(mocks.findUnique).not.toHaveBeenCalled();
    expect(mocks.deleteDiaryEntry).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("addDiaryEntryAction", () => {
  beforeEach(() => {
    mocks.addDiaryEntry.mockResolvedValue({ id: "d1" });
  });

  it("sin paciente → el link venció, sin guardar", async () => {
    mocks.getPortalSession.mockResolvedValue(null);
    const r = await add({ note: "Milanesa" });
    errors.push(r.error ?? "");
    expect(r).toEqual({ ok: false, error: T.errorNoAccess });
    expect(mocks.addDiaryEntry).not.toHaveBeenCalled();
  });

  it("vacío → pide texto o foto", async () => {
    const r = await add({ note: "   " });
    errors.push(r.error ?? "");
    expect(r).toEqual({ ok: false, error: T.errorEmpty });
    expect(mocks.addDiaryEntry).not.toHaveBeenCalled();
  });

  it("gif → la foto no se puede usar", async () => {
    const r = await add({ note: "x", photo: photo("image/gif", 10) });
    errors.push(r.error ?? "");
    expect(r).toEqual({ ok: false, error: T.errorPhoto });
  });

  it("3 MB + 1 → la foto no se puede usar", async () => {
    const r = await add({ photo: photo("image/jpeg", 3 * MB + 1) });
    expect(r).toEqual({ ok: false, error: T.errorPhoto });
    expect(mocks.addDiaryEntry).not.toHaveBeenCalled();
  });

  it("solo texto → guarda sin foto y revalida el diario y el inicio", async () => {
    const r = await add({ note: "  Almuerzo: milanesa  " });
    expect(r).toEqual({ ok: true });
    expect(mocks.addDiaryEntry).toHaveBeenCalledWith({ tenantId: "tenant-a" }, "pat1", {
      note: "Almuerzo: milanesa",
      photoData: null,
      photoMimeType: null,
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/portal/diario");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/portal");
  });

  it("con foto jpeg → guarda los bytes y el tipo", async () => {
    const r = await add({ photo: photo("image/jpeg", 1234) });
    expect(r).toEqual({ ok: true });
    const [, , data] = mocks.addDiaryEntry.mock.calls[0]!;
    expect(data.note).toBeNull();
    expect(data.photoMimeType).toBe("image/jpeg");
    expect(Buffer.isBuffer(data.photoData)).toBe(true);
    expect(data.photoData.length).toBe(1234);
  });

  it("si la base falla → no se pudo guardar, sin tirar", async () => {
    mocks.addDiaryEntry.mockRejectedValue(new Error("db caída"));
    const r = await add({ note: "Milanesa" });
    errors.push(r.error ?? "");
    expect(r).toEqual({ ok: false, error: T.errorSave });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("deleteDiaryEntryAction", () => {
  beforeEach(() => {
    mocks.deleteDiaryEntry.mockResolvedValue({});
  });

  it("no existe → ok sin borrar (idempotente)", async () => {
    mocks.findUnique.mockResolvedValue(null);
    expect(await deleteDiaryEntryAction("d1")).toEqual({ ok: true });
    expect(mocks.deleteDiaryEntry).not.toHaveBeenCalled();
  });

  it("HU-033: de otra paciente o de otro consultorio → igual que inexistente (ok sin borrar)", async () => {
    mocks.findUnique.mockResolvedValue(null); // la consulta filtra por paciente y consultorio de la sesión
    expect(await deleteDiaryEntryAction("de-otra")).toEqual({ ok: true });
    expect(mocks.findUnique).toHaveBeenCalledWith({
      where: { id: "de-otra", patientId: "pat1", patient: { tenantId: "tenant-a" } },
      select: { id: true },
    });
    expect(mocks.deleteDiaryEntry).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("propio → borra, revalida y ok", async () => {
    mocks.findUnique.mockResolvedValue({ id: "d1" });
    expect(await deleteDiaryEntryAction("d1")).toEqual({ ok: true });
    expect(mocks.findUnique).toHaveBeenCalledWith({ where: { id: "d1", patientId: "pat1", patient: { tenantId: "tenant-a" } }, select: { id: true } });
    expect(mocks.deleteDiaryEntry).toHaveBeenCalledWith({ tenantId: "tenant-a" }, "d1");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/portal/diario");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/portal");
  });

  it("si el delete tira → no ok", async () => {
    mocks.findUnique.mockResolvedValue({ id: "d1" });
    mocks.deleteDiaryEntry.mockRejectedValue(new Error("db caída"));
    expect(await deleteDiaryEntryAction("d1")).toEqual({ ok: false, error: T.deleteError });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("si otra pestaña lo borró entre medio (P2025) → ok", async () => {
    mocks.findUnique.mockResolvedValue({ id: "d1" });
    mocks.deleteDiaryEntry.mockRejectedValue(Object.assign(new Error("not found"), { code: "P2025" }));
    expect(await deleteDiaryEntryAction("d1")).toEqual({ ok: true });
  });

  it("sin paciente → no ok, sin consultar", async () => {
    mocks.getPortalSession.mockResolvedValue(null);
    const r = await deleteDiaryEntryAction("d1");
    errors.push(r.error ?? "");
    expect(r.ok).toBe(false);
    expect(mocks.findUnique).not.toHaveBeenCalled();
  });

  it("id vacío → no ok", async () => {
    expect(await deleteDiaryEntryAction("")).toEqual({ ok: false });
  });
});

describe("lenguaje de los errores", () => {
  it("ninguno dice sesión ni inválido", () => {
    expect(errors.length).toBeGreaterThan(0);
    for (const e of errors) {
      expect(e.toLowerCase()).not.toContain("sesión");
      expect(e.toLowerCase()).not.toContain("inválido");
    }
  });
});

describe("HU-033: el diario del portal usa el consultorio de la sesión", () => {
  it("escribe con el tenant de la sesión del portal", async () => {
    mocks.getPortalSession.mockResolvedValue({ patient: { id: "pat9", tenantId: "tenant-b" }, tenantId: "tenant-b" });
    mocks.addDiaryEntry.mockResolvedValue({ id: "d9" });
    expect(await add({ note: "x" })).toEqual({ ok: true });
    expect(mocks.addDiaryEntry.mock.calls[0]!.slice(0, 2)).toEqual([{ tenantId: "tenant-b" }, "pat9"]);
  });
});
