import { describe, expect, it } from "vitest";
import {
  NUMA_TRIAL_MAX_REMAINING_DAYS, NUMA_TRIAL_MS, deferredChargeAt, freeDaysUntil, resolveNumaTrialStage, type NumaTrialStage,
} from "./index";
import { validatePlanTerms } from "./subscription-billing";
import { NO_OWN_ACCESS, resolveTenantLicense, type OwnAccessFacts, type TenantLicenseFacts } from "./tenant-license";

describe("prueba propia de Numa (HU-036)", () => {
  it("dura 30 × 24 horas exactas: termina a la misma hora UTC en que empezó (D2)", () => {
    const startedAt = new Date("2027-01-31T18:40:00.123Z");
    expect(new Date(startedAt.getTime() + NUMA_TRIAL_MS)).toEqual(new Date("2027-03-02T18:40:00.123Z"));
  });

  it("el tope de una extensión es la prueba más larga que acepta un plan (D7)", () => {
    const trial = (trialLength: number) => validatePlanTerms({
      amount: "60000.00", currency: "ARS", frequency: 1, frequencyUnit: "MONTHS", trialLength, trialUnit: "DAYS", billingCycles: null,
    }, "LIVE");
    expect(trial(NUMA_TRIAL_MAX_REMAINING_DAYS)).toEqual({ ok: true });
    expect(trial(NUMA_TRIAL_MAX_REMAINING_DAYS + 1)).toEqual({ ok: false, error: "invalid_trial" });
  });
});

const HOUR = 3_600_000;
/** Fin de los 30 días (T). */
const end = new Date("2027-01-21T18:40:00Z");
const after = (hours: number, ms = 0) => new Date(end.getTime() + hours * HOUR + ms);

describe("días gratis que se piden a Mercado Pago (D4)", () => {
  it.each([
    ["12 días", 12 * 24, 0, 12],
    ["12 días y medio", 12.5 * 24, 0, 13],
    ["2 horas", 2, 0, 1],
    ["1 milisegundo", 0, 1, 1],
    ["12 días y 1 milisegundo", 12 * 24, 1, 13],
    ["la prueba entera", 30 * 24, 0, 30],
  ])("quedan %s: %i h + %i ms → %i", (_name, hours, ms, days) => {
    const now = after(-hours, -ms);
    expect(freeDaysUntil(end, now)).toBe(days);
    const firstCharge = deferredChargeAt(end, now)!;
    expect(firstCharge).toEqual(new Date(now.getTime() + days * 24 * HOUR));
    // Nunca antes del fin, ni un día entero después.
    expect(firstCharge.getTime()).toBeGreaterThanOrEqual(end.getTime());
    expect(firstCharge.getTime()).toBeLessThan(after(24).getTime());
  });

  it.each([["ya terminó", end], ["no hay nada por usar", null]])("%s → se cobra al autorizar", (_name, until) => {
    expect(freeDaysUntil(until, end)).toBeNull();
    expect(deferredChargeAt(until, end)).toBeNull();
  });
});

describe("resolveNumaTrialStage", () => {
  const trial = { startedAt: after(-30 * 24), endsAt: end };
  /** Cobro prendido desde antes del registro, salvo que el caso diga otra cosa. */
  const own = (over: Partial<OwnAccessFacts> = {}): OwnAccessFacts => ({ ...NO_OWN_ACCESS, billingEnabledAt: after(-90 * 24), trial, ...over });
  const pending: TenantLicenseFacts = {
    enrolled: true, status: "PENDING", authorizedAt: after(-48), canceledAt: null, trialEndsAt: null, paidUntil: null,
    renewalRejectedAt: null, coverageRevokedAt: null,
  };
  const checkout: TenantLicenseFacts = { ...pending, enrolled: false, authorizedAt: null };
  /** Tarjeta cargada durante la prueba: el primer cobro cae 12 horas después de los 30 días. */
  const aligned: TenantLicenseFacts = { ...pending, status: "TRIALING", trialEndsAt: after(12) };
  const canceled: TenantLicenseFacts = { ...aligned, status: "CANCELED", canceledAt: after(-24), trialEndsAt: end };
  const rejected: TenantLicenseFacts = { ...aligned, status: "PAST_DUE", renewalRejectedAt: after(13) };
  const late: TenantLicenseFacts = { ...pending, authorizedAt: after(30) };
  const lateDeclined: TenantLicenseFacts = { ...late, status: "PAST_DUE" };
  const paid: TenantLicenseFacts = { ...aligned, status: "ACTIVE", paidUntil: after(12 + 31 * 24) };
  const refunded: TenantLicenseFacts = { ...paid, paidUntil: null, coverageRevokedAt: after(100) };
  const none = { kind: "none" }, confirming = { kind: "confirming_charge" };
  const running = (daysLeft: number, urgent: boolean) => ({ kind: "running", endsAt: end, daysLeft, urgent });
  const deadline = (hours: number, trialOver: boolean) => ({ kind: "deadline", trialEndsAt: end, trialOver, endsAt: after(hours) });
  const ended = { kind: "ended", endsAt: end, alreadyUsed: false };
  /** Cobro prendido 5 horas antes de los 30 días: el límite es 67 horas después. */
  const switchedOn = { billingEnabledAt: after(-5) };

  it.each<[string, TenantLicenseFacts | null, Partial<OwnAccessFacts>, Date, object]>([
    ["1: exento", null, { exempt: true, trial: null }, end, none],
    ["1: exento con el primer cobro pendiente", late, { exempt: true, trial: null, firstChargePendingSince: after(30) }, after(31), none],
    ["2: tarjeta cargada, en prueba", aligned, {}, after(0, -1), { kind: "card_ready", endsAt: end, firstChargeAt: after(12) }],
    ["2: tarjeta cargada, en el día de redondeo", aligned, {}, after(12, -1), { kind: "card_ready", endsAt: after(12), firstChargeAt: after(12) }],
    ["2: tarjeta cargada con el cobro recién prendido", aligned, switchedOn, after(-3), { kind: "card_ready", endsAt: end, firstChargeAt: after(12) }],
    ["2: promoción sin prueba de Numa (D10)", aligned, { trial: null }, after(-3), { kind: "card_ready", endsAt: after(12), firstChargeAt: after(12) }],
    ["2: primer cobro en verificación", aligned, {}, after(12), confirming],
    ["2: primer cobro en verificación, hasta 24 horas", aligned, {}, after(36, -1), confirming],
    ["2: primer cobro sin noticias, ya en solo lectura", aligned, {}, after(36), none],
    ["2: autorizó con la prueba vencida, hace menos de 24 horas", late, { firstChargePendingSince: after(30) }, after(54, -1), confirming],
    ["2: autorizó con la prueba vencida, hace 24 horas", late, { firstChargePendingSince: after(30) }, after(54), none],
    ["2: lo mismo, todavía dentro de las 72 horas", late, { ...switchedOn, firstChargePendingSince: after(30) }, after(66), confirming],
    ["2: canceló y autorizó otra", canceled, { firstChargePendingSince: after(30) }, after(31), confirming],
    ["3: cobro apagado, en prueba: nunca urgente", null, { billingEnabledAt: null }, after(-1), running(1, false)],
    ["3: cobro apagado, prueba vencida", null, { billingEnabledAt: null }, end, none],
    ["4: primer cobro rechazado", rejected, {}, after(61, -1), { kind: "charge_rejected", endsAt: after(61) }],
    ["4: primer cobro rechazado, con el límite posterior", rejected, switchedOn, after(61), { kind: "charge_rejected", endsAt: after(67) }],
    ["4: primer cobro rechazado, pasadas las 48 horas", rejected, {}, after(61), none],
    ["4: rechazado sin las 48 horas, dentro de las 72", lateDeclined, switchedOn, after(31), { kind: "charge_rejected", endsAt: after(67) }],
    ["4: rechazado sin las 48 horas, en solo lectura", lateDeclined, {}, after(31), none],
    ["4: canceló, volvió y se rechazó, dentro de las 72 horas", canceled, { ...switchedOn, firstChargeRejectedAt: after(31) }, after(31), { kind: "charge_rejected", endsAt: after(67) }],
    ["4: canceló, volvió y se rechazó, en solo lectura", canceled, { firstChargeRejectedAt: after(31) }, after(31), none],
    ["5: sin prueba de Numa", null, { trial: null, billingEnabledAt: after(-1) }, end, none],
    ["5: ya pagó y canceló", { ...paid, status: "CANCELED", paidUntil: end }, switchedOn, after(13), none],
    ["5: devuelto y cancelado, con las 72 horas", { ...refunded, status: "CANCELED", canceledAt: after(-1) }, switchedOn, after(13), none],
    ["5: rechazo de una renovación, no del primer cobro", { ...paid, status: "PAST_DUE", paidUntil: end, renewalRejectedAt: after(1) }, switchedOn, after(13), none],
    ["5: activa, sin un pago vigente", { ...paid, paidUntil: null }, switchedOn, after(13), none],
    ["5: ya pagó y se lo devolvieron", refunded, {}, after(101), none],
    ["5: volvió con días pagos (D11)", { ...paid, trialEndsAt: null }, {}, after(13), none],
    ["6: 72 horas del cobro, antes de los 30 días", null, switchedOn, after(-5), deadline(67, false)],
    ["6: 72 horas del cobro, con los 30 días terminados", checkout, switchedOn, end, deadline(67, true)],
    ["6: canceló dentro de las 72 horas", canceled, switchedOn, after(67, -1), deadline(67, true)],
    ["7: recién registrada", null, {}, after(-30 * 24), running(30, false)],
    ["7: quedan 72 horas y 1 milisegundo", checkout, {}, after(-72, -1), running(4, false)],
    ["7: quedan 72 horas", checkout, {}, after(-72), running(3, true)],
    ["7: canceló y le queda prueba", canceled, {}, after(-20), running(1, true)],
    ["8: prueba terminada", checkout, {}, end, ended],
    ["8: prueba terminada, canceló sin haber pagado", canceled, {}, after(100), ended],
    ["8: ya la había usado en otro consultorio", null, { trial: { startedAt: end, endsAt: end } }, end, { ...ended, alreadyUsed: true }],
  ])("paso %s", (_name, facts, over, at, expected) => {
    expect(resolveNumaTrialStage(facts, own(over), at)).toEqual(expected);
  });

  // HU, "Límite de las 72 horas al habilitar el cobro": lo que le queda a la prueba cuando se prende.
  it.each([
    ["71 horas 59 minutos", -72 * 60 + 1, "deadline", 1],
    ["72 horas", -72 * 60, "running", 0],
    ["72 horas 1 minuto", -72 * 60 - 1, "running", 0],
  ])("quedan %s: opera hasta lo que termine más tarde", (_name, minutes, kind, extraMinutes) => {
    const enabledAt = after(0, minutes * 60_000);
    const facts = own({ billingEnabledAt: enabledAt });
    const cutAt = after(0, extraMinutes * 60_000);
    expect(resolveNumaTrialStage(null, facts, enabledAt)).toMatchObject({ kind, endsAt: cutAt });
    expect(resolveTenantLicense(null, new Date(cutAt.getTime() - 1), facts).mode).toBe("full");
    expect(resolveTenantLicense(null, cutAt, facts)).toEqual({ mode: "read_only", reason: "trial_ended" });
  });

  it("dice lo mismo que la licencia: ningún estado con fecha en solo lectura", () => {
    const operating: NumaTrialStage["kind"][] = ["running", "card_ready", "charge_rejected", "deadline"];
    for (const facts of [null, checkout, aligned, canceled, rejected, late, lateDeclined, paid, refunded]) {
      for (const over of [{}, switchedOn, { billingEnabledAt: null }, { trial: null }, { exempt: true }]) {
        for (let hour = -80; hour < 110; hour += 3) {
          const { mode, reason } = resolveTenantLicense(facts, after(hour), own(over));
          const { kind } = resolveNumaTrialStage(facts, own(over), after(hour));
          if (operating.includes(kind)) expect(mode, `${kind} ${hour}`).toBe("full");
          if (kind === "ended") expect(reason, `${kind} ${hour}`).toBe("trial_ended");
        }
      }
    }
  });
});
