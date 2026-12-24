import { prisma, type Prisma } from "@nutri-bot/db";
import {
  MercadoPagoUnavailableError,
  SlotUnavailableError,
  cancelAppointment,
  createAppointment,
  createDepositCheckout,
  createPatientToken,
  findPatientByJidOrThrow,
  findOrCreatePatientByJid,
  countBotAiQuestionsToday,
  getTenantAiSettings,
  getTenantAccess,
  getTenantProfessional,
  isMercadoPagoCheckoutAvailable,
  markBotAiQuestionHandedOff,
  notifyMercadoPagoMissingForBooking,
  recordBotAiQuestion,
  recordInquiryMessage,
  respondToAppointmentAttendance,
  runBotAiTool,
} from "@nutri-bot/db/domain";
import { getActiveAgendaAbsence } from "@nutri-bot/db/domain/absences";
import {
  findConversationState,
  findLegacyConversationState,
  loadOrInitializeConversationState,
  loadOrInitializeLegacyConversationState,
  saveConversationState,
  saveLegacyConversationState,
} from "@nutri-bot/db/domain/conversationState";
import {
  resolveTenantSchedulingContext,
  type TenantProfessional,
  type TenantRef,
} from "@nutri-bot/db/domain/tenantScope";
import {
  afterHoursConfigFrom,
  applyTenantBotAiLimits,
  formatClock,
  formatServiceList,
  inquiryBodyFromAiQuestion,
  isBotAiAvailable,
  isExitCommand,
  lateAttendanceAnswer,
  isExitWord,
  isMenuCommand,
  isPortalCommand,
  isWakeWord,
  isWithinAfterHours,
  menuDigit,
  mergeBotAiLimits,
  messages,
  normalize,
  parseBookingReason,
  trimHistory,
  shiftDayKey,
  type AfterHoursConfig,
  type AiTurn,
  type BotAiLimits,
} from "@nutri-bot/core";
import { answerQuestion } from "./ai/ask";
import type { BotAiProvider } from "./ai/provider";
import { getBotAiConfig, getBotAiRuntime } from "./ai/runtime";
import {
  cancelableAppointments,
  listActiveServices,
  nextAvailableDays,
  slotsForDay,
  type DayOption,
} from "./booking";
import { logger } from "./logger";
import { getConversationTenant } from "./tenant";

type Send = (text: string) => Promise<void>;

type Professional = TenantProfessional;
async function conversationProfessional(scope: TenantRef | undefined) {
  return getTenantProfessional((scope ?? await getConversationTenant()).tenantId);
}

function readState(scope: TenantRef | undefined, jid: string) {
  return scope ? findConversationState(scope, jid) : findLegacyConversationState(jid);
}

type PatientRow = Awaited<ReturnType<typeof findOrCreatePatientByJid>>;

/** Opciones inyectables. En producción no se pasan. */
export type ConversationOptions = {
  /** Hora "actual" (default new Date()). Afecta el timeout de sesión, la franja y `at` de la consulta. */
  now?: Date;
  /** SOLO pruebas: reemplaza la franja de Professional. */
  afterHours?: AfterHoursConfig;
  /** SOLO pruebas: reemplaza Professional.phoneJid como destino de las alertas (opción 0 y, desde la
   *  HU-013, turno nuevo) (null = sin alertas). */
  alertJid?: string | null;
  /** HU-012: proveedor de IA. undefined = el del .env (getBotAiRuntime; null si falta la clave);
   *  null = sin IA. Las pruebas pasan uno falso. */
  aiProvider?: BotAiProvider | null;
  /** SOLO pruebas: reemplaza Professional.botAiEnabled. */
  aiEnabled?: boolean;
  /** SOLO pruebas: pisa límites de D6 (sobre getBotAiConfig().limits). */
  aiLimits?: Partial<BotAiLimits>;
  /** HU-012: muestra "escribiendo…" mientras la IA piensa. */
  typing?: () => Promise<void>;
};

/** HU-012: estado de la IA para ESTE mensaje. `provider` no es null si `available`. */
type AiState = { available: boolean; provider: BotAiProvider | null };

const STEP = {
  /** El bot no está atendiendo a este contacto: ignora todo salvo una palabra clave. */
  DORMANT: "DORMANT",
  ASK_NAME: "ASK_NAME",
  MENU: "MENU",
  BOOK_SERVICE: "BOOK_SERVICE",
  BOOK_DAY: "BOOK_DAY",
  BOOK_SLOT: "BOOK_SLOT",
  BOOK_CONFIRM: "BOOK_CONFIRM",
  CANCEL_PICK: "CANCEL_PICK",
  CANCEL_CONFIRM: "CANCEL_CONFIRM",
  CONFIRM_ATTENDANCE: "CONFIRM_ATTENDANCE",
  /** HU-011: el paciente eligió 0; lo que escriba en la sesión se guarda como consulta. */
  AWAIT_INQUIRY: "AWAIT_INQUIRY",
  /** HU-012: modo pregunta; el texto libre va a la IA. */
  AWAIT_QUESTION: "AWAIT_QUESTION",
  /** HU-013: esperando el motivo de consulta (texto libre). */
  BOOK_REASON: "BOOK_REASON",
} as const;

/** Tras este tiempo de inactividad, una conversación abierta vuelve a DORMANT. */
const SESSION_TIMEOUT_MS = Number(process.env.BOT_SESSION_TIMEOUT_MIN ?? 20) * 60_000;

type Ctx = {
  serviceId?: string;
  dayKey?: string;
  days?: DayOption[];
  slots?: string[];
  startsAt?: string;
  apptIds?: string[];
  apptId?: string;
  /** HU-011: consulta de esta sesión. */
  inquiryId?: string;
  /** HU-011: ya se encoló la alerta inmediata en esta sesión. */
  alerted?: boolean;
  /** HU-011: ya se mandó la confirmación en esta sesión. */
  confirmed?: boolean;
  /** Return date already given for a deferred inquiry in this session. */
  deferredUntil?: string;
  /** HU-012: vueltas de esta sesión del modo pregunta (trimHistory). */
  aiHistory?: AiTurn[];
  /** HU-012 (D4 c): última pregunta "derivable" con 0 y su fila de BotAiQuestion. */
  lastQuestion?: string;
  lastQuestionLogId?: string;
  /** HU-013: motivo aceptado (parseBookingReason "ok"), entre BOOK_REASON y el "sí". */
  reason?: string;
};

async function loadState(scope: TenantRef | undefined, jid: string): Promise<{ step: string; ctx: Ctx; updatedAt: Date }> {
  const row = scope
    ? await loadOrInitializeConversationState(scope, jid, STEP.DORMANT)
    : await loadOrInitializeLegacyConversationState(jid, STEP.DORMANT);
  return { step: row.step, ctx: (row.context ?? {}) as Ctx, updatedAt: row.updatedAt };
}

async function openingMenu(tenant: TenantRef, now: Date, menu: string, normalGreeting: string) {
  const absence = await getActiveAgendaAbsence(tenant, now);
  if (!absence) return normalGreeting;
  return `${messages.absenceGreeting(absence.endsOn, shiftDayKey(absence.endsOn, 1))}\n\n${menu}`;
}

async function save(scope: TenantRef | undefined, jid: string, step: string, ctx: Ctx = {}): Promise<void> {
  const context = ctx as unknown as Prisma.InputJsonValue;
  if (scope) await saveConversationState(scope, jid, step, context);
  else await saveLegacyConversationState(jid, step, context);
}

function parseChoice(text: string, max: number): number | null {
  const n = Number(text.trim().replace(/\D/g, ""));
  if (!Number.isInteger(n) || n < 1 || n > max) return null;
  return n - 1;
}

// \b de JS no trata vocales acentuadas como caracteres de palabra, así que
// "sí" (la forma en que el bot mismo pide responder) no matcheaba contra
// \b. Se usa (?!\p{L}) en su lugar: sigue exigiendo que no venga pegado a
// otra letra (para no confundir "si" con "sino"), pero sí funciona con tildes.
function isYes(text: string): boolean {
  return /^(s[ií]|si|dale|ok|confirmo|listo|obvio)(?!\p{L})/iu.test(text.trim());
}
function isNo(text: string): boolean {
  return /^(no|n|nel|mejor no)(?!\p{L})/iu.test(text.trim());
}
async function sendPortalLink(tenant: TenantRef, jid: string, send: Send): Promise<void> {
  const patient = await findPatientByJidOrThrow(tenant, jid);
  if (patient.tenantId !== tenant.tenantId) throw new Error("portal_link_without_tenant");
  const token = createPatientToken({ patientId: patient.id, tenantId: patient.tenantId }, 15);
  const url = `${process.env.AUTH_URL}/portal/login?token=${token}`;
  await send(messages.portalLink(url));
}

export async function handleIncoming(
  jid: string,
  text: string,
  send: Send,
  opts: ConversationOptions = {},
  scope?: TenantRef,
): Promise<void> {
  const now = opts.now ?? new Date();
  // HU-028c (D-c1 b): la profesional del consultorio de la conversación (opción 5, zona y nombre de la IA).
  const tenant = scope ?? await getConversationTenant();
  const pro = await getTenantProfessional(tenant.tenantId);

  // Interruptor global: la nutricionista puede apagar el bot desde el panel.
  if (pro.botPaused) return;
  // "portal" es lo que el portal le dice al paciente que escriba: manda el link en cualquier estado, sin tocarlo.
  // Silencio, sin alta, solo para quien nunca le escribió otra cosa al bot del consultorio ni fue cargado en el panel.
  if (isPortalCommand(text)) {
    const known = await prisma.patient.findUnique({
      where: { tenantId_whatsappJid: { tenantId: tenant.tenantId, whatsappJid: jid } },
      select: { id: true },
    });
    if (known) await sendPortalLink(tenant, jid, send);
    return;
  }

  // HU-030: gate before conversation state, patient writes or AI. Lookup errors
  // propagate to the transport's existing error handler without replying.
  const access = await getTenantAccess(tenant.tenantId, now);
  if (access.mode !== "full") {
    if (access.mode === "read_only" && menuDigit(text, 4) === "4") {
      await sendPortalLink(tenant, jid, send);
    }
    return;
  }

  // Attendance must never create a patient from a stale or foreign conversation hint.
  const attendanceJid = jid.replace(/^(\d+):\d+(@(?:s\.whatsapp\.net|lid))$/, "$1$2");
  const saved = await readState(scope, attendanceJid);
  if (saved?.step === STEP.CONFIRM_ATTENDANCE && !isExitWord(text) &&
      !(isWakeWord(text) && /\bmenu\b/.test(normalize(text)))) {
    const late = now.getTime() - saved.updatedAt.getTime() > SESSION_TIMEOUT_MS;
    if (!late || lateAttendanceAnswer(text) !== null) {
      return handleConfirmAttendance(scope, attendanceJid, text, (saved.context ?? {}) as Ctx, send, now, saved.updatedAt);
    }
    if (!isWakeWord(text)) return;
  }

  const patient = await findOrCreatePatientByJid(tenant, jid);
  const state = await loadState(scope, jid);
  const ctx = state.ctx;
  let step = state.step;

  // HU-012: la opción 5 existe solo con el interruptor prendido Y un proveedor (clave en el .env).
  const provider = opts.aiProvider !== undefined ? opts.aiProvider : (getBotAiRuntime()?.provider ?? null);
  const aiEnabled = opts.aiEnabled ?? pro.botAiEnabled;
  const ai: AiState = {
    available: isBotAiAvailable({ enabled: aiEnabled, hasProvider: provider !== null }),
    provider,
  };
  const menuText = messages.menu({ withQuestions: ai.available });

  // Una conversación abierta pero inactiva vuelve a estar "dormida". Excepción: la confirmación de
  // asistencia se pide días antes del turno, así que un "sí"/"no" tardío sigue valiendo, pero solo
  // si el mensaje ENTERO es una respuesta clara (lateAttendanceAnswer); lo demás, silencio.
  const late = step !== STEP.DORMANT && now.getTime() - state.updatedAt.getTime() > SESSION_TIMEOUT_MS;
  if (late && !(step === STEP.CONFIRM_ATTENDANCE && lateAttendanceAnswer(text) !== null)) {
    step = STEP.DORMANT;
  }

  // --- Bot dormido: solo reacciona a una palabra clave ---
  if (step === STEP.DORMANT) {
    if (!isWakeWord(text)) return; // silencio total ante mensajes normales
    if (!patient.name) {
      await save(scope, jid, STEP.ASK_NAME);
      await send(messages.ASK_NAME);
    } else {
      const greeting = await openingMenu(tenant, now, menuText, messages.welcomeBack(patient.name, menuText));
      await save(scope, jid, STEP.MENU);
      await send(greeting);
    }
    return;
  }

  // --- Conversación abierta ---
  // HU-011 (P3): esperando la consulta, salir/menú solo si el mensaje ENTERO es el comando,
  // para que "¿puedo salir a correr?" se guarde como consulta.
  if (step === STEP.AWAIT_INQUIRY) {
    if (isExitCommand(text)) {
      await save(scope, jid, STEP.DORMANT);
      await send(messages.DORMANT_BYE);
      return;
    }
    if (isMenuCommand(text)) {
      await save(scope, jid, STEP.MENU);
      await send(menuText);
      return;
    }
    return handleInquiryText(scope, jid, text, ctx, patient, pro, send, opts, now, menuText, ai);
  }

  // HU-012: modo pregunta. Comandos estrictos y dígitos sueltos no llaman a la IA.
  if (step === STEP.AWAIT_QUESTION) {
    if (isExitCommand(text)) {
      await save(scope, jid, STEP.DORMANT);
      await send(messages.DORMANT_BYE);
      return;
    }
    if (isMenuCommand(text)) {
      await save(scope, jid, STEP.MENU);
      await send(menuText);
      return;
    }
    const d = menuDigit(text, 5);
    if (d === "0" && ctx.lastQuestion) {
      return handoffFromQuestion(scope, jid, ctx, patient, pro, send, opts, now);
    }
    if (d !== null) return handleMenu(scope, jid, d, send, pro, opts, now, menuText, ai);
    return handleQuestionText(scope, jid, text, ctx, tenant, patient, pro, send, opts, now, ai);
  }

  // HU-013: paso del motivo. Texto libre: solo comandos estrictos (mensaje entero).
  if (step === STEP.BOOK_REASON) {
    if (isExitCommand(text)) {
      await save(scope, jid, STEP.DORMANT);
      await send(messages.DORMANT_BYE);
      return;
    }
    if (isMenuCommand(text)) {
      await save(scope, jid, STEP.MENU);
      await send(menuText);
      return;
    }
    return handleBookReason(scope, jid, text, ctx, send, menuText);
  }

  if (isExitWord(text)) {
    await save(scope, jid, STEP.DORMANT);
    await send(messages.DORMANT_BYE);
    return;
  }

  if (step === STEP.ASK_NAME) {
    const name = text.trim().slice(0, 80);
    if (name.length < 2) {
      await send(messages.ASK_NAME);
      return;
    }
    const greeting = await openingMenu(tenant, now, menuText, messages.greetByName(name, menuText));
    await prisma.patient.update({ where: { id: patient.id, ...(scope && { tenantId: scope.tenantId }) }, data: { name } });
    await save(scope, jid, STEP.MENU);
    await send(greeting);
    return;
  }

  if (isWakeWord(text) && /\bmenu\b/.test(normalize(text))) {
    await save(scope, jid, STEP.MENU);
    await send(menuText);
    return;
  }

  switch (step) {
    case STEP.MENU:
      return handleMenu(scope, jid, text, send, pro, opts, now, menuText, ai);
    case STEP.BOOK_SERVICE:
      return handleBookService(scope, jid, text, send);
    case STEP.BOOK_DAY:
      return handleBookDay(scope, jid, text, ctx, send);
    case STEP.BOOK_SLOT:
      return handleBookSlot(scope, jid, text, ctx, send);
    case STEP.BOOK_CONFIRM:
      return handleBookConfirm(scope, jid, text, ctx, patient.id, send, menuText, opts);
    case STEP.CANCEL_PICK:
      return handleCancelPick(scope, jid, text, ctx, send);
    case STEP.CANCEL_CONFIRM:
      return handleCancelConfirm(scope, jid, text, ctx, send, menuText);
    case STEP.CONFIRM_ATTENDANCE:
      return handleConfirmAttendance(scope, attendanceJid, text, ctx, send, now, state.updatedAt);
    default:
      await save(scope, jid, STEP.MENU);
      await send(menuText);
  }
}

async function handleMenu(
  scope: TenantRef | undefined,
  jid: string,
  text: string,
  send: Send,
  pro: Professional,
  opts: ConversationOptions,
  now: Date,
  menuText: string,
  ai: AiState,
): Promise<void> {
  const choice = text.trim().replace(/\D/g, "");

  if (choice === "1") {
    const services = await listActiveServices(...(scope ? [scope] : []));
    if (services.length === 0) {
      await send("Todavía no hay servicios disponibles para reservar. Probá más tarde.");
      return;
    }
    await save(scope, jid, STEP.BOOK_SERVICE);
    await send(
      messages.askService(
        services
          .map((s, i) => `${i + 1}. *${s.name}* (${s.durationMin} min)`)
          .join("\n"),
      ),
    );
    return;
  }

  if (choice === "2") {
    const patient = await findPatientByJidOrThrow((scope ?? await getConversationTenant()), jid);
    const appts = await cancelableAppointments(patient.id, ...(scope ? [scope] : []));
    if (appts.length === 0) {
      await send(messages.NO_APPTS_TO_CANCEL);
      await send(menuText);
      return;
    }
    await save(scope, jid, STEP.CANCEL_PICK, { apptIds: appts.map((a) => a.id) });
    await send(
      messages.askWhichToCancel(
        appts.map((a) => ({ serviceName: a.service.name, startsAt: a.startsAt })),
        pro.timezone,
      ),
    );
    return;
  }

  if (choice === "3") {
    const services = await listActiveServices(...(scope ? [scope] : []));
    await send(
      messages.pricesMessage(
        formatServiceList(
          services.map((s) => ({
            name: s.name,
            description: s.description,
            price: s.price.toString(),
            durationMin: s.durationMin,
          })),
          pro.currency,
        ),
        pro.acceptedInsurances,
      ),
    );
    return;
  }

  if (choice === "4") {
    return sendPortalLink(scope ?? await getConversationTenant(), jid, send);
  }

  if (choice === "0") {
    const absence = await getActiveAgendaAbsence(scope ?? await getConversationTenant(), now);
    if (absence) {
      await send(messages.deferredInquiry(shiftDayKey(absence.endsOn, 1), false));
      await save(scope, jid, STEP.AWAIT_INQUIRY, { alerted: false, confirmed: false });
      return;
    }
    const config = afterHoursConfigFor(pro, opts);
    if (isWithinAfterHours(now, config, pro.timezone)) {
      // HU-011: fuera de horario no se alerta en el momento; se pide la consulta.
      await send(
        messages.afterHoursHandoff({ attendFrom: formatClock(config.end), attendTo: formatClock(config.start) }),
      );
      await save(scope, jid, STEP.AWAIT_INQUIRY, { alerted: false, confirmed: false });
      return;
    }
    const target = await handoffAlertTarget(scope, opts);
    const patient = target ? await findPatientByJidOrThrow((scope ?? await getConversationTenant()), jid) : null;
    await send(messages.HANDOFF);
    if (target && patient) {
      await enqueueHandoffAlert(patient, target);
    }
    // HU-011 (D4): de día también se captura lo que escriba después.
    await save(scope, jid, STEP.AWAIT_INQUIRY, { alerted: Boolean(target), confirmed: false });
    return;
  }

  // HU-012: opción 5 (oculta si la IA no está disponible: como hoy, no se entiende).
  if (choice === "5" && ai.available) {
    await save(scope, jid, STEP.AWAIT_QUESTION, { aiHistory: [] }); // historial nuevo al entrar (P7)
    await send(messages.QUESTION_MODE_INTRO);
    return;
  }

  await send(messages.NOT_UNDERSTOOD);
}

async function handleBookService(scope: TenantRef | undefined, jid: string, text: string, send: Send): Promise<void> {
  const services = await listActiveServices(...(scope ? [scope] : []));
  const idx = parseChoice(text, services.length);
  if (idx === null) {
    await send(messages.NOT_UNDERSTOOD);
    return;
  }
  const service = services[idx]!;
  const days = await (scope ? nextAvailableDays(service.id, undefined, scope) : nextAvailableDays(service.id));
  if (days.length === 0) {
    await send("No hay turnos disponibles en las próximas semanas. Escribí *menú* para volver.");
    await save(scope, jid, STEP.MENU);
    return;
  }
  await save(scope, jid, STEP.BOOK_DAY, { serviceId: service.id, days });
  await send(messages.askDay(days));
}

async function handleBookDay(scope: TenantRef | undefined, jid: string, text: string, ctx: Ctx, send: Send): Promise<void> {
  const days = ctx.days ?? [];
  const idx = parseChoice(text, days.length);
  if (idx === null || !ctx.serviceId) {
    await send(messages.NOT_UNDERSTOOD);
    return;
  }
  const day = days[idx]!;
  const slots = await slotsForDay(ctx.serviceId, day.dayKey, ...(scope ? [scope] : []));
  if (slots.length === 0) {
    await send(messages.NO_SLOTS);
    await save(scope, jid, STEP.MENU);
    return;
  }
  const iso = slots.map((s) => s.toISOString());
  await save(scope, jid, STEP.BOOK_SLOT, {
    serviceId: ctx.serviceId,
    dayKey: day.dayKey,
    slots: iso,
    ...(ctx.reason ? { reason: ctx.reason } : {}), // HU-013: motivo conservado tras SLOT_TAKEN
  });
  const pro = await conversationProfessional(scope);
  await send(messages.askSlot(slots, pro.timezone));
}

async function handleBookSlot(scope: TenantRef | undefined, jid: string, text: string, ctx: Ctx, send: Send): Promise<void> {
  const slots = ctx.slots ?? [];
  const idx = parseChoice(text, slots.length);
  if (idx === null || !ctx.serviceId) {
    await send(messages.NOT_UNDERSTOOD);
    return;
  }
  const startsAt = slots[idx]!;
  // HU-013: el motivo ya lo dejó antes de que se ocupara el horario anterior: no se pide de nuevo.
  if (ctx.reason) return sendBookingSummary(scope, jid, { serviceId: ctx.serviceId, startsAt, reason: ctx.reason }, send);
  const service = await prisma.service.findUniqueOrThrow({ where: { id: ctx.serviceId, ...(scope && { tenantId: scope.tenantId }) } });
  // HU-013: si el servicio pide motivo, se pide antes del resumen.
  if (service.asksReason) {
    await save(scope, jid, STEP.BOOK_REASON, { serviceId: ctx.serviceId, startsAt });
    await send(messages.ASK_BOOKING_REASON);
    return;
  }
  return sendBookingSummary(scope, jid, { serviceId: ctx.serviceId, startsAt }, send);
}

/** HU-013: resumen de confirmación (lo usan handleBookSlot y handleBookReason). */
async function sendBookingSummary(
  scope: TenantRef | undefined,
  jid: string,
  b: { serviceId: string; startsAt: string; reason?: string },
  send: Send,
): Promise<void> {
  const [service, pro] = await Promise.all([
    prisma.service.findUniqueOrThrow({ where: { id: b.serviceId, ...(scope && { tenantId: scope.tenantId }) } }),
    conversationProfessional(scope),
  ]);
  await save(scope, jid, STEP.BOOK_CONFIRM, {
    serviceId: b.serviceId,
    startsAt: b.startsAt,
    ...(b.reason ? { reason: b.reason } : {}),
  });
  await send(
    messages.confirmBooking({
      serviceName: service.name,
      startsAt: new Date(b.startsAt),
      price: service.price.toString(),
      tz: pro.timezone,
      currency: pro.currency,
      reason: b.reason ?? null,
    }),
  );
}

/** HU-013: paso del motivo (D1–D3). El texto inválido no se guarda. */
async function handleBookReason(
  scope: TenantRef | undefined,
  jid: string,
  text: string,
  ctx: Ctx,
  send: Send,
  menuText: string,
): Promise<void> {
  if (!ctx.serviceId || !ctx.startsAt) {
    await save(scope, jid, STEP.MENU);
    await send(menuText);
    return;
  }
  const b = { serviceId: ctx.serviceId, startsAt: ctx.startsAt };
  const r = parseBookingReason(text);
  switch (r.kind) {
    case "skip":
      return sendBookingSummary(scope, jid, b, send);
    case "ok":
      return sendBookingSummary(scope, jid, { ...b, reason: r.reason }, send);
    case "tooShort":
      await save(scope, jid, STEP.BOOK_REASON, b);
      await send(messages.BOOKING_REASON_TOO_SHORT);
      return;
    case "tooLong":
      await save(scope, jid, STEP.BOOK_REASON, b);
      await send(messages.BOOKING_REASON_TOO_LONG);
      return;
  }
}

async function handleBookConfirm(
  scope: TenantRef | undefined,
  jid: string,
  text: string,
  ctx: Ctx,
  patientId: string,
  send: Send,
  menuText: string,
  opts: ConversationOptions,
): Promise<void> {
  if (isNo(text)) {
    await send("Sin problema, no reservé nada. Escribí *menú* si querés hacer otra cosa.");
    await save(scope, jid, STEP.MENU);
    return;
  }
  if (!isYes(text)) {
    await send('Respondé *sí* para confirmar o *no* para cancelar.');
    return;
  }
  if (!ctx.serviceId || !ctx.startsAt) {
    await save(scope, jid, STEP.MENU);
    await send(menuText);
    return;
  }

  let serviceName: string | null = null;
  try {
    const [service, pro] = await Promise.all([
      prisma.service.findUniqueOrThrow({ where: { id: ctx.serviceId, ...(scope && { tenantId: scope.tenantId }) } }),
      conversationProfessional(scope),
    ]);
    serviceName = service.name;
    const tenant = (scope ?? await getConversationTenant());
    // HU-023 (D3): sin cuenta de Mercado Pago usable no se crea el turno con seña.
    if (service.requiresDeposit && !(await isMercadoPagoCheckoutAvailable(tenant))) {
      await depositUnavailable(scope, patientId, service.name, send);
      await save(scope, jid, STEP.MENU);
      return;
    }
    const appointment = await createAppointment(tenant, {
      patientId,
      serviceId: ctx.serviceId,
      startsAt: new Date(ctx.startsAt),
      createdBy: "PATIENT",
      notifyPatient: false,
      reason: ctx.reason ?? null,
      professionalAlertJid: opts.alertJid,
    });
    if (appointment.status === "AWAITING_PAYMENT") {
      const checkout = await createDepositCheckout(tenant, appointment.id);
      await send(messages.depositRequired({ serviceName: service.name, startsAt: appointment.startsAt, tz: pro.timezone, amount: checkout.amount, currency: pro.currency, checkoutUrl: checkout.checkoutUrl }));
    } else {
      await send(messages.bookingConfirmed({ serviceName: service.name, startsAt: appointment.startsAt, tz: pro.timezone }));
    }
  } catch (err) {
    if (err instanceof SlotUnavailableError) {
      // HU-013: si dejó motivo, se le ofrecen otros días del mismo servicio sin perderlo.
      if (ctx.reason) {
        const days = await (scope ? nextAvailableDays(ctx.serviceId, undefined, scope) : nextAvailableDays(ctx.serviceId));
        if (days.length > 0) {
          await save(scope, jid, STEP.BOOK_DAY, { serviceId: ctx.serviceId, days, reason: ctx.reason });
          await send(messages.slotTakenKeepReason(days));
          return;
        }
      }
      await send(messages.SLOT_TAKEN);
    } else if (err instanceof MercadoPagoUnavailableError) {
      // HU-023: carrera (la cuenta se cayó entre el chequeo y el checkout). El turno ya quedó
      // cancelado por el catch de createDepositCheckout.
      await depositUnavailable(scope, patientId, serviceName ?? "", send);
    } else {
      // Provider errors may contain request headers with the access token.
      logger.error({ errorType: err instanceof Error ? err.name : "UnknownError" }, "Error creando turno desde el bot");
      await send("Hubo un problema al reservar. Escribí *menú* e intentá de nuevo.");
    }
  }
  await save(scope, jid, STEP.MENU);
}

/** HU-023 (D3/D5): avisa al paciente que la seña no está disponible y a la profesional (tope 24 h). */
async function depositUnavailable(scope: TenantRef | undefined, patientId: string, serviceName: string, send: Send): Promise<void> {
  await send(messages.DEPOSIT_UNAVAILABLE);
  try {
    const tenant = (scope ?? await getConversationTenant());
    const patient = await prisma.patient.findUnique({ where: { id: patientId, tenantId: tenant.tenantId }, select: { name: true, phone: true } });
    if (patient) {
      await notifyMercadoPagoMissingForBooking(tenant, { patientName: patient.name, patientPhone: patient.phone, serviceName });
    }
  } catch (err) {
    // Un error al encolar no cambia lo que ve el paciente.
    logger.error({ errorType: err instanceof Error ? err.name : "UnknownError" }, "Error avisando que falta Mercado Pago");
  }
}

async function handleCancelPick(scope: TenantRef | undefined, jid: string, text: string, ctx: Ctx, send: Send): Promise<void> {
  const ids = ctx.apptIds ?? [];
  const idx = parseChoice(text, ids.length);
  if (idx === null) {
    await send(messages.NOT_UNDERSTOOD);
    return;
  }
  const apptId = ids[idx]!;
  const appt = await prisma.appointment.findUnique({
    where: { id: apptId, ...(scope && { tenantId: scope.tenantId }) },
    include: { service: true },
  });
  if (!appt || appt.status !== "CONFIRMED") {
    await send("Ese turno ya no está activo. Escribí *menú* para volver.");
    await save(scope, jid, STEP.MENU);
    return;
  }
  const pro = await conversationProfessional(scope);
  await save(scope, jid, STEP.CANCEL_CONFIRM, { apptId });
  await send(
    messages.confirmCancel({
      serviceName: appt.service.name,
      startsAt: appt.startsAt,
      tz: pro.timezone,
    }),
  );
}

async function handleCancelConfirm(
  scope: TenantRef | undefined,
  jid: string,
  text: string,
  ctx: Ctx,
  send: Send,
  menuText: string,
): Promise<void> {
  if (isNo(text)) {
    await send("Listo, dejo el turno como está. Escribí *menú* para volver.");
    await save(scope, jid, STEP.MENU);
    return;
  }
  if (!isYes(text)) {
    await send('Respondé *sí* para cancelar o *no* para dejarlo.');
    return;
  }
  if (!ctx.apptId) {
    await save(scope, jid, STEP.MENU);
    await send(menuText);
    return;
  }

  const appt = await prisma.appointment.findUnique({
    where: { id: ctx.apptId, ...(scope && { tenantId: scope.tenantId }) },
    include: { service: true },
  });
  if (appt && appt.status === "CONFIRMED") {
    await cancelAppointment((scope ?? await getConversationTenant()), { id: ctx.apptId, by: "PATIENT", notifyPatient: false });
    const pro = await conversationProfessional(scope);
    await send(
      messages.cancelDone({
        serviceName: appt.service.name,
        startsAt: appt.startsAt,
        tz: pro.timezone,
      }),
    );
  } else {
    await send("Ese turno ya no estaba activo.");
  }
  await save(scope, jid, STEP.MENU);
}

async function handleConfirmAttendance(
  scope: TenantRef | undefined,
  jid: string,
  text: string,
  ctx: Ctx,
  send: Send,
  now: Date,
  promptUpdatedAt: Date,
): Promise<void> {
  if (typeof ctx.apptId !== "string" || !ctx.apptId) return;
  const attending = isYes(text) ? true : isNo(text) ? false : null;
  const details = await respondToAppointmentAttendance((scope ?? await getConversationTenant()), {
    id: ctx.apptId, whatsappJid: jid, attending, now, promptUpdatedAt,
  });
  if (!details) return;
  if (attending === null) {
    await send("Respondé *sí* si vas a poder venir, o *no* si no vas a poder.");
    return;
  }
  await send(attending ? messages.attendanceConfirmedThanks(details) : messages.attendanceDeclinedNotice(details));
  await save(scope, jid, STEP.MENU);
}

// --- HU-011: consultas por la opción 0 ---

function afterHoursConfigFor(pro: Professional, opts: ConversationOptions): AfterHoursConfig {
  return opts.afterHours ?? afterHoursConfigFrom(pro);
}

async function handoffAlertTarget(scope: TenantRef | undefined, opts: ConversationOptions) {
  const { tenantId } = (scope ?? await getConversationTenant());
  const { professional } = await resolveTenantSchedulingContext(prisma, tenantId);
  const toJid = opts.alertJid !== undefined ? opts.alertJid : professional.phoneJid;
  return toJid ? { tenantId, toJid } : null;
}

/** Alerta inmediata "quiere hablar con vos" (la misma de antes de la HU-011). */
async function enqueueHandoffAlert(
  patient: { name: string | null; phone: string },
  target: { tenantId: string; toJid: string },
): Promise<void> {
  await prisma.outboundMessage.create({
    data: {
      ...target,
      kind: "PROFESSIONAL_ALERT",
      body: messages.professionalHandoffAlert({ patientName: patient.name, patientPhone: patient.phone }),
    },
  });
}

async function handleInquiryText(
  scope: TenantRef | undefined,
  jid: string,
  text: string,
  ctx: Ctx,
  patient: PatientRow,
  pro: Professional,
  send: Send,
  opts: ConversationOptions,
  now: Date,
  menuText: string,
  ai: AiState,
): Promise<void> {
  // P4: un dígito suelto es una opción del menú, no una consulta (HU-012: el 5 si hay IA).
  const d = menuDigit(text, ai.available ? 5 : 4);
  if (d !== null) return handleMenu(scope, jid, d, send, pro, opts, now, menuText, ai);

  const config = afterHoursConfigFor(pro, opts);
  const afterHours = isWithinAfterHours(now, config, pro.timezone); // según la hora de ESTE mensaje
  const tenant = scope ?? await getConversationTenant();
  const absence = await getActiveAgendaAbsence(tenant, now);
  const { inquiry } = await recordInquiryMessage(tenant, {
    patientId: patient.id,
    text,
    at: now,
    afterHours,
    deferred: Boolean(absence),
    inquiryId: ctx.inquiryId,
  });
  const priorDeferral = inquiry.id === ctx.inquiryId ? ctx.deferredUntil : undefined;
  const deferredUntil = absence ? shiftDayKey(absence.endsOn, 1) : priorDeferral;

  let alerted = ctx.alerted ?? false;
  // Cruce de franja (empezó de noche, escribe de día): alerta inmediata, salvo que la consulta
  // ya sea nocturna (entonces va en el resumen y no se notifica dos veces).
  if (!deferredUntil && !afterHours && !alerted && !inquiry.receivedAfterHours) {
    const target = await handoffAlertTarget(scope, opts);
    if (target) {
      await enqueueHandoffAlert(patient, target);
      alerted = true;
    }
  }
  if (absence && deferredUntil !== priorDeferral) {
    await send(messages.deferredInquiry(shiftDayKey(absence.endsOn, 1), true));
  } else if (!ctx.confirmed && !deferredUntil) {
    await send(
      afterHours
        ? messages.inquirySavedAfterHours({ attendFrom: formatClock(config.end) })
        : messages.INQUIRY_SAVED_DAY,
    );
  }
  // El save renueva updatedAt: la sesión de 20 minutos sigue abierta.
  await save(scope, jid, STEP.AWAIT_INQUIRY, { inquiryId: inquiry.id, alerted, confirmed: true, ...(deferredUntil && { deferredUntil }) });
}

/** Mensaje entrante sin texto (audio, foto sin epígrafe, sticker, documento…). D8. */
export async function handleIncomingMedia(
  jid: string,
  send: Send,
  opts: ConversationOptions = {},
  scope?: TenantRef,
): Promise<void> {
  const now = opts.now ?? new Date();
  const tenant = scope ?? await getConversationTenant();
  const pro = await getTenantProfessional(tenant.tenantId);
  if (pro.botPaused) return;
  if ((await getTenantAccess(tenant.tenantId, now)).mode !== "full") return;
  // Una lectura sin inicialización no crea pacientes ni estado para contactos desconocidos.
  const row = await readState(scope, jid);
  if (
    !row ||
    (row.step !== STEP.AWAIT_INQUIRY &&
      row.step !== STEP.AWAIT_QUESTION &&
      row.step !== STEP.BOOK_REASON)
  ) {
    return;
  }
  if (now.getTime() - row.updatedAt.getTime() > SESSION_TIMEOUT_MS) return; // silencio, como hoy
  // HU-012: en el modo pregunta la IA solo entiende texto.
  // HU-013: en el paso del motivo solo se guarda texto.
  await send(
    row.step === STEP.AWAIT_QUESTION
      ? messages.AI_TEXT_ONLY
      : row.step === STEP.BOOK_REASON
        ? messages.BOOKING_REASON_TEXT_ONLY
        : messages.INQUIRY_TEXT_ONLY,
  );
  await save(scope, jid, row.step, (row.context ?? {}) as Ctx);
}

// --- HU-012: preguntas al bot con IA (opción 5) ---

/** D4 (c): "0" desde el modo pregunta con una pregunta previa → consulta con la pregunta cargada. */
async function handoffFromQuestion(
  scope: TenantRef | undefined,
  jid: string,
  ctx: Ctx,
  patient: PatientRow,
  pro: Professional,
  send: Send,
  opts: ConversationOptions,
  now: Date,
): Promise<void> {
  const config = afterHoursConfigFor(pro, opts);
  const afterHours = isWithinAfterHours(now, config, pro.timezone);
  const tenant = scope ?? await getConversationTenant();
  const absence = await getActiveAgendaAbsence(tenant, now);
  const deferredUntil = absence ? shiftDayKey(absence.endsOn, 1) : undefined;
  const { inquiry } = await recordInquiryMessage(tenant, {
    patientId: patient.id,
    deferred: Boolean(absence),
    // Sección 15 (P6): con prefijo, para que ella sepa que la IA ya respondió algo.
    text: inquiryBodyFromAiQuestion(ctx.lastQuestion ?? ""),
    at: now,
    afterHours,
    inquiryId: null,
  });
  if (ctx.lastQuestionLogId) {
    await markBotAiQuestionHandedOff({
      id: ctx.lastQuestionLogId,
      patientId: patient.id,
      tenantId: (scope ?? await getConversationTenant()).tenantId,
      at: now,
    });
  }
  let alerted = false;
  // De día: alerta inmediata (HU-011). De noche: va en el resumen de la mañana.
  if (!deferredUntil && !afterHours && !inquiry.receivedAfterHours) {
    const target = await handoffAlertTarget(scope, opts);
    if (target) {
      await enqueueHandoffAlert(patient, target);
      alerted = true;
    }
  }
  // P6: solo la confirmación de la HU-011 (la consulta ya está cargada).
  await send(
    deferredUntil ? messages.deferredInquiry(deferredUntil, true)
      : afterHours ? messages.inquirySavedAfterHours({ attendFrom: formatClock(config.end) }) : messages.INQUIRY_SAVED_DAY,
  );
  await save(scope, jid, STEP.AWAIT_INQUIRY, { inquiryId: inquiry.id, alerted, confirmed: true, ...(deferredUntil && { deferredUntil }) });
}

/** Texto libre en el modo pregunta: va a la IA (con límites, registro y limpieza de formato). */
async function handleQuestionText(
  scope: TenantRef | undefined,
  jid: string,
  text: string,
  ctx: Ctx,
  tenant: TenantRef,
  patient: PatientRow,
  pro: Professional,
  send: Send,
  opts: ConversationOptions,
  now: Date,
  ai: AiState,
): Promise<void> {
  if (!ai.available || !ai.provider) {
    // La apagaron (o se fue la clave) en medio de la sesión.
    await save(scope, jid, STEP.MENU);
    await send(messages.AI_UNAVAILABLE);
    return;
  }
  void opts.typing?.().catch(() => {}); // "escribiendo…" (no se espera)
  const title = pro.title?.trim();
  let limits: BotAiLimits;
  let result: Awaited<ReturnType<typeof answerQuestion>>;
  try {
    // HU-028c (D10a): topes del consultorio sobre los del .env; el override de pruebas sigue ganando.
    limits = mergeBotAiLimits(
      applyTenantBotAiLimits(getBotAiConfig().limits, await getTenantAiSettings(tenant)),
      opts.aiLimits,
    );
    result = await answerQuestion(
      {
        provider: ai.provider,
        limits,
        countToday: () =>
          countBotAiQuestionsToday({ tenantId: tenant.tenantId, patientId: patient.id, now, tz: pro.timezone }),
        record: (row) =>
          recordBotAiQuestion({ ...row, tenantId: tenant.tenantId, patientId: patient.id, askedAt: now }),
        runTool: (name, input) =>
          runBotAiTool({
            name,
            input,
            patientId: patient.id,
            tenantId: tenant.tenantId,
            now,
            afterHours: opts.afterHours,
          }),
        log: logger,
      },
      {
        text,
        history: ctx.aiHistory ?? [],
        now,
        tz: pro.timezone,
        professionalName: title ? `${title} ${pro.name}` : pro.name,
      },
    );
  } catch (err) {
    // Falla de base (topes, conteo o registro). Solo el nombre del error: uno de Prisma puede traer los
    // argumentos, o sea el texto de la pregunta. El paciente sigue en el modo pregunta.
    logger.error({ errName: err instanceof Error ? err.name : typeof err }, "Error de base en el modo pregunta");
    await save(scope, jid, STEP.AWAIT_QUESTION, ctx);
    await send(messages.AI_ERROR);
    return;
  }
  const history = result.turn
    ? trimHistory([...(ctx.aiHistory ?? []), result.turn], limits.historyTurns)
    : (ctx.aiHistory ?? []);
  const next: Ctx = { aiHistory: history };
  if (result.question) {
    next.lastQuestion = result.question;
    if (result.logId) next.lastQuestionLogId = result.logId;
  } else {
    // TOO_LONG: se conserva la pregunta derivable anterior.
    if (ctx.lastQuestion) next.lastQuestion = ctx.lastQuestion;
    if (ctx.lastQuestionLogId) next.lastQuestionLogId = ctx.lastQuestionLogId;
  }
  // Se guarda ANTES de mandar: un mensaje encolado detrás (D14) ya ve el historial. Renueva la sesión.
  await save(scope, jid, STEP.AWAIT_QUESTION, next);
  await send(result.reply);
}
