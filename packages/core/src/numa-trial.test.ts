import { describe, expect, it } from "vitest";
import { NUMA_TRIAL_MAX_REMAINING_DAYS, NUMA_TRIAL_MS } from "./index";
import { validatePlanTerms } from "./subscription-billing";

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
