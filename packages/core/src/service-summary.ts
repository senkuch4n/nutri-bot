// HU-017b-2. Lo que hace el bot con un servicio, como pasos en el orden en que los vive el paciente, y los
// textos de la pantalla de Servicios.
import { computeDepositAmount } from "./deposits";
import { formatPrice } from "./format";
import {
  ASK_BOOKING_REASON,
  confirmAttendanceRequest,
  depositRequired,
  prepInstructionsMessage,
  reminderMessage,
} from "./messages";
import { shiftDayKey } from "./reschedule-clock";
import {
  formatReminderLead,
  relativeDayPhrase,
  reminderLeadInHours,
  reminderMoment,
  type ServiceReminder,
} from "./service-reminders";
import { dayKeyInTz, wallTimeToUtc, weekdayInTz } from "./time";
import { normalize } from "./wake";

const percentFormat = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });

export interface ServiceBotStep {
  /** "Al reservar" | "3 días antes" */
  when: string;
  /** "Pide motivo y seña del 50 %" */
  what: string;
  /** Lo que le llega al paciente, con las plantillas del bot y un paciente y un turno de ejemplo. */
  messages: string[];
}

const SAMPLE_PATIENT = "Ana";
const SAMPLE_CHECKOUT = "(acá va el link de pago)";

/** Turno de ejemplo: a las 10:00 de un día hábil, a unas dos semanas. */
function sampleStart(now: Date, tz: string): Date {
  const start = wallTimeToUtc(shiftDayKey(dayKeyInTz(now, tz), 14), "10:00", tz);
  const weekday = weekdayInTz(start, tz);
  const skip = weekday === 6 ? 2 : weekday === 0 ? 1 : 0;
  return skip === 0 ? start : wallTimeToUtc(shiftDayKey(dayKeyInTz(start, tz), skip), "10:00", tz);
}

function depositPart(kind: "FIXED" | "PERCENT" | null, value: number | null, currency: string): string {
  if (kind === null || value === null || !Number.isFinite(value)) return "seña";
  return kind === "PERCENT" ? `seña del ${percentFormat.format(value)}\u00a0%` : `seña de ${formatPrice(value, currency)}`;
}

/** Los pasos del bot, solo lo activo: primero lo que pide al reservar y después los avisos, del más lejano al más
 *  cercano al turno. Lo que sale con la misma anticipación va en un solo paso. Nada activo → []. */
export function serviceBotSteps(
  s: {
    name: string;
    price: number;
    requiresDeposit: boolean;
    depositKind: "FIXED" | "PERCENT" | null;
    depositValue: number | null;
    prepInstructions: string | null;
    /** null: el bot no manda las recomendaciones. */
    prepLeadHours: number | null;
    asksReason: boolean;
    reminders: readonly ServiceReminder[];
  },
  { currency, tz, now }: { currency: string; tz: string; now: Date },
): ServiceBotStep[] {
  const appt = { serviceName: s.name, startsAt: sampleStart(now, tz), tz };
  const asks: string[] = [];
  const booking: string[] = [];
  if (s.asksReason) {
    asks.push("motivo");
    booking.push(ASK_BOOKING_REASON);
  }
  if (s.requiresDeposit) {
    asks.push(depositPart(s.depositKind, s.depositValue, currency));
    const amount = s.depositKind && s.depositValue ? computeDepositAmount(s.price, s.depositKind, s.depositValue) : 0;
    if (amount > 0) booking.push(depositRequired({ ...appt, amount, currency, checkoutUrl: SAMPLE_CHECKOUT }));
  }

  const notices = s.reminders.map((r) => ({
    lead: reminderLeadInHours(r),
    when: `${formatReminderLead(r)} antes`,
    what: r.asksConfirmation ? "Pide confirmar" : "Recuerda el turno",
    messages: [
      r.asksConfirmation
        ? confirmAttendanceRequest(appt)
        : reminderMessage({
            ...appt,
            patientName: SAMPLE_PATIENT,
            when: relativeDayPhrase(reminderMoment(appt.startsAt, r, tz), appt.startsAt, tz),
          }),
    ],
  }));
  if (s.prepInstructions?.trim() && s.prepLeadHours !== null) {
    const prep = prepInstructionsMessage({ ...appt, instructions: s.prepInstructions });
    const same = notices.find((n) => n.lead === s.prepLeadHours);
    if (same) {
      same.what += " y manda recomendaciones";
      same.messages.push(prep);
    } else {
      notices.push({
        lead: s.prepLeadHours,
        when: `${s.prepLeadHours} h antes`,
        what: "Manda recomendaciones",
        messages: [prep],
      });
    }
  }
  notices.sort((a, b) => b.lead - a.lead);

  return [
    ...(asks.length > 0 ? [{ when: "Al reservar", what: `Pide ${asks.join(" y ")}`, messages: booking }] : []),
    ...notices.map(({ when, what, messages }) => ({ when, what, messages })),
  ];
}

/** ¿El nombre tiene todas las palabras de la búsqueda? Sin tildes ni mayúsculas; vacía → true. */
export function matchesServiceName(name: string, query: string): boolean {
  const text = normalize(name);
  return normalize(query)
    .split(/\s+/)
    .every((word) => text.includes(word));
}

/** Textos exactos de la pantalla de Servicios (solo panel). */
export const SERVICE_TEXT = {
  offeredByBot: "Lo ofrece el bot",
  active: (n: number) => `Activos (${n})`,
  paused: (n: number) => `Pausados (${n})`,
  pausedToast: "Servicio pausado: el bot ya no lo ofrece",
  pausedUndone: "Listo, el bot lo vuelve a ofrecer",
  resumed: "El bot ya lo ofrece",
  edit: "Editar",
  botSteps: "Qué hace el bot",
  /** Fin del recorrido del bot. */
  appointment: "El turno",
  received: "Lo que recibe tu paciente",
  noMessages: "El bot agenda el turno y no manda avisos.",
  search: "Buscar servicio",
  clearSearch: "Borrar la búsqueda",
  noMatches: "Ningún servicio coincide.",
  noneActive: "Ningún servicio activo: el bot no ofrece turnos.",
  groups: {
    data: "Datos",
    deposit: "Seña",
    beforeAppointment: "Antes del turno",
    reminders: "Recordatorios",
    onBooking: "Al reservar",
  },
  leaveTitle: "¿Salir sin guardar?",
  leaveDescription: "Los cambios que hiciste se pierden.",
  keepEditing: "Seguir editando",
  leave: "Salir sin guardar",
} as const;
