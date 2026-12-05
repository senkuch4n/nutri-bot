import { beforeEach, expect, it, vi } from "vitest";
import { removeAbsenceAction, saveAbsenceAction } from "./actions";

const { requireTenantContext, saveAgendaAbsence, removeAgendaAbsence, revalidatePath } = vi.hoisted(() => ({
  requireTenantContext: vi.fn(), saveAgendaAbsence: vi.fn(), removeAgendaAbsence: vi.fn(), revalidatePath: vi.fn(),
}));
vi.mock("@/lib/tenant-context", () => ({ requireTenantContext }));
vi.mock("@nutri-bot/db/domain/absences", () => ({ saveAgendaAbsence, removeAgendaAbsence }));
vi.mock("next/cache", () => ({ revalidatePath }));

const scope = { tenantId: "tenant-a" };
const range = { startsOn: "2030-01-01", endsOn: "2030-01-20" };
function form(fields: Record<string, string> = {}, acknowledged: string[] = []) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ ...range, tenantId: "tenant-b", agendaId: "agenda-b", ...fields })) data.set(key, value);
  for (const key of acknowledged) data.append("acknowledged", key);
  return data;
}

beforeEach(() => {
  vi.resetAllMocks();
  requireTenantContext.mockResolvedValue({ ...scope, agendaId: "agenda-a", timezone: "UTC" });
  saveAgendaAbsence.mockResolvedValue({ kind: "saved", absence: { id: "absence", ...range } });
});

it.each([undefined, "absence"])("guarda un bloque inclusivo (id: %s) en el consultorio de sesión", async (id) => {
  await expect(saveAbsenceAction(form(id ? { id } : {}))).resolves.toEqual({ kind: "saved" });
  expect(requireTenantContext).toHaveBeenCalledWith("write");
  expect(saveAgendaAbsence.mock.calls).toEqual([[scope, { ...range, ...(id ? { id } : {}), acknowledged: [] }]]);
  expect(revalidatePath.mock.calls).toEqual([["/disponibilidad"]]);
});

it("acepta una ausencia de un solo día", async () => {
  await expect(saveAbsenceAction(form({ startsOn: range.endsOn }))).resolves.toEqual({ kind: "saved" });
  expect(saveAgendaAbsence).toHaveBeenCalledWith(scope, { startsOn: range.endsOn, endsOn: range.endsOn, acknowledged: [] });
});

it.each(["2030-02-30", "2030-01-21", ""])("rechaza fechas inválidas (%s) sin escritura", async (startsOn) => {
  await expect(saveAbsenceAction(form({ startsOn }))).resolves.toEqual({ kind: "error", error: "Elegí un rango de fechas válido." });
  expect(saveAgendaAbsence).not.toHaveBeenCalled();
  expect(revalidatePath).not.toHaveBeenCalled();
});

it("muestra los turnos y vuelve a pedir confirmación si aparece otro antes de guardar", async () => {
  const appointment = { id: "one", startsAt: new Date("2030-01-20T10:00Z"), endsAt: new Date("2030-01-20T11:00Z"), patient: { name: "Paciente A" }, service: { name: "Consulta" } };
  const another = { ...appointment, id: "two", patient: { name: "Paciente B" } };
  const first = { kind: "confirmation_required", appointments: [appointment], acknowledgement: ["one-key"] };
  const second = { kind: "confirmation_required", appointments: [appointment, another], acknowledgement: ["one-key", "two-key"] };
  saveAgendaAbsence.mockResolvedValueOnce(first).mockResolvedValueOnce(second);
  await expect(saveAbsenceAction(form())).resolves.toEqual(first);
  await expect(saveAbsenceAction(form({}, first.acknowledgement))).resolves.toEqual(second);
  expect(revalidatePath).not.toHaveBeenCalled();
  await expect(saveAbsenceAction(form({}, second.acknowledgement))).resolves.toEqual({ kind: "saved" });
  expect(saveAgendaAbsence.mock.calls).toEqual([[], first.acknowledgement, second.acknowledgement].map((acknowledged) => [scope, { ...range, acknowledged }]));
  expect(revalidatePath.mock.calls).toEqual([["/disponibilidad"]]);
});

it("quita solo el bloque solicitado del consultorio de sesión", async () => {
  await expect(removeAbsenceAction("absence")).resolves.toEqual({ kind: "removed" });
  expect(requireTenantContext).toHaveBeenCalledWith("write");
  expect(removeAgendaAbsence.mock.calls).toEqual([[scope, "absence"]]);
  expect(revalidatePath.mock.calls).toEqual([["/disponibilidad"]]);
});

it("sin permiso de escritura no consulta turnos ni cambia la agenda", async () => {
  requireTenantContext.mockRejectedValue(new Error("tenant_access"));
  await expect(saveAbsenceAction(form())).resolves.toEqual({ kind: "error", error: "No se pudo guardar. Probá de nuevo." });
  await expect(removeAbsenceAction("absence")).resolves.toEqual({ kind: "error", error: "No se pudo borrar. Probá de nuevo." });
  expect(saveAgendaAbsence).not.toHaveBeenCalled();
  expect(removeAgendaAbsence).not.toHaveBeenCalled();
  expect(revalidatePath).not.toHaveBeenCalled();
});

it("un bloque ajeno o desaparecido no revela datos ni revalida la página", async () => {
  const notFound = { code: "P2025" };
  saveAgendaAbsence.mockRejectedValue(notFound);
  removeAgendaAbsence.mockRejectedValue(notFound);
  const gone = { kind: "error", error: "Esa ausencia ya no está. Recargá la página." };
  await expect(saveAbsenceAction(form({ id: "other" }))).resolves.toEqual(gone);
  await expect(removeAbsenceAction("other")).resolves.toEqual(gone);
  expect(saveAgendaAbsence).toHaveBeenCalledWith(scope, { id: "other", ...range, acknowledged: [] });
  expect(removeAgendaAbsence).toHaveBeenCalledWith(scope, "other");
  expect(revalidatePath).not.toHaveBeenCalled();
});
