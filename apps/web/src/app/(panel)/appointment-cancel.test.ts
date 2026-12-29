// Cancelar con "Deshacer" (calendario, Turnos e Inicio): cuándo se refresca y qué se avisa si no se canceló.
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ deferredDelete: vi.fn(), cancelAction: vi.fn(), info: vi.fn(), onCommitted: vi.fn() }));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useCallback: (fn: unknown) => fn,
}));
vi.mock("@/lib/deferred-delete", () => ({ useDeferredDelete: () => mocks.deferredDelete }));
vi.mock("@/lib/notify", () => ({ notify: { info: mocks.info } }));
vi.mock("./actions", () => ({ cancelAppointmentAction: mocks.cancelAction }));

import { useScheduleAppointmentCancel as scheduleCancelHook } from "./appointment-cancel";

/** Las opciones con las que el hook programa la cancelación. */
function schedule() {
  scheduleCancelHook({ onCommitted: mocks.onCommitted })({ id: "appt-1", patientName: "Ana (TEST)" });
  return mocks.deferredDelete.mock.calls[0]![0];
}

beforeEach(() => vi.resetAllMocks());

describe("useScheduleAppointmentCancel", () => {
  it("si se canceló, el refresco queda a cargo del borrado diferido", async () => {
    mocks.cancelAction.mockResolvedValue({ ok: true });
    await expect(schedule().commit()).resolves.toEqual({ ok: true });
    expect(mocks.onCommitted).not.toHaveBeenCalled();
    expect(mocks.info).not.toHaveBeenCalled();
  });

  it("si no se canceló, refresca igual y deja el error a la vista", async () => {
    const refused = { ok: false, error: "El turno cambió mientras tanto y no se canceló." };
    mocks.cancelAction.mockResolvedValue(refused);
    await expect(schedule().commit()).resolves.toEqual(refused);
    expect(mocks.onCommitted).toHaveBeenCalledTimes(1);
    expect(mocks.info).not.toHaveBeenCalled();
  });

  it("si ya estaba cancelado, lo dice, sin error, y se refresca como un turno cancelado", async () => {
    mocks.cancelAction.mockResolvedValue({ ok: false, alreadyCancelled: true, error: "El turno ya estaba cancelado. No se mandó otro aviso." });
    await expect(schedule().commit()).resolves.toEqual({ ok: true });
    expect(mocks.info.mock.calls).toEqual([["El turno ya estaba cancelado. No se mandó otro aviso."]]);
    expect(mocks.onCommitted).not.toHaveBeenCalled(); // lo llama el borrado diferido al recibir ok
  });
});
