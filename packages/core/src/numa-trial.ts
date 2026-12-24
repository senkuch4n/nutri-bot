// HU-036: prueba propia de Numa (30 días sin tarjeta). Lógica pura (sin base ni red).

/** D2: 30 × 24 horas exactas desde que se completa el registro. */
export const NUMA_TRIAL_MS = 30 * 24 * 3_600_000;
/** D7: días que le pueden quedar a una prueba extendida. Es el tope de la prueba de un plan (validatePlanTerms). */
export const NUMA_TRIAL_MAX_REMAINING_DAYS = 90;
