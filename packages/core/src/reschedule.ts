/** Corre un "yyyy-MM-dd" `delta` días (aritmética de calendario, sin zona horaria). */
export function shiftDayKey(dayKey: string, delta: number): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + delta)).toISOString().slice(0, 10);
}

/** Textos de "Cambiar horario" (HU-022). */
export const RESCHEDULE_TEXT = {
  title: "Cambiar horario",
  save: "Guardar",
  saving: "Guardando…",
  cancel: "Cancelar",
  day: "Día",
  time: "Horario",
  noSlots: "Sin horarios libres este día",
  loading: "Buscando horarios…",
  loadError: "No se pudieron cargar los horarios.",
  saveError: "No se pudo cambiar el horario.",
  /** Botón de una fila de "Fecha y hora" que abre el modal. */
  openLabel: (when: string) => `Cambiar horario (${when})`,
  toastDone: "Turno reprogramado",
} as const;
