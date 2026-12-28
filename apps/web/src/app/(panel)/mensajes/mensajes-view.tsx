"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, LayoutGroup, m, type Variants } from "motion/react";
import { ArrowUp, Check, ChevronLeft, Moon } from "lucide-react";
import { normalize } from "@nutri-bot/core";
import { AutoRefresh } from "@/components/auto-refresh";
import { BlurredPhone } from "@/components/blurred-phone";
import { BrandSurface } from "@/components/brand-surface";
import { RollingText } from "@/components/rolling-text";
import { SearchPill } from "@/components/search-pill";
import { SelectionGlide } from "@/components/selection-glide";
import { AccountAvatar } from "@/components/shell/account-avatar";
import { useOverflowEdges } from "@/components/shell/use-overflow-edges";
import { Button, cn } from "@/components/ui";
import { useDeferredDelete, usePendingDeletions } from "@/lib/deferred-delete";
import { fades, springs } from "@/lib/motion";
import { notify } from "@/lib/notify";
import { markInquiryAnsweredAction, retryInquiryReplyAction, sendInquiryReplyAction } from "./actions";

type Status = "PENDING" | "ANSWERED";

/** Una respuesta mandada desde el panel. SENDING: recién tocó enviar y el servidor todavía no contestó. */
export type ReplyRow = {
  /** null mientras es SENDING. */
  id: string | null;
  key: string;
  body: string;
  status: "SENDING" | "PENDING" | "SENT" | "FAILED";
  sentLabel: string;
};

/** Fila serializable (sin Date ni funciones). */
export type InquiryRow = {
  id: string;
  status: Status;
  patientId: string;
  /** null → "Sin nombre". */
  name: string | null;
  initials: string;
  /** Teléfono con formato, o HIDDEN_NUMBER_TEXT. */
  phoneLabel: string;
  /** null para los contactos que no muestran el número (@lid). */
  waUrl: string | null;
  /** "Hoy, 16:30" · "Jueves 8 de octubre, 10:00". */
  nextAppointment: string | null;
  /** Título del plan activo. */
  plan: string | null;
  /** En la lista: "22:40" si es de hoy; si no, "ayer" · "hace 2 días". */
  whenLabel: string;
  /** En la conversación: "Ayer, 9:15" · "Martes 22 de diciembre, 10:08". */
  receivedLabel: string;
  receivedISO: string;
  receivedSort: number;
  /** "Respondida hace 2 días". */
  answeredLabel: string | null;
  answeredSort: number;
  afterHours: boolean;
  /** Los mensajes que mandó, uno por renglón. */
  body: string;
  /** De la más vieja a la más nueva. */
  replies: ReplyRow[];
};

export const MENSAJES_TEXT = {
  title: "Mensajes",
  pendingSummary: (n: number) => (n === 0 ? "Estás al día." : n === 1 ? "1 consulta espera tu respuesta." : `${n} consultas esperan tu respuesta.`),
  pending: (n: number) => `Por responder (${n})`,
  answered: "Respondidas",
  search: "Buscar en los mensajes",
  clearSearch: "Borrar la búsqueda",
  noMatches: "Ningún mensaje coincide.",
  noName: "Sin nombre",
  afterHours: "Fuera de horario",
  back: "Mensajes",
  record: "Ver ficha",
  nextAppointment: "Próximo turno",
  plan: "Plan",
  conversation: "Conversación",
  write: (name: string | null) => (name ? `Escribile a ${name}` : "Escribí tu respuesta"),
  openWhatsApp: "Abrir WhatsApp",
  send: (name: string) => `Enviar por WhatsApp a ${name}`,
  replyHint: "Se manda desde tu WhatsApp.",
  disconnected: "WhatsApp está desconectado: lo que escribas sale cuando se conecte.",
  connect: "Conectar",
  sending: "Enviando…",
  waiting: "Sale cuando WhatsApp se conecte",
  sent: "Enviado",
  failed: "No se envió",
  retry: "Reintentar",
  sendError: "No se pudo enviar el mensaje. Probá de nuevo.",
  markAnswered: "Ya respondí",
  marked: "Marcada como respondida",
  undone: "Listo, sigue pendiente",
  error: "No se pudo marcar la consulta. Probá de nuevo.",
  justAnswered: "Respondida recién",
  doneTitle: "Estás al día",
  doneDescription: "Cuando alguien toque «Hablar con la nutricionista» en WhatsApp, lo vas a ver acá.",
} as const;

const T = MENSAJES_TEXT;
/** Con más consultas que estas aparece el buscador. */
const SEARCH_OVER = 8;
/** Lo que tarda la entrada escalonada (home-enter); después, buscar no la repite. */
const INTRO_MS = 1000;
/** Con un mensaje saliendo se mira más seguido, para pasar de "Enviando" a "Enviado". */
const REFRESH = { idle: 30, sending: 3 };
const DETAIL_ID = "consulta-elegida";

/** 1: la elegida está más abajo en la lista; -1: más arriba. */
type Direction = 1 | -1;
/** La conversación nueva entra desde donde se movió la selección, y la anterior se va para el otro lado. */
const SWAP: Variants = {
  enter: (d: Direction) => ({ opacity: 0, y: 28 * d, filter: "blur(6px)" }),
  center: { opacity: 1, y: 0, filter: "blur(0px)", transition: { ...springs.standard, opacity: { duration: 0.25 } } },
  exit: (d: Direction) => ({ opacity: 0, y: -20 * d, filter: "blur(6px)", transition: fades.fast }),
};

export function inquiryAnsweredKey(id: string): string {
  return `inquiry-answered:${id}`;
}

function messagesOf(row: InquiryRow): string[] {
  return row.body.split("\n").map((t) => t.trim()).filter(Boolean);
}

/** El chat de WhatsApp, con lo escrito ya puesto en el campo. No manda nada. */
export function replyUrl(waUrl: string, draft: string): string {
  const text = draft.trim();
  return text ? `${waUrl}?text=${encodeURIComponent(text)}` : waUrl;
}

/**
 * Bandeja de consultas: la lista y, al lado, la conversación elegida (en el celular, una pantalla y después la otra).
 * "Ya respondí" es diferido (D16): la fila se desliza a "Respondidas", se abre la siguiente y hay 8 s para deshacer.
 */
export function MensajesView({ rows: saved, connected = true }: { rows: InquiryRow[]; connected?: boolean }) {
  const router = useRouter();
  // Lo recién enviado se ve en el acto; cuando el servidor lo devuelve (misma clave), manda lo del servidor.
  const [outgoing, setOutgoing] = useState<ReadonlyMap<string, ReplyRow[]>>(new Map());
  const rows = useMemo(() => withOutgoing(saved, outgoing), [saved, outgoing]);
  const pendingKeys = usePendingDeletions();
  const deferred = useDeferredDelete();

  // Durante los 8 s del "Deshacer" la consulta ya se ve en "Respondidas" (en la base sigue PENDING).
  const { pending, answered } = useMemo(() => {
    const p: InquiryRow[] = [];
    const a: InquiryRow[] = [];
    for (const r of rows) {
      if (r.status === "PENDING" && !pendingKeys.has(inquiryAnsweredKey(r.id))) p.push(r);
      else if (r.status === "PENDING") a.push({ ...r, status: "ANSWERED", answeredLabel: T.justAnswered, answeredSort: Number.MAX_SAFE_INTEGER });
      else a.push(r);
    }
    p.sort((x, y) => x.receivedSort - y.receivedSort); // primero, quien más espera
    a.sort((x, y) => y.answeredSort - x.answeredSort || y.receivedSort - x.receivedSort);
    return { pending: p, answered: a };
  }, [rows, pendingKeys]);
  const ordered = [...pending, ...answered];

  // null: nada elegido a mano; se ve la primera pendiente o, si no hay, "Estás al día".
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = ordered.find((r) => r.id === selectedId) ?? pending[0] ?? null;
  // Hacia dónde se movió la selección: la conversación acompaña.
  const [from, setFrom] = useState<Direction>(1);
  // Solo cuenta en el celular: se ve la conversación en lugar de la lista.
  const [reading, setReading] = useState(false);
  const [drafts, setDrafts] = useState<ReadonlyMap<string, string>>(new Map());
  const detailRef = useRef<HTMLElement>(null);

  // La elegida por defecto queda fija: si llega o se va otra, la conversación no cambia sola.
  useEffect(() => {
    if (selected && selected.id !== selectedId) setSelectedId(selected.id);
  }, [selected, selectedId]);

  // Al abrir una conversación en el celular se ve el final, con el campo; al volver, la lista queda donde estaba.
  const wasReading = useRef(false);
  useEffect(() => {
    if (reading) detailRef.current?.querySelector("footer")?.scrollIntoView({ block: "nearest" });
    else if (wasReading.current) listRef.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
    wasReading.current = reading;
  }, [reading, selected?.id]);

  const [intro, setIntro] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setIntro(false), INTRO_MS);
    return () => window.clearTimeout(timer);
  }, []);

  const [query, setQuery] = useState("");
  const searchable = rows.length > SEARCH_OVER;
  const needle = searchable ? normalize(query) : "";
  const matches = (r: InquiryRow) => !needle || normalize(`${r.name ?? T.noName} ${r.body}`).includes(needle);
  const shownPending = pending.filter(matches);
  const shownAnswered = answered.filter(matches);
  const listRef = useRef<HTMLDivElement>(null);
  useOverflowEdges(listRef);

  function select(id: string) {
    const index = (key: string | undefined) => ordered.findIndex((r) => r.id === key);
    setFrom(index(id) >= index(selected?.id) ? 1 : -1);
    setSelectedId(id);
    setReading(true);
  }

  function markAnswered(row: InquiryRow) {
    const i = pending.findIndex((r) => r.id === row.id);
    const next = pending[i + 1] ?? pending[i - 1] ?? null;
    const scheduled = deferred({
      key: inquiryAnsweredKey(row.id),
      message: T.marked,
      undoneMessage: T.undone,
      errorMessage: T.error,
      commit: () => markInquiryAnsweredAction(row.id),
      onUndone: () => {
        setFrom(-1);
        setSelectedId(row.id);
      },
    });
    if (scheduled === false) return;
    setFrom(1);
    setSelectedId(next?.id ?? null);
    detailRef.current?.focus({ preventScroll: true });
  }

  // Consultas con un envío ya tomado: un doble clic llega antes de que el campo se vacíe en pantalla.
  const taken = useRef(new Set<string>());

  function setDraft(id: string, text: string) {
    taken.current.delete(id);
    setDrafts((prev) => new Map(prev).set(id, text));
  }

  async function send(row: InquiryRow) {
    const body = (drafts.get(row.id) ?? "").trim();
    if (!body || taken.current.has(row.id)) return;
    const key = crypto.randomUUID();
    setOutgoing((prev) =>
      new Map(prev).set(row.id, [...(prev.get(row.id) ?? []), { id: null, key, body, status: "SENDING", sentLabel: "" }]),
    );
    setDraft(row.id, "");
    taken.current.add(row.id);
    const result = await sendInquiryReplyAction({ inquiryId: row.id, body, key }).catch(() => ({
      ok: false as const,
      error: T.sendError,
      reauth: undefined,
    }));
    if (result.ok) return;
    taken.current.delete(row.id);
    // No salió: el globo se va y el texto vuelve al campo, salvo que ya haya escrito otra cosa.
    setOutgoing((prev) => new Map(prev).set(row.id, (prev.get(row.id) ?? []).filter((r) => r.key !== key)));
    setDrafts((prev) => (prev.get(row.id)?.trim() ? prev : new Map(prev).set(row.id, body)));
    notify.error(result.error ?? T.sendError);
    if (result.reauth) router.replace("/inicio");
  }

  async function retry(id: string) {
    const result = await retryInquiryReplyAction(id).catch(() => ({ ok: false as const, error: T.sendError, reauth: undefined }));
    if (result.ok) return;
    notify.error(result.error ?? T.sendError);
    if (result.reauth) router.replace("/inicio");
  }

  const row = (r: InquiryRow, i: number) => (
    <InquiryItem key={r.id} row={r} index={i} chosen={r.id === selected?.id} intro={intro} onSelect={() => select(r.id)} />
  );

  return (
    // Desde lg la pantalla mide lo que el workspace, como Servicios: scrollean la lista y la conversación.
    <div className="ink-accent lg:flex lg:h-[calc(100dvh-5.25rem)] lg:min-h-[36rem] lg:flex-col">
      {/* Una consulta nueva aparece sola, sin recargar. */}
      <AutoRefresh seconds={connected && rows.some((r) => r.replies.some((m) => m.status === "PENDING")) ? REFRESH.sending : REFRESH.idle} />
      <header className={cn("mb-6", reading && "max-md:hidden")}>
        <h1 className="text-title-1 font-medium">{T.title}</h1>
        <p role="status" className="mt-1 text-subheadline text-muted-foreground">
          <RollingText text={T.pendingSummary(pending.length)} />
        </p>
      </header>

      <div
        className={cn(
          "grid items-start gap-6 lg:min-h-0 lg:flex-1 lg:grid-rows-[minmax(0,1fr)] lg:items-stretch lg:gap-8",
          rows.length > 0 && "md:grid-cols-[minmax(0,5fr)_minmax(0,9fr)]",
        )}
      >
        {rows.length > 0 ? (
          <div className={cn("flex min-w-0 flex-col lg:min-h-0", reading && "max-md:hidden")}>
            {searchable ? <SearchPill value={query} onChange={setQuery} label={T.search} clearLabel={T.clearSearch} className="mb-4" /> : null}
            <LayoutGroup>
              {/* El margen negativo deja lugar al anillo de foco dentro del área con scroll. */}
              <m.div
                ref={listRef}
                layoutScroll
                className={cn(
                  "relative -mx-1 px-1 pb-1 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain",
                  "lg:data-[more-below]:[mask-image:linear-gradient(to_bottom,black_calc(100%-2.5rem),transparent)]",
                )}
              >
                {/* Lista plana: al responder, la fila es la misma y se desliza a su lugar nuevo. */}
                <div className="relative isolate space-y-0.5">
                  {/* En el celular no hay nada al lado: la elegida no se marca. */}
                  <SelectionGlide active={selected?.id ?? null} className="!mt-0 rounded-[1.5rem] max-md:hidden" />
                  {shownPending.length > 0 ? <GroupTitle key="pendientes">{T.pending(shownPending.length)}</GroupTitle> : null}
                  {shownPending.map((r, i) => row(r, i))}
                  {shownAnswered.length > 0 ? (
                    <GroupTitle key="respondidas" className={shownPending.length > 0 ? "pt-5" : undefined}>
                      {T.answered}
                    </GroupTitle>
                  ) : null}
                  {shownAnswered.map((r, i) => row(r, shownPending.length + i))}
                </div>
                <p role="status" className="px-4 text-callout text-muted-foreground">
                  {needle && shownPending.length + shownAnswered.length === 0 ? T.noMatches : null}
                </p>
              </m.div>
            </LayoutGroup>
          </div>
        ) : null}

        {selected ? (
          <Conversation
            ref={detailRef}
            row={selected}
            // Lo que ya había preguntado antes, para no responder a ciegas.
            earlier={rows
              .filter((r) => r.patientId === selected.patientId && r.receivedSort < selected.receivedSort)
              .sort((x, y) => x.receivedSort - y.receivedSort)}
            from={from}
            draft={drafts.get(selected.id) ?? ""}
            onDraft={(text) => setDraft(selected.id, text)}
            connected={connected}
            onSend={() => void send(selected)}
            onRetry={(id) => void retry(id)}
            onMarkAnswered={() => markAnswered(selected)}
            onBack={() => setReading(false)}
            className={reading ? undefined : "max-md:hidden"}
          />
        ) : (
          <AllDone ref={detailRef} onBack={() => setReading(false)} back={reading && rows.length > 0} hiddenOnMobile={!reading && rows.length > 0} />
        )}
      </div>
    </div>
  );
}

function GroupTitle({ className, children }: { className?: string; children: string }) {
  return (
    <m.h2 layout="position" className={cn("px-4 pb-1 text-subheadline font-medium text-muted-foreground", className)}>
      {children}
    </m.h2>
  );
}

function InquiryItem({
  row,
  index,
  chosen,
  intro,
  onSelect,
}: {
  row: InquiryRow;
  index: number;
  chosen: boolean;
  intro: boolean;
  onSelect: () => void;
}) {
  const isPending = row.status === "PENDING";
  return (
    <m.div data-glide={row.id} layout="position" transition={springs.standard}>
      <button
        type="button"
        aria-pressed={chosen}
        aria-controls={DETAIL_ID}
        onClick={(e) => {
          onSelect();
          e.currentTarget.scrollIntoView({ block: "nearest", behavior: "smooth" });
        }}
        className={cn(
          "group relative block w-full rounded-[1.5rem] text-left lg:scroll-my-10",
          "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          chosen && "more-contrast:outline more-contrast:outline-1 more-contrast:outline-input",
          intro && "home-enter",
        )}
        style={{ "--i": Math.min(index, SEARCH_OVER) } as CSSProperties}
      >
        <span
          aria-hidden
          className={cn(
            "absolute inset-0 rounded-[1.5rem] transition-colors duration-hover",
            chosen ? "max-md:group-active:bg-muted" : "group-hover:bg-muted",
          )}
        />
        <span className="pointer-events-none relative flex items-center gap-3 px-4 py-3">
          <AccountAvatar
            seed={row.patientId}
            initials={row.initials}
            className={cn("size-11 shrink-0 transition-opacity duration-200", !isPending && !chosen && "opacity-60")}
          />
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-3">
              <span className={cn("min-w-0 truncate text-callout", isPending ? "font-semibold" : "font-medium text-foreground/80")}>
                {row.name ?? T.noName}
              </span>
              <span className={cn("shrink-0 text-footnote tabular-nums", chosen ? "text-foreground/75" : "text-muted-foreground")}>
                {row.afterHours ? <Moon className="mr-1 inline size-3 align-[-0.0625rem]" aria-label={T.afterHours} /> : null}
                {row.whenLabel}
              </span>
            </span>
            <span className={cn("mt-0.5 block truncate text-subheadline", chosen ? "text-foreground/75" : "text-muted-foreground")}>
              {messagesOf(row).join(" · ")}
            </span>
          </span>
        </span>
      </button>
    </m.div>
  );
}

function Conversation({
  ref,
  row,
  earlier,
  from,
  draft,
  onDraft,
  connected,
  onSend,
  onRetry,
  onMarkAnswered,
  onBack,
  className,
}: {
  ref: Ref<HTMLElement>;
  row: InquiryRow;
  earlier: readonly InquiryRow[];
  from: Direction;
  draft: string;
  onDraft: (text: string) => void;
  connected: boolean;
  onSend: () => void;
  onRetry: (id: string) => void;
  onMarkAnswered: () => void;
  onBack: () => void;
  className?: string;
}) {
  const who = row.name ?? T.noName;
  const facts = [
    [T.nextAppointment, row.nextAppointment],
    [T.plan, row.plan],
  ].filter((f): f is [string, string] => f[1] !== null);
  return (
    <section
      ref={ref}
      id={DETAIL_ID}
      tabIndex={-1}
      aria-label={`Consulta de ${who}`}
      className={cn("flex min-w-0 flex-col outline-none max-md:min-h-[calc(100dvh-9rem)] md:sticky md:top-6 lg:static lg:min-h-0", className)}
    >
      <BackButton onClick={onBack} />
      <BrandSurface
        className="home-enter flex flex-1 flex-col rounded-[1.75rem] [&>.brand-cloud]:opacity-60 more-contrast:border more-contrast:border-input lg:min-h-0"
        style={{ "--i": 1 } as CSSProperties}
      >
        {/* Cambia lo de cada paciente; el panel y el campo para responder no se mueven. */}
        <AnimatePresence initial={false} mode="popLayout" custom={from}>
          <m.div
            key={row.id}
            custom={from}
            variants={SWAP}
            initial="enter"
            animate="center"
            exit="exit"
            className="relative flex min-h-0 flex-1 flex-col"
          >
          <header className="flex flex-wrap items-center gap-x-4 gap-y-4 px-5 pt-5 max-sm:gap-x-3 sm:px-7 sm:pt-7">
            <AccountAvatar seed={row.patientId} initials={row.initials} className="size-14 shrink-0 max-sm:size-12" />
            <div className="min-w-0 flex-1">
              <h2 className="break-words text-title-2 font-medium max-sm:text-title-3">{who}</h2>
              <p className="text-subheadline text-foreground/70">
                {row.waUrl ? <BlurredPhone label={row.phoneLabel} /> : row.phoneLabel}
              </p>
            </div>
            <Link
              href={`/pacientes/${row.patientId}`}
              aria-label={`${T.record} de ${who}`}
              className="glass inline-flex min-h-11 items-center rounded-full px-5 text-callout font-medium transition-transform max-sm:px-4 active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {T.record}
            </Link>
            {facts.length > 0 ? (
              <dl className="flex w-full flex-wrap gap-x-10 gap-y-3">
                {facts.map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <dt className="text-footnote text-foreground/70">{label}</dt>
                    <dd className="text-callout font-medium tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </header>

          <Thread
            count={row.replies.length}
            className="flex min-h-48 flex-1 flex-col overflow-y-auto overscroll-contain px-5 py-6 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ring sm:px-7 lg:min-h-0"
          >
            {/* mt-auto y no justify-end: con justify-end no se puede subir hasta el principio. */}
            <div className="mt-auto space-y-6">
              {earlier.map((r) => (
                <Messages key={r.id} row={r} connected={connected} onRetry={onRetry} past />
              ))}
              <Messages row={row} connected={connected} onRetry={onRetry} />
            </div>
          </Thread>
          </m.div>
        </AnimatePresence>
        <Reply key={row.id} row={row} draft={draft} onDraft={onDraft} connected={connected} onSend={onSend} onMarkAnswered={onMarkAnswered} />
      </BrandSurface>
    </section>
  );
}

/** Suma a cada consulta lo que se está enviando; con algo enviado, ya cuenta como respondida. */
export function withOutgoing(rows: InquiryRow[], outgoing: ReadonlyMap<string, readonly ReplyRow[]>): InquiryRow[] {
  return rows.map((r) => {
    const extra = (outgoing.get(r.id) ?? []).filter((o) => !r.replies.some((s) => s.key === o.key));
    if (extra.length === 0) return r;
    const replies = [...r.replies, ...extra];
    return r.status === "ANSWERED"
      ? { ...r, replies }
      : { ...r, replies, status: "ANSWERED", answeredLabel: T.justAnswered, answeredSort: Number.MAX_SAFE_INTEGER };
  });
}

/** El hilo arranca en lo último, como cualquier chat, y al mandar algo acompaña hasta el final. */
function Thread({ count, className, children }: { count: number; className: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const shown = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: shown.current === null ? "instant" : "smooth" });
    shown.current = count;
  }, [count]);
  return (
    // Con scroll propio, tiene que poder recibir el foco para leerlo con el teclado.
    <div ref={ref} role="region" aria-label={T.conversation} tabIndex={0} className={cn(className, "[mask-image:linear-gradient(to_bottom,transparent,black_1.5rem)]")}>
      {children}
    </div>
  );
}

/** Una consulta: lo que mandó, un globo por mensaje, y lo que se le respondió desde el panel. */
function Messages({
  row,
  connected,
  onRetry,
  past = false,
}: {
  row: InquiryRow;
  connected: boolean;
  onRetry: (id: string) => void;
  past?: boolean;
}) {
  return (
    <div>
      <p className="text-center text-footnote text-foreground/70">
        <time dateTime={row.receivedISO} className="tabular-nums">
          {row.receivedLabel}
        </time>
        {row.afterHours ? ` · ${T.afterHours}` : null}
      </p>
      <div className="mt-3 space-y-1.5">
        {messagesOf(row).map((text, i) => (
          <p
            key={i}
            className={cn(
              "w-fit max-w-[min(30rem,88%)] whitespace-pre-wrap break-words rounded-[1.25rem] rounded-l-md px-4 py-2.5 text-body first:rounded-tl-[1.25rem] last:rounded-bl-[1.25rem]",
              past ? "bg-white/45 text-foreground/80" : "home-enter bg-background shadow-[0_1px_2px_rgb(0_0_0/0.06)]",
            )}
            style={{ "--i": i + 2, transformOrigin: "0 100%" } as CSSProperties}
          >
            {text}
          </p>
        ))}
      </div>
      {row.replies.length > 0 ? <div className="h-1.5" /> : null}
      {row.replies.map((r, i) => (
        // Varios seguidos con el mismo estado lo dicen una sola vez, en el último.
        <SentBubble key={r.key} reply={r} quiet={r.status !== "FAILED" && row.replies[i + 1]?.status === r.status} connected={connected} onRetry={onRetry} past={past} />
      ))}
      {past && row.answeredLabel && row.replies.length === 0 ? <p className="mt-2 text-footnote text-foreground/70">{row.answeredLabel}</p> : null}
    </div>
  );
}

/** Lo que escribió la profesional: a la derecha, en verde, con el estado del envío debajo. */
function SentBubble({
  reply,
  quiet,
  connected,
  onRetry,
  past,
}: {
  reply: ReplyRow;
  quiet: boolean;
  connected: boolean;
  onRetry: (id: string) => void;
  past: boolean;
}) {
  const { id, status } = reply;
  const label =
    status === "SENT" ? `${T.sent} · ${reply.sentLabel}` : status === "FAILED" ? T.failed : status === "PENDING" && !connected ? T.waiting : T.sending;
  return (
    <m.div
      initial={status === "SENDING" ? { opacity: 0, y: 24, scale: 0.92 } : false}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={springs.standard}
      style={{ transformOrigin: "100% 100%" }}
      className="ml-auto mt-1.5 flex w-fit max-w-[min(30rem,88%)] flex-col items-end"
    >
      <p
        className={cn(
          "whitespace-pre-wrap break-words rounded-[1.25rem] rounded-br-md bg-[var(--brand)] px-4 py-2.5 text-body text-white",
          past && "opacity-80",
        )}
      >
        {reply.body}
      </p>
      <p role="status" className={cn(quiet ? "sr-only" : "mt-1 px-1 text-footnote tabular-nums", status === "FAILED" ? "text-destructive" : "text-foreground/70")}>
        {label}
        {status === "FAILED" && id ? (
          <button
            type="button"
            onClick={() => onRetry(id)}
            className="ml-2 min-h-6 rounded font-medium underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
          >
            {T.retry}
          </button>
        ) : null}
      </p>
    </m.div>
  );
}

const HINT_LINK =
  "whitespace-nowrap font-medium text-foreground underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** Se escribe y se manda desde acá, por el WhatsApp del consultorio. "Abrir WhatsApp" queda para seguir en el chat. */
function Reply({
  row,
  draft,
  onDraft,
  connected,
  onSend,
  onMarkAnswered,
}: {
  row: InquiryRow;
  draft: string;
  onDraft: (text: string) => void;
  connected: boolean;
  onSend: () => void;
  onMarkAnswered: () => void;
}) {
  const [opened, setOpened] = useState(false);
  const who = row.name ?? T.noName;
  const isPending = row.status === "PENDING";
  const label = T.write(row.name?.split(/\s+/)[0] ?? null);
  const written = draft.trim() !== "";

  return (
    <footer className="scroll-mb-6 px-3 pb-3 sm:px-5 sm:pb-5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (written) onSend();
        }}
        className="glass flex items-end gap-2 rounded-[1.75rem] p-1.5 focus-within:outline focus-within:outline-1 focus-within:outline-black/20"
      >
        <textarea
          rows={1}
          value={draft}
          maxLength={4000}
          onChange={(e) => onDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            // En el celular, Enter baja de renglón, como en WhatsApp.
            if (window.matchMedia("(pointer: coarse)").matches) return;
            e.preventDefault();
            if (written) onSend();
          }}
          aria-label={label}
          aria-describedby="responder-ayuda"
          placeholder={label}
          className="max-h-40 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-4 py-2.5 text-body outline-none [field-sizing:content] placeholder:text-foreground/65"
        />
        <button
          type="submit"
          disabled={!written}
          aria-label={T.send(who)}
          className={cn(
            "grid size-11 shrink-0 place-items-center rounded-full transition-[background-color,color,transform] duration-200 active:scale-[0.94]",
            "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
            written ? "bg-[var(--brand)] text-white" : "bg-black/[0.06] text-foreground/50",
          )}
        >
          <ArrowUp className="size-5" strokeWidth={2.25} aria-hidden />
        </button>
      </form>
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-2 pt-3">
        <p id="responder-ayuda" className="min-w-0 flex-1 text-footnote text-foreground/70">
          {connected ? (isPending ? T.replyHint : row.answeredLabel) : T.disconnected}{" "}
          {!connected ? (
            <Link href="/ajustes/whatsapp" className={HINT_LINK}>
              {T.connect}
            </Link>
          ) : row.waUrl ? (
            <a
              href={replyUrl(row.waUrl, draft)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpened(true)}
              aria-label={`${T.openWhatsApp} con ${who} (se abre en otra pestaña)`}
              className={HINT_LINK}
            >
              {T.openWhatsApp}
            </a>
          ) : null}
        </p>
        {isPending ? (
          <Button
            type="button"
            size="lg"
            onClick={onMarkAnswered}
            aria-label={`${T.markAnswered}: consulta de ${who}`}
            className={cn(
              "rounded-full transition-colors duration-300",
              opened
                ? "bg-[var(--brand)] text-white hover:bg-[var(--brand)] pressed:bg-[var(--brand)]"
                : "bg-white/70 text-[var(--brand)] hover:bg-white pressed:bg-white",
            )}
          >
            <Check aria-hidden />
            {T.markAnswered}
          </Button>
        ) : null}
      </div>
    </footer>
  );
}

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="-ml-2 mb-3 inline-flex min-h-11 items-center gap-1 self-start rounded-full px-2 text-callout font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring md:hidden"
    >
      <ChevronLeft className="size-5" aria-hidden />
      {T.back}
    </button>
  );
}

/** Sin nada por responder: la nube crece y la tilde se dibuja. */
function AllDone({
  ref,
  back,
  onBack,
  hiddenOnMobile,
}: {
  ref: Ref<HTMLElement>;
  back: boolean;
  onBack: () => void;
  hiddenOnMobile: boolean;
}) {
  return (
    <section
      ref={ref}
      id={DETAIL_ID}
      tabIndex={-1}
      aria-label={T.doneTitle}
      className={cn("flex min-w-0 flex-col outline-none lg:min-h-0", hiddenOnMobile && "max-md:hidden")}
    >
      {back ? <BackButton onClick={onBack} /> : null}
      <BrandSurface
        swell={1.6}
        className="home-enter flex min-h-[24rem] flex-1 flex-col items-center justify-center rounded-[1.75rem] px-6 py-12 text-center"
      >
        <span className="glass grid size-20 place-items-center rounded-full text-[var(--brand)]">
          <svg viewBox="0 0 24 24" className="size-9" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <m.path
              d="M5 12.5l4.5 4.5L19 7.5"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ ...springs.standard, visualDuration: 0.6, delay: 0.25 }}
            />
          </svg>
        </span>
        <h2 className="mt-6 text-title-1 font-medium">{T.doneTitle}</h2>
        <p className="mt-2 max-w-sm text-callout text-foreground/75">{T.doneDescription}</p>
      </BrandSurface>
    </section>
  );
}
