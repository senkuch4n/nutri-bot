"use client";

import { useId, useMemo, useState, useTransition, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, m } from "motion/react";
import { CircleAlert, Check, Clock, Inbox, RotateCw } from "lucide-react";
import { OUTBOX_TEXT, type OutboxCounts, type OutboxStatus } from "@nutri-bot/core";
import { AutoRefresh } from "@/components/auto-refresh";
import { useConfirm } from "@/components/confirm";
import { SegmentedControl } from "@/components/segmented-control";
import { AccountAvatar } from "@/components/shell/account-avatar";
import { Button, EmptyState, Select, cn } from "@/components/ui";
import { WhatsAppText, plainWhatsAppText } from "@/components/whatsapp-text";
import { springs } from "@/lib/motion";
import { DetailDisclosure } from "../pacientes/[id]/detail-disclosure";
import { retryAllFailedAction, retryBroadcastAction, retryMessageAction } from "./actions";

const T = OUTBOX_TEXT;

/** Fila serializable: todo en palabras (tipo, destinatario y fecha ya resueltos en el servidor). */
export interface MessageRow {
  id: string;
  /** Un aviso a varias pacientes: una fila por todos sus mensajes. */
  broadcast: boolean;
  status: OutboxStatus;
  /** "Enviado" · "18 de 27 enviados". */
  statusLabel: string;
  counts: OutboxCounts;
  /** "Recordatorio de turno" (MESSAGE_KIND_TEXT). */
  kindLabel: string;
  /** "Vos", nombre, teléfono con formato, HIDDEN_NUMBER_TEXT o "27 pacientes". */
  to: string;
  avatar: { seed: string; initials: string };
  body: string;
  error: string | null;
  /** "Hoy" · "Miércoles 25 de noviembre". */
  day: string;
  /** "10:02". */
  time: string;
  atISO: string;
}

const statusMeta = {
  PENDING: { icon: Clock, className: "text-warning" },
  SENT: { icon: Check, className: "text-[var(--brand)]" },
  FAILED: { icon: CircleAlert, className: "text-destructive" },
} as const;

type Filter = "ALL" | OutboxStatus;

/** Mensajes que mandó el bot, por día. Cada fila se abre en su lugar y muestra la burbuja que recibió la paciente. */
export function AvisosView({
  rows,
  counts,
  intervalSeconds,
}: {
  rows: MessageRow[];
  counts: OutboxCounts;
  intervalSeconds: number;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("ALL");
  const [live, setLive] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);
  const [retryingAll, startRetryAll] = useTransition();
  const confirm = useConfirm();

  const withCount = (label: string, n: number) => (n > 0 ? `${label} (${n})` : label);
  const filterOptions: { value: Filter; label: string }[] = [
    { value: "ALL", label: T.filterAll },
    { value: "PENDING", label: withCount(T.filterPending, counts.PENDING) },
    { value: "SENT", label: T.filterSent },
    { value: "FAILED", label: withCount(T.filterFailed, counts.FAILED) },
  ];

  const days = useMemo(() => {
    const groups: { day: string; rows: { row: MessageRow; index: number }[] }[] = [];
    rows
      // Un aviso a medias está en todos los filtros que le tocan.
      .filter((r) => filter === "ALL" || r.counts[filter] > 0)
      .forEach((row, index) => {
        const last = groups.at(-1);
        if (last?.day === row.day) last.rows.push({ row, index });
        else groups.push({ day: row.day, rows: [{ row, index }] });
      });
    return groups;
  }, [rows, filter]);

  return (
    <section aria-labelledby="cola-titulo" className="mt-12">
      <AutoRefresh seconds={intervalSeconds} enabled={live} />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id="cola-titulo" className="text-title-2 font-medium">
          {T.queueTitle}
        </h2>
        <button
          type="button"
          aria-pressed={live}
          onClick={() => {
            // Al reanudar se pone al día en el momento.
            if (!live) router.refresh();
            setLive(!live);
          }}
          className="-mx-4 inline-flex h-11 items-center gap-2 rounded-full px-4 text-subheadline text-muted-foreground transition-colors duration-hover press-sm hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:mx-0"
        >
          <span aria-hidden className={cn("size-2 rounded-full", live ? "bg-[var(--brand)] motion-safe:animate-pulse" : "bg-muted-foreground")} />
          {live ? T.live : T.paused}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {/* Cuatro opciones no entran legibles en un segmentado de 390 px: en el celular, una lista nativa. */}
        <div className="w-full sm:hidden">
          <label htmlFor="cola-filtro" className="sr-only">
            {T.filterLabel}
          </label>
          <Select id="cola-filtro" value={filter} onChange={(e) => setFilter(e.target.value as Filter)} className="h-11">
            {filterOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </div>
        <SegmentedControl<Filter>
          value={filter}
          onValueChange={setFilter}
          aria-label={T.filterLabel}
          size="lg"
          className="hidden sm:inline-grid"
          options={filterOptions}
        />
        {counts.FAILED > 0 ? (
          <Button
            variant="secondary"
            size="lg"
            className="rounded-full sm:ml-auto"
            loading={retryingAll}
            onClick={async () => {
              // Confirmación fuera de la transición (ver JSDoc de useConfirm).
              const ok = await confirm({
                title: T.retryAllTitle(counts.FAILED),
                description: T.retryDescription,
                confirmLabel: T.retryAll(counts.FAILED),
                cancelLabel: "Volver",
                destructive: false,
              });
              if (ok) startRetryAll(() => retryAllFailedAction());
            }}
          >
            {retryingAll ? null : <RotateCw aria-hidden />}
            {retryingAll ? T.retrying : T.retryAll(counts.FAILED)}
          </Button>
        ) : null}
      </div>

      {days.length === 0 ? (
        <div className="home-enter pt-6">
          {rows.length === 0 ? (
            <EmptyState icon={Inbox} title={T.emptyQueue} description={T.emptyQueueDescription} />
          ) : (
            <EmptyState title={T.emptyFilter} />
          )}
        </div>
      ) : (
        // Al filtrar entra una lista nueva; al actualizarse sola, solo se anima lo que llegó.
        <div key={filter}>
          {days.map((group) => (
            <section key={group.day} aria-label={group.day} className="pt-7">
              <h3 className="px-3 pb-1.5 text-subheadline font-medium text-muted-foreground sm:px-4">{group.day}</h3>
              <ul className="space-y-0.5">
                {group.rows.map(({ row, index }) => (
                  <MessageItem
                    key={row.id}
                    message={row}
                    index={index}
                    open={row.id === openId}
                    onToggle={() => setOpenId((id) => (id === row.id ? null : row.id))}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}

function MessageItem({
  message: row,
  index,
  open,
  onToggle,
}: {
  message: MessageRow;
  index: number;
  open: boolean;
  onToggle: () => void;
}) {
  const contentId = useId();
  const meta = statusMeta[row.status];
  const Icon = meta.icon;
  return (
    <li
      className={cn(
        "home-enter rounded-[1.375rem] transition-colors duration-200",
        open ? "bg-muted" : "hover:bg-muted/60",
      )}
      style={{ "--i": Math.min(index, 10) } as CSSProperties}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={onToggle}
        className="grid w-full grid-cols-[2.75rem_minmax(0,1fr)_auto] items-center gap-3 rounded-[inherit] px-3 py-2.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:gap-4 sm:px-4"
      >
        {row.broadcast ? (
          <CrowdAvatar seed={row.id} />
        ) : (
          <AccountAvatar seed={row.avatar.seed} initials={row.avatar.initials} className="size-11" />
        )}
        <span className="min-w-0">
          <span className="block truncate text-callout">
            <span className="font-semibold">{row.to}</span>
            <span className="text-muted-foreground"> · {row.kindLabel}</span>
          </span>
          {/* Abierta, el mensaje entero está abajo. */}
          <span className={cn("block truncate text-callout text-muted-foreground transition-opacity duration-200", open && "opacity-0")}>
            {plainWhatsAppText(row.body)}
          </span>
        </span>
        <span className="text-right text-subheadline">
          <time dateTime={row.atISO} className="block tabular-nums text-muted-foreground">
            {row.time}
          </time>
          <span className={cn("flex items-center justify-end gap-1 font-medium tabular-nums", meta.className)}>
            <Icon className="size-3.5 shrink-0" strokeWidth={2.25} aria-hidden />
            {row.statusLabel}
          </span>
        </span>
      </button>

      <div id={contentId}>
        <AnimatePresence initial={false}>
          {open ? (
            <m.div
              key="mensaje"
              className="overflow-hidden"
              initial={{ height: 0 }}
              animate={{ height: "auto" }}
              exit={{ height: 0 }}
              transition={springs.standard}
            >
              <div className="px-3 pb-4 pt-0.5 sm:pl-[4.75rem] sm:pr-4">
                <m.p
                  className="w-fit max-w-md origin-top-left whitespace-pre-wrap break-words rounded-[1.25rem] rounded-tl-md bg-background px-4 py-3 text-callout shadow-card"
                  initial={{ opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.92 }}
                  transition={springs.standard}
                >
                  <WhatsAppText text={row.body} />
                </m.p>
                {row.counts.FAILED > 0 ? <Failure row={row} /> : null}
              </div>
            </m.div>
          ) : null}
        </AnimatePresence>
      </div>
    </li>
  );
}

function Failure({ row }: { row: MessageRow }) {
  const [pending, start] = useTransition();
  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="text-callout text-destructive">{T.notSent}</p>
        <Button
          size="lg"
          className="rounded-full"
          loading={pending}
          aria-label={`${T.retry}: mensaje a ${row.to}`}
          onClick={() => start(() => (row.broadcast ? retryBroadcastAction(row.id) : retryMessageAction(row.id)))}
        >
          {pending ? T.retrying : T.retry}
        </Button>
      </div>
      {row.error ? (
        <DetailDisclosure label={T.seeDetail}>
          <p className="break-all rounded-xl bg-background px-3 py-2 font-mono text-footnote text-muted-foreground">{row.error}</p>
        </DetailDisclosure>
      ) : null}
    </div>
  );
}

/** Tres avatares encimados: el mensaje fue para muchas. */
function CrowdAvatar({ seed }: { seed: string }) {
  return (
    <span aria-hidden className="relative block size-11">
      {["left-0 top-0", "right-0 top-1", "bottom-0 left-2"].map((position, i) => (
        <span key={position} className={cn("absolute rounded-full bg-background p-0.5", position)}>
          <AccountAvatar seed={`${seed}${i}`} className="size-6" />
        </span>
      ))}
    </span>
  );
}
