import { describe, expect, it, vi } from "vitest";

vi.mock("../index", () => ({ prisma: {} }));
vi.mock("../domain/legacySchedulingScope", () => ({ resolveLegacySchedulingScope: async () => ({ scope: { tenantId: "t1" } }) }));

import { INQUIRIES, seedMensajes } from "./seed-mensajes";
import { PATIENTS } from "./seed-panel";

const NOW = new Date("2026-12-26T15:00:00Z");

function db({ foreign = 0, patients = (ids: string[]) => ids.length } = {}) {
  const tx = {
    appointment: { count: vi.fn().mockResolvedValue(foreign) },
    patient: {
      count: vi.fn(async (q: { where: { id: { in: string[] } } }) => patients(q.where.id.in)),
      create: vi.fn(),
      deleteMany: vi.fn(),
    },
    patientInquiry: { count: vi.fn().mockResolvedValue(0), createMany: vi.fn(), deleteMany: vi.fn().mockResolvedValue({ count: 4 }) },
  };
  return { tx, client: { $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) } as never };
}

describe("seed-mensajes", () => {
  it("cada consulta es de un paciente de demo que existe", () => {
    for (const { from } of INQUIRIES) {
      if (from === "oculto") continue;
      const patient = typeof from === "number" ? PATIENTS[from] : PATIENTS.find((p) => p.name === from);
      expect(patient, String(from)).toBeDefined();
      if (typeof from === "number") expect(patient!.name).toBeNull();
    }
  });

  it("nada queda en el futuro y las nocturnas ya van resumidas, así el bot no las avisa", async () => {
    const { tx, client } = db();
    await seedMensajes(client, { now: NOW });
    const rows = tx.patientInquiry.createMany.mock.calls[0]![0].data;
    expect(rows).toHaveLength(INQUIRIES.length);
    for (const r of rows) {
      expect(r.id.startsWith("demo-mensajes-")).toBe(true);
      expect(r.lastMessageAt <= NOW).toBe(true);
      expect(r.answeredAt === null || r.answeredAt <= NOW).toBe(true);
      if (r.receivedAfterHours) expect(r.digestedAt).toEqual(NOW);
    }
  });

  it("al borrar toca solo las filas propias", async () => {
    const { tx, client } = db();
    expect(await seedMensajes(client, { remove: true })).toBe(4);
    expect(tx.patientInquiry.deleteMany).toHaveBeenCalledWith({ where: { id: { startsWith: "demo-mensajes-" } } });
    expect(tx.patient.deleteMany).toHaveBeenCalledWith({ where: { id: "demo-mensajes-p-oculto" } });
    expect(tx.patientInquiry.createMany).not.toHaveBeenCalled();
  });

  it("con datos cargados a mano al contacto de demo no borra nada", async () => {
    const { tx, client } = db({ foreign: 1 });
    await expect(seedMensajes(client)).rejects.toThrow("no se tocó nada");
    expect(tx.patientInquiry.deleteMany).not.toHaveBeenCalled();
  });

  it("sin los pacientes de seed:panel avisa qué correr", async () => {
    const { client, tx } = db({ patients: () => 0 });
    await expect(seedMensajes(client)).rejects.toThrow("seed:panel");
    expect(tx.patientInquiry.createMany).not.toHaveBeenCalled();
  });
});
