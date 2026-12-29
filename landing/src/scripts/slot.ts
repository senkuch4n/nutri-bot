export const PATIENT = "Sofía Romero";
export const APPOINTMENT_DAY = "jueves 4 de febrero";

export interface ChatSlot {
  number: string;
  time: string;
}

/** Los horarios que el bot ofrece en el chat del hero. */
export const CHAT_SLOTS: readonly ChatSlot[] = [
  { number: "1", time: "09:00" },
  { number: "2", time: "11:30" },
  { number: "3", time: "16:00" },
];

export const DEFAULT_SLOT = 1;

/** Turnos que ya estaban ese jueves. */
const BOOKED = [
  { time: "10:00", patient: "Martín Quiroga" },
  { time: "15:00", patient: "Emilia Vera" },
] as const;

export interface Appointment extends ChatSlot {
  index: number;
  /** Fila que ocupa en la celda del calendario. */
  calendarRow: number;
  /** Qué turnos ya agendados bajan un lugar. */
  pushed: readonly [boolean, boolean];
  /** Filas de Martín, Sofía y Emilia en la respuesta del Asistente. */
  assistantRows: readonly [number, number, number];
  first: { time: string; patient: string };
  announcement: string;
}

export function appointmentFor(index: number): Appointment {
  const slot = CHAT_SLOTS[index];
  if (!slot) throw new RangeError(`No hay un horario ${index} en el chat`);
  const [morning, afternoon] = BOOKED;
  const pushed = [slot.time < morning.time, slot.time < afternoon.time] as const;
  const row = pushed[0] ? 0 : pushed[1] ? 1 : 2;
  return {
    ...slot,
    index,
    calendarRow: row,
    pushed,
    assistantRows: [pushed[0] ? 1 : 0, row, pushed[1] ? 2 : 1],
    first: row === 0 ? { time: slot.time, patient: PATIENT } : { ...morning },
    announcement: `Turno agendado: ${APPOINTMENT_DAY}, ${slot.time}.`,
  };
}
