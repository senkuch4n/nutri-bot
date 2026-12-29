import { describe, expect, it, vi } from "vitest";

vi.mock("../index", () => ({ prisma: {} }));

import { PATIENTS, assertLocalDatabase, demoPhone, seedPanel } from "./seed-panel";

describe("seed-panel", () => {
  it("los teléfonos son únicos y de abonados que no existen", () => {
    const phones = PATIENTS.map((p, i) => demoPhone(p.area, i));
    expect(new Set(phones).size).toBe(PATIENTS.length);
    for (const [i, phone] of phones.entries()) {
      expect(phone).toHaveLength(13);
      expect(phone.startsWith(`549${PATIENTS[i]!.area}00`)).toBe(true);
    }
  });

  it("solo corre contra la base local", () => {
    expect(() => assertLocalDatabase("postgresql://u:p@localhost:5432/x")).not.toThrow();
    expect(() => assertLocalDatabase("postgresql://u:p@db.example.com:5432/x")).toThrow("solo para la base local");
    expect(() => assertLocalDatabase(undefined)).toThrow("solo para la base local");
  });

  function db(foreign: number) {
    const tx = {
      appointment: { count: vi.fn().mockResolvedValue(foreign), deleteMany: vi.fn() },
      patient: { deleteMany: vi.fn().mockResolvedValue({ count: 3 }) },
    };
    return { tx, client: { $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) } as never };
  }

  it("al borrar toca solo las filas con su prefijo", async () => {
    const { tx, client } = db(0);
    expect(await seedPanel(client, { remove: true })).toBe(3);
    const own = { where: { id: { startsWith: "demo-panel-" } } };
    expect(tx.appointment.deleteMany).toHaveBeenCalledWith(own);
    expect(tx.patient.deleteMany).toHaveBeenCalledWith(own);
  });

  it("con turnos cargados a mano a un paciente de demo no borra nada", async () => {
    const { tx, client } = db(1);
    await expect(seedPanel(client, { remove: true })).rejects.toThrow("no se tocó nada");
    expect(tx.appointment.deleteMany).not.toHaveBeenCalled();
    expect(tx.patient.deleteMany).not.toHaveBeenCalled();
  });
});
