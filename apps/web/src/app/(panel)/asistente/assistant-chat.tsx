"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition, type CSSProperties } from "react";
import { AnimatePresence, LayoutGroup, m, useReducedMotionConfig } from "motion/react";
import { ArrowUp, CalendarDays, CalendarRange, HandCoins, Plus, UserRound, Wallet, type LucideIcon } from "lucide-react";
import type { AssistantIdea, AssistantIdeaKind, AssistantOpening } from "@nutri-bot/core";
import { AccountAvatar } from "@/components/shell/account-avatar";
import { Alert, Button, FormError, cn } from "@/components/ui";
import { fades, springs } from "@/lib/motion";
import { DetailDisclosure } from "../pacientes/[id]/detail-disclosure";
import { askAssistantAction, type AssistantMessage } from "./actions";
import { AnswerCard } from "./answer-cards";
import { AnswerText, revealMs } from "./answer-text";
import { Aurora } from "./aurora";
import { NumaOrb, useOrbMotion } from "./numa-orb";

const TEXT = {
  title: "Asistente",
  newConversation: "Nueva conversación",
  greeting: (hello: string, name: string | null) => (name ? `${hello}, ${name}.` : `${hello}.`),
  noAppointments: "Hoy la agenda está tranquila.",
  thinking: "Pensando…",
  placeholder: "¿En qué te ayudo?",
  followUp: "¿Qué más querés saber?",
  ask: "Preguntar",
  disclaimer: "Responde una IA con tus datos. Revisá lo importante.",
  error: "No pude responder. Probá de nuevo.",
  unavailable: "El asistente todavía no está disponible. Avisale a quien te instaló el sistema.",
  technicalDetail: "Ver detalle técnico",
  keyDetail: (name: string) => `Falta cargar la variable ${name} en el servidor.`,
  you: "Vos",
  assistant: "Asistente",
} as const;

const IDEA_ICONS: Record<AssistantIdeaKind, LucideIcon> = {
  day: CalendarDays,
  patient: UserRound,
  deposit: HandCoins,
  week: CalendarRange,
  billing: Wallet,
};

const MAX_LINES = 5;

/**
 * Asistente (HU-017b-4, §4.7). La conversación vive en memoria (no se guarda en ningún lado). Vacío, el campo está al
 * centro bajo la esfera; con la primera pregunta baja y la esfera viaja al lado de la respuesta. Lo que consultó se ve en
 * tarjetas. Si falla, la pregunta vuelve al campo.
 */
export function AssistantChat({
  available,
  keyEnvName,
  greetingName = null,
  opening,
  ask: send = askAssistantAction,
}: {
  available: boolean;
  keyEnvName: string;
  greetingName?: string | null;
  /** Lo que viene en la agenda y qué conviene preguntar. */
  opening: AssistantOpening;
  /** Solo para la vista de prueba (dev-diseno): respuestas de ejemplo, sin IA ni base. */
  ask?: typeof askAssistantAction;
}) {
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [asking, setAsking] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const reduced = Boolean(useReducedMotionConfig());
  const inFlight = useRef(false);
  // Cambia con "Nueva conversación": una respuesta que llega después se descarta.
  const conversation = useRef(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const [composerHeight, setComposerHeight] = useState(0);
  // Índice de la respuesta recién llegada: es la única que entra con movimiento.
  const [freshIndex, setFreshIndex] = useState(-1);
  // La sugerencia señalada: la esfera se despierta un poco y el campo muestra su pregunta.
  const [tempted, setTempted] = useState<AssistantIdea | null>(null);

  const busy = pending || asking !== null;
  const hasConversation = messages.length > 0 || asking !== null;
  const orb = useOrbMotion(busy ? 1 : question.trim() !== "" || (tempted !== null && !hasConversation) ? 0.4 : 0);
  const hintText = hasConversation ? TEXT.followUp : (tempted?.question ?? TEXT.placeholder);
  const lastAnswer = asking === null ? messages.length - 1 : -1;

  // El campo crece de 1 a 5 líneas.
  const resize = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    const style = window.getComputedStyle(el);
    const px = (v: string) => parseFloat(v) || 0;
    const borders = px(style.borderTopWidth) + px(style.borderBottomWidth);
    const padding = px(style.paddingTop) + px(style.paddingBottom);
    // border-box: alto = contenido + padding (scrollHeight) + bordes.
    const max = (px(style.lineHeight) || 22) * MAX_LINES + padding + borders;
    const wanted = el.scrollHeight + borders;
    el.style.height = `${Math.min(wanted, max)}px`;
    el.style.overflowY = wanted > max ? "auto" : "hidden";
  }, []);

  useLayoutEffect(resize, [question, resize]);

  // Alto del composer para el espaciador del celular (crece con el campo y con el error).
  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setComposerHeight(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // La conversación baja sola al último mensaje (y al "Pensando…").
  useLayoutEffect(() => {
    if (!hasConversation) return;
    // Hasta el final de la columna: el campo (fijo o sticky) queda debajo del último mensaje, sin taparlo. Con
    // scrollIntoView y no window.scrollTo: en la compu el que scrollea es el workspace, no la ventana.
    endRef.current?.scrollIntoView({ block: "end", behavior: reduced ? "auto" : "smooth" });
  }, [messages.length, asking, hasConversation, reduced]);

  function ask(text: string) {
    const q = text.trim();
    if (!q || inFlight.current || !available) return;
    inFlight.current = true;
    const id = conversation.current;
    // Las tarjetas son para mirar: no vuelven al servidor.
    const history = messages.map(({ role, content }) => ({ role, content }));
    const cards = messages.map((msg) => msg.cards);
    setError(null);
    setQuestion("");
    setAsking(q);
    startTransition(async () => {
      let res: Awaited<ReturnType<typeof askAssistantAction>> | null = null;
      try {
        res = await send(history, q);
      } catch {
        res = null;
      }
      inFlight.current = false;
      if (id !== conversation.current) return;
      setAsking(null);
      if (res?.ok) {
        setMessages(res.messages.map((msg, i) => (cards[i] ? { ...msg, cards: cards[i] } : msg)));
        setFreshIndex(res.messages.length - 1);
      } else {
        setError(TEXT.error);
        // La pregunta vuelve al campo, salvo que ya haya escrito otra cosa.
        setQuestion((current) => (current.trim() === "" ? q : current));
        inputRef.current?.focus();
      }
    });
  }

  function reset() {
    // Arriba de todo antes de vaciar: el campo vuelve al centro desde donde se lo ve.
    topRef.current?.scrollIntoView({ block: "end" });
    conversation.current += 1;
    inFlight.current = false;
    setFreshIndex(-1);
    setMessages([]);
    setAsking(null);
    setError(null);
    setQuestion("");
    inputRef.current?.focus();
  }

  function pickIdea(s: AssistantIdea) {
    setTempted(null);
    if (s.prefill === undefined) {
      ask(s.question);
      return;
    }
    setQuestion(s.prefill);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
  }

  // El saludo aparece palabra por palabra, como las respuestas.
  const greeting = TEXT.greeting(opening.greeting, greetingName).split(" ");
  const headline = (opening.line ?? TEXT.noAppointments).split(" ");
  const word = (text: string, i: number) => (
    <span key={i}>
      <span className="ai-word" style={{ "--d": `${180 + i * 60}ms` } as CSSProperties}>
        {text}
      </span>{" "}
    </span>
  );

  const disclaimer = (
    <p id="asistente-aviso" className="mt-3 text-center text-footnote text-muted-foreground">
      {TEXT.disclaimer}
    </p>
  );

  return (
    // Desde 1024 px la columna llega al borde de abajo (sin el padding inferior del main) y el campo queda pegado ahí
    // con `sticky`; en el celular es `fixed` y un espaciador del mismo alto evita que tape el último mensaje.
    <div className="ink-accent relative isolate flex flex-col lg:-mb-8 lg:min-h-[calc(100dvh-3.25rem)]">
      <Aurora motion={orb} off={hasConversation} />
      <header ref={topRef} className="flex min-h-11 items-center justify-between gap-4">
        <h1 className="text-title-1 font-medium">{TEXT.title}</h1>
        {hasConversation ? (
          <Button variant="secondary" className="home-enter rounded-full" onClick={reset}>
            <Plus aria-hidden />
            {TEXT.newConversation}
          </Button>
        ) : null}
      </header>

      <LayoutGroup>
        <div className={cn("mx-auto flex w-full max-w-3xl flex-1 flex-col", !hasConversation && "lg:justify-center lg:pb-[8vh]")}>
          {!available ? (
            <Alert tone="info" className="my-6">
              <p>{TEXT.unavailable}</p>
              <DetailDisclosure label={TEXT.technicalDetail}>
                <p className="text-footnote text-muted-foreground">
                  <code translate="no">{TEXT.keyDetail(keyEnvName)}</code>
                </p>
              </DetailDisclosure>
            </Alert>
          ) : null}

          {!hasConversation ? (
            <div className="flex flex-col items-center pb-6 pt-8 text-center [@media(max-height:700px)]:pt-2 lg:pb-8 lg:pt-0">
              <m.span layoutId="numa-orb" transition={springs.standard} className="ai-ignite block rounded-full">
                <NumaOrb motion={orb} className="ai-orb-hero" follow />
              </m.span>
              {/* Dos tonos, como las tarjetas del Inicio: primero el saludo, después el dato. */}
              <h2 className="mt-8 max-w-[40rem] text-balance text-[1.5rem] font-semibold leading-[1.18] tracking-[-0.025em] lg:mt-11 lg:text-[2.75rem] lg:leading-[1.1] lg:tracking-[-0.035em]">
                <span className="block text-muted-foreground">{greeting.map(word)}</span>
                {headline.map((text, i) => word(text, greeting.length + i))}
              </h2>
            </div>
          ) : null}

          <div role="log" aria-live="polite" aria-relevant="additions" className={cn(hasConversation && "flex-1 space-y-8 pb-8 pt-8")}>
            {messages.map((msg, i) =>
              msg.role === "user" ? (
                <Question key={i}>{msg.content}</Question>
              ) : (
                <div key={i} className="relative sm:pl-14">
                  {i === lastAnswer ? <TravelingOrb motion={orb} /> : null}
                  <span className="sr-only">{TEXT.assistant}: </span>
                  <AnswerText text={msg.content} fresh={i === freshIndex} />
                  {msg.cards ? (
                    <div className="mt-5 space-y-3">
                      {msg.cards.map((card, c) => (
                        <AnswerCard
                          key={c}
                          card={card}
                          className={i === freshIndex ? "ai-card" : undefined}
                          style={{ "--d": `${revealMs(msg.content) * 0.6 + c * 90}ms` } as CSSProperties}
                        />
                      ))}
                    </div>
                  ) : null}
                </div>
              ),
            )}

            {asking !== null ? (
              <>
                <m.div
                  initial={reduced ? { opacity: 0 } : { opacity: 0, y: 28, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={reduced ? fades.fast : springs.standard}
                  className="origin-bottom-right"
                >
                  <Question>{asking}</Question>
                </m.div>
                <div className="relative min-h-10 sm:pl-14">
                  <TravelingOrb motion={orb} />
                  {/* Espera a que la esfera llegue a su lugar. */}
                  <p role="status" className="home-enter flex min-h-10 items-center text-body" style={order(6)}>
                    <span className="ai-shimmer">{TEXT.thinking}</span>
                  </p>
                </div>
              </>
            ) : null}
          </div>

          <m.div
            ref={composerRef}
            layout="position"
            layoutDependency={hasConversation}
            transition={springs.standard}
            className={cn(
              "fixed inset-x-0 bottom-0 z-20 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:sticky lg:px-0",
              hasConversation ? "ai-dock pt-8 lg:pb-5" : "ai-dock ai-dock--empty pt-8 lg:pb-0 lg:pt-0",
            )}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                ask(question);
              }}
              className="group/ask relative"
            >
              <span aria-hidden data-busy={busy || undefined} className="ai-glow" />
              <div className="ai-field">
                <span aria-hidden data-busy={busy || undefined} className="ai-ring" />
                <div className="ai-field-content relative min-w-0 flex-1">
                  {question === "" ? (
                    <AnimatePresence initial={false}>
                      <m.span
                        key={hintText}
                        aria-hidden
                        className="pointer-events-none absolute inset-0 flex items-center truncate pl-6 text-[1.1875rem] text-muted-foreground"
                        initial={{ opacity: 0, y: reduced ? 0 : 10, filter: "blur(6px)" }}
                        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                        exit={{ opacity: 0, y: reduced ? 0 : -10, filter: "blur(6px)" }}
                        transition={springs.quick}
                      >
                        {hintText}
                      </m.span>
                    </AnimatePresence>
                  ) : null}
                  <textarea
                    ref={inputRef}
                    rows={1}
                    value={question}
                    onChange={(e) => {
                      setQuestion(e.target.value);
                      if (error) setError(null);
                    }}
                    aria-label={TEXT.placeholder}
                    aria-describedby="asistente-aviso"
                    disabled={!available}
                    enterKeyHint="send"
                    className="relative block w-full resize-none bg-transparent py-[1.125rem] pl-6 pr-2 text-[1.1875rem] leading-7 outline-none"
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        ask(question);
                      }
                    }}
                  />
                </div>
                <Button
                  type="submit"
                  size="icon"
                  loading={busy}
                  disabled={!available || question.trim() === ""}
                  aria-label={TEXT.ask}
                  className="ai-field-content m-2.5 size-11 shrink-0 self-end rounded-full transition-[transform,background-color,color] duration-300 ease-out-soft disabled:scale-90 disabled:bg-black/[0.06] disabled:text-foreground/50 disabled:opacity-100 [&_svg]:size-5"
                >
                  {busy ? null : <ArrowUp strokeWidth={2.25} aria-hidden />}
                </Button>
              </div>
            </form>
            <AnimatePresence initial={false}>
              {error ? (
                <m.div key="error" className="mt-3 px-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fades.fast}>
                  <FormError message={error} />
                </m.div>
              ) : null}
            </AnimatePresence>
            {hasConversation ? disclaimer : null}
          </m.div>

          {!hasConversation ? (
            // Sin cajas: texto, y una sola gota de vidrio que va hasta la sugerencia señalada.
            <ul
              className="-mx-6 flex overflow-x-auto px-4 py-2 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:justify-center sm:overflow-visible lg:mt-4"
              onPointerLeave={() => setTempted(null)}
            >
              {opening.ideas.map((idea, i) => {
                const Icon = IDEA_ICONS[idea.kind];
                return (
                  <li key={idea.kind} className="ai-word shrink-0" style={{ "--d": `${1150 + i * 70}ms` } as CSSProperties}>
                    <button
                      type="button"
                      disabled={!available}
                      aria-label={idea.question}
                      onClick={() => pickIdea(idea)}
                      onPointerEnter={(e) => e.pointerType === "mouse" && setTempted(idea)}
                      onFocus={() => setTempted(idea)}
                      onBlur={() => setTempted(null)}
                      className="press relative isolate flex min-h-11 items-center gap-2 rounded-full px-4 text-callout font-medium outline-none disabled:opacity-40"
                    >
                      <AnimatePresence>
                        {tempted === idea ? (
                          <m.span
                            aria-hidden
                            layoutId="asistente-gota"
                            className="ai-lens"
                            style={{ borderRadius: 999 }}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={springs.fling}
                          />
                        ) : null}
                      </AnimatePresence>
                      {idea.patient ? (
                        <AccountAvatar seed={idea.patient.id} initials="" className="size-5" />
                      ) : (
                        <Icon className="size-[1.125rem] shrink-0" strokeWidth={1.75} aria-hidden />
                      )}
                      {idea.title}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
          {!hasConversation ? <div className="hidden lg:absolute lg:inset-x-0 lg:bottom-5 lg:block">{disclaimer}</div> : null}
          <div aria-hidden className="lg:hidden" style={{ height: composerHeight }} />
          <div ref={endRef} aria-hidden />
        </div>
      </LayoutGroup>
    </div>
  );
}

const order = (i: number) => ({ "--i": i }) as CSSProperties;

/** La misma esfera en todos lados: al montarse en otro turno, Motion la hace viajar desde el anterior. */
function TravelingOrb({ motion }: { motion: ReturnType<typeof useOrbMotion> }) {
  return (
    <m.span layoutId="numa-orb" transition={springs.standard} className="mb-3 block w-fit rounded-full sm:absolute sm:left-0 sm:top-0 sm:mb-0">
      <NumaOrb motion={motion} className="[--orb:2.25rem]" />
    </m.span>
  );
}

function Question({ children }: { children: string }) {
  return (
    <div className="flex justify-end">
      {/* relative: contiene al texto solo para lectores, que si no estira la página. */}
      <p className="relative max-w-[85%] whitespace-pre-wrap break-words rounded-3xl rounded-br-lg bg-[#ebe9ec] px-5 py-3 text-body">
        <span className="sr-only">{TEXT.you}: </span>
        {children}
      </p>
    </div>
  );
}
