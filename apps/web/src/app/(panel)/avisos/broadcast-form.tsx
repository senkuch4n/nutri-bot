"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, m, useReducedMotionConfig } from "motion/react";
import { Check, Clock } from "lucide-react";
import { OUTBOX_TEXT } from "@nutri-bot/core";
import { BrandSurface } from "@/components/brand-surface";
import { AccountAvatar } from "@/components/shell/account-avatar";
import { Button, FormError, cn } from "@/components/ui";
import { deferredDeletes, useDeferredDelete, type DeferredDeleteOptions } from "@/lib/deferred-delete";
import { springs } from "@/lib/motion";
import { notify } from "@/lib/notify";
import { broadcastMessageAction, type BroadcastState } from "./actions";

const T = OUTBOX_TEXT;
type BroadcastAction = (prev: BroadcastState, formData: FormData) => Promise<BroadcastState>;

/** Escribir → revisar → esperar el plazo de "Deshacer" → salió. */
type Phase = "write" | "review" | "wait" | "sent";

const MIN_LENGTH = 3;
const UNDO_SECONDS = 8;
/** Lo que se queda "En camino" antes de dejar la burbuja vacía de nuevo. */
const SENT_MS = 2900;
/** Mensajes que se ven volar, como mucho: con cientos de pacientes la animación dura lo mismo. */
const MAX_FLIGHTS = 24;
const FLIGHT = { delay: 0.12, stagger: 0.032, duration: 0.62 };

const titles = (connected: boolean): Record<Phase, string> => ({
  write: T.broadcastTitle,
  review: T.previewTitle,
  wait: T.waitingTitle,
  sent: connected ? T.sentTitle : T.queuedTitle,
});

interface Flight {
  index: number;
  from: { x: number; y: number };
  to: { x: number; y: number };
}

/**
 * Aviso a todas las pacientes (D13, D14). Se escribe adentro de la burbuja que les llega y todo pasa en el mismo
 * lugar: "Revisar y enviar" → "Enviar a N pacientes" → 8 s para deshacer. Nada se encola durante el plazo; recién al
 * vencer corre la action. Mientras está pendiente o enviándose, el navegador avisa al cerrar o recargar (y si igual
 * se cierra, no se manda). Si se va a otra pantalla del panel, el plazo sigue en un toast con "Deshacer".
 *
 * `sendAction` es opcional y se define siempre **del lado cliente** (la demo de /dev-diseno, Q18):
 * nunca se pasa una función desde un componente de servidor.
 */
export function BroadcastForm({
  patientCount,
  crowd,
  connected,
  sendAction = broadcastMessageAction,
}: {
  patientCount: number;
  /** Las primeras pacientes que lo reciben; el resto se resume en "+N". */
  crowd: readonly { id: string; initials: string }[];
  /** Con WhatsApp desconectado el aviso queda en la cola. */
  connected: boolean;
  sendAction?: BroadcastAction;
}) {
  const [phase, setPhase] = useState<Phase>("write");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [flights, setFlights] = useState<Flight[]>([]);
  // Cada aviso enviado estrena burbuja.
  const [round, setRound] = useState(0);
  const router = useRouter();
  const deferred = useDeferredDelete();
  const reduced = Boolean(useReducedMotionConfig());
  const stageRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const crowdRef = useRef<HTMLUListElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const safeRef = useRef<HTMLButtonElement>(null);
  /** El aviso programado: uno por vez, aunque haya doble clic. */
  const pending = useRef<{ id: string; timer: number; options: DeferredDeleteOptions } | null>(null);
  const mounted = useRef(true);
  const disabled = patientCount === 0;
  const rest = patientCount - crowd.length;
  const places = crowd.length + (rest > 0 ? 1 : 0);
  const flightCount = Math.min(patientCount, MAX_FLIGHTS);
  /** Cuándo llega el último mensaje de cada avatar: ahí aparece su marca. */
  const landsAt = (place: number) =>
    reduced ? 0 : FLIGHT.delay + FLIGHT.duration + (Math.ceil(((place + 1) * flightCount) / places) - 1) * FLIGHT.stagger - 0.05;

  // La burbuja crece con el texto.
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [body, round]);

  // El botón que se tocó ya no está: el foco pasa al más seguro del paso.
  useEffect(() => {
    if (phase === "review" || phase === "wait") safeRef.current?.focus({ preventScroll: true });
    if (phase !== "sent") return;
    const timer = window.setTimeout(() => {
      setBody("");
      setFlights([]);
      setRound((n) => n + 1);
      setPhase("write");
    }, SENT_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);

  // Si se va a otra pantalla durante el plazo, lo sigue el toast de siempre: ni se pierde ni sale sin aviso.
  const deferredRef = useRef(deferred);
  deferredRef.current = deferred;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const entry = pending.current;
      if (!entry) return;
      pending.current = null;
      window.clearTimeout(entry.timer);
      if (deferredDeletes.undo(entry.id)) deferredRef.current(entry.options);
    };
  }, []);

  function backToEdit() {
    setPhase("write");
    textareaRef.current?.focus({ preventScroll: true });
  }

  function review() {
    if (body.trim().length < MIN_LENGTH) {
      setError(T.emptyBody);
      textareaRef.current?.focus();
      return;
    }
    setError(null);
    setPhase("review");
  }

  function send() {
    const text = body.trim();
    // Defensa en profundidad: nunca se programa un comunicado vacío ni dos veces el mismo.
    if (pending.current || text.length < MIN_LENGTH || disabled) return;
    const fd = new FormData();
    fd.set("body", text);
    let sent = patientCount;
    const options: DeferredDeleteOptions = {
      key: `broadcast:${crypto.randomUUID()}`,
      message: T.scheduled(patientCount),
      undoneMessage: T.undone,
      guardUnload: true,
      errorMessage: T.error,
      commit: async () => {
        const r = await sendAction({ ok: false }, fd);
        if (r.ok) sent = r.sent ?? sent;
        return { ok: r.ok, error: r.error };
      },
      onCommitted: () => notify.saved(T.committed(sent)),
    };
    const id = deferredDeletes.schedule(options);
    pending.current = { id, options, timer: window.setTimeout(() => void commit(id), UNDO_SECONDS * 1000) };
    setPhase("wait");
  }

  async function commit(id: string) {
    pending.current = null;
    const result = await deferredDeletes.commit(id);
    if (!result.ok) {
      // El texto sigue en la burbuja.
      notify.error(T.error);
      setPhase("write");
      return;
    }
    router.refresh();
    if (!mounted.current) return;
    if (!reduced) setFlights(measureFlights());
    setPhase("sent");
  }

  function undo() {
    const entry = pending.current;
    // Llegó tarde: ya está saliendo.
    if (!entry || !deferredDeletes.undo(entry.id)) return;
    window.clearTimeout(entry.timer);
    pending.current = null;
    notify.saved(T.undone);
    backToEdit();
  }

  /** De la burbuja al grupo, medido sobre la tarjeta. Los mensajes se reparten en orden entre los avatares. */
  function measureFlights(): Flight[] {
    const stage = stageRef.current?.getBoundingClientRect();
    const bubble = bubbleRef.current?.getBoundingClientRect();
    if (!stage || !bubble || !crowdRef.current) return [];
    const center = (r: DOMRect) => ({ x: r.left - stage.left + r.width / 2, y: r.top - stage.top + r.height / 2 });
    const from = center(bubble);
    const targets = [...crowdRef.current.children].map((el) => center(el.getBoundingClientRect()));
    return Array.from({ length: flightCount }, (_, index) => ({
      index,
      from,
      to: targets[Math.floor((index * targets.length) / flightCount)]!,
    }));
  }

  const title = titles(connected)[phase];
  const lifted = phase === "review" || phase === "wait";
  const Landed = connected ? Check : Clock;

  return (
    <BrandSurface className="home-enter rounded-[2rem]">
      <div
        ref={stageRef}
        className="relative p-5 sm:p-8 lg:p-11"
        onKeyDown={(e: KeyboardEvent) => {
          if (e.key === "Escape" && phase === "review") backToEdit();
        }}
      >
        <h2 className="sr-only">{T.broadcastTitle}</h2>
        <p role="status" className="grid text-title-1 font-medium">
          <AnimatePresence initial={false}>
            <m.span
              key={title}
              className="col-start-1 row-start-1"
              initial={{ opacity: 0, y: 12, filter: "blur(4px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, y: -12, filter: "blur(4px)" }}
              transition={springs.standard}
            >
              {title}
            </m.span>
          </AnimatePresence>
        </p>

        <div className="mt-6 grid items-center gap-5 md:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)] md:gap-8 xl:gap-16">
          <m.div
            key={round}
            ref={bubbleRef}
            className={cn(
              "origin-bottom-left rounded-[1.625rem] rounded-bl-lg bg-background px-5 py-4 transition-shadow duration-300 sm:px-6 sm:py-5",
              "focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--brand)]",
              lifted
                ? "shadow-[0_26px_50px_-20px_oklch(0.4_calc(0.1*var(--brand-chroma))_var(--brand-hue)/0.55)]"
                : "shadow-[0_10px_30px_-14px_oklch(0.4_calc(0.08*var(--brand-chroma))_var(--brand-hue)/0.35)]",
            )}
            initial={round === 0 ? false : { opacity: 0, scale: 0.96, x: 0, y: 12 }}
            animate={
              phase === "sent"
                ? { opacity: 0, scale: 0.3, x: "60%", y: 0 }
                : { opacity: 1, scale: lifted ? 1.02 : 1, x: 0, y: 0 }
            }
            transition={springs.standard}
          >
            <label htmlFor="comunicado-texto" className="sr-only">
              {T.fieldLabel}
            </label>
            <textarea
              ref={textareaRef}
              id="comunicado-texto"
              name="body"
              rows={4}
              maxLength={1000}
              value={body}
              readOnly={phase !== "write"}
              disabled={disabled}
              onChange={(e) => {
                setBody(e.target.value);
                if (error) setError(null);
              }}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "comunicado-error comunicado-alcance" : "comunicado-alcance"}
              placeholder={T.placeholder}
              className="block max-h-[45dvh] min-h-28 w-full resize-none overflow-y-auto bg-transparent text-[1.1875rem] leading-relaxed caret-[var(--brand)] outline-none placeholder:text-placeholder"
            />
          </m.div>

          <div>
            <p id="comunicado-alcance" className={cn("text-callout text-foreground/70", !disabled && "mb-4 md:mb-5")}>
              {disabled ? (
                T.noRecipients
              ) : (
                <>
                  <span className="mr-2 text-metric-md font-medium tabular-nums text-foreground md:mr-0 md:block">{patientCount}</span>
                  {T.crowd(patientCount)}
                </>
              )}
            </p>
            <ul ref={crowdRef} aria-hidden className="flex">
              {crowd.map((p, i) => (
                <CrowdItem key={p.id} index={i} lit={phase !== "write"} landed={phase === "sent"} icon={Landed} landsAt={landsAt(i)}>
                  <AccountAvatar seed={p.id} initials={p.initials} className="size-full" />
                </CrowdItem>
              ))}
              {rest > 0 ? (
                <CrowdItem index={crowd.length} lit={phase !== "write"} landed={phase === "sent"} icon={Landed} landsAt={landsAt(crowd.length)}>
                  <span className="grid size-full place-items-center rounded-full bg-background text-footnote font-semibold tabular-nums">
                    +{rest}
                  </span>
                </CrowdItem>
              ) : null}
            </ul>
          </div>
        </div>

        <div id="comunicado-error">
          <FormError message={error} />
        </div>

        {/* El alto es fijo: la tarjeta no salta cuando el paso no tiene botones. */}
        <div className="mt-6 min-h-12">
          <m.div
            key={phase}
            className="flex flex-wrap gap-2.5"
            initial={phase === "write" && round === 0 ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={springs.standard}
          >
            {phase === "write" ? (
              <Button type="button" size="lg" className={PILL} onClick={review} disabled={disabled}>
                {T.review}
              </Button>
            ) : null}
            {phase === "review" ? (
              <>
                <Button type="button" size="lg" className={PILL} onClick={send}>
                  {T.send(patientCount)}
                </Button>
                <Button
                  ref={safeRef}
                  type="button"
                  size="lg"
                  variant="ghost"
                  className={cn(PILL, "bg-background/75 hover:bg-background")}
                  onClick={backToEdit}
                >
                  {T.backToEdit}
                </Button>
              </>
            ) : null}
            {phase === "wait" ? (
              <Button ref={safeRef} type="button" size="lg" className={cn(PILL, "gap-3 pl-3")} onClick={undo}>
                <Countdown />
                {T.undo}
              </Button>
            ) : null}
          </m.div>
        </div>

        {phase === "sent"
          ? flights.map(({ index, from, to }) => (
              <m.span
                key={index}
                aria-hidden
                className="pointer-events-none absolute -left-2 -top-1.5 z-20 h-3 w-4 rounded-full rounded-bl-sm bg-background shadow-card"
                initial={{ x: from.x, y: from.y, scale: 2.6, opacity: 0 }}
                animate={{
                  x: [from.x, (from.x + to.x) / 2, to.x],
                  // Un arco, no una línea recta.
                  y: [from.y, (from.y + to.y) / 2 - 46, to.y],
                  scale: [2.6, 1.4, 0.8],
                  opacity: [0, 1, 1, 0],
                }}
                transition={{
                  duration: FLIGHT.duration,
                  delay: FLIGHT.delay + index * FLIGHT.stagger,
                  ease: "easeInOut",
                  opacity: {
                    duration: FLIGHT.duration,
                    delay: FLIGHT.delay + index * FLIGHT.stagger,
                    times: [0, 0.2, 0.92, 1],
                  },
                }}
              />
            ))
          : null}
      </div>
    </BrandSurface>
  );
}

const PILL = "h-12 rounded-full px-6 max-sm:flex-1";

/** Un lugar del grupo: encimado mientras se escribe, se abre al revisar y queda marcado cuando le llega el mensaje. */
function CrowdItem({
  index,
  lit,
  landed,
  icon: Icon,
  landsAt,
  children,
}: {
  index: number;
  lit: boolean;
  landed: boolean;
  icon: typeof Check;
  /** Segundos hasta que aparece la marca. */
  landsAt: number;
  children: ReactNode;
}) {
  return (
    <li
      className={cn(
        "relative size-10 shrink-0 rounded-full ring-2 ring-[oklch(0.95_calc(0.02*var(--brand-glow))_var(--brand-hue))] transition-transform duration-500 ease-out-soft motion-reduce:transform-none md:size-8 xl:size-10 2xl:size-12",
        index > 0 && "-ml-2",
      )}
      style={{ transform: lit ? `translateX(${index * 0.125}rem)` : undefined, transitionDelay: `${index * 20}ms` }}
    >
      {children}
      <m.span
        // Por encima de las iniciales del avatar.
        className="absolute inset-0 z-10 grid place-items-center rounded-full bg-[var(--brand)] text-background"
        initial={false}
        animate={{ scale: landed ? 1 : 0, opacity: landed ? 1 : 0 }}
        transition={landed ? { ...springs.fling, delay: landsAt } : springs.quick}
      >
        <Icon className="size-4" strokeWidth={2.5} />
      </m.span>
    </li>
  );
}

/** Los segundos que quedan para deshacer, con el anillo que se vacía. */
function Countdown() {
  const [left, setLeft] = useState(UNDO_SECONDS);
  useEffect(() => {
    const timer = window.setInterval(() => setLeft((n) => Math.max(n - 1, 1)), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <span aria-hidden className="relative grid size-7 place-items-center text-footnote tabular-nums">
      <svg viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth={2.5} className="absolute inset-0 !size-full -rotate-90">
        <circle cx={14} cy={14} r={12} className="opacity-25" />
        <m.circle
          cx={14}
          cy={14}
          r={12}
          strokeLinecap="round"
          initial={{ pathLength: 1 }}
          animate={{ pathLength: 0 }}
          transition={{ duration: UNDO_SECONDS, ease: "linear" }}
        />
      </svg>
      {left}
    </span>
  );
}
