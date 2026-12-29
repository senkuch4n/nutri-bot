"use client";

import { useEffect, useRef, useState, type CSSProperties, type Ref } from "react";
import { LayoutGroup, m } from "motion/react";
import { SERVICE_TEXT, matchesServiceName, type ServiceBotStep } from "@nutri-bot/core";
import { BrandSurface } from "@/components/brand-surface";
import { Label } from "@/components/primitives/label";
import { Switch } from "@/components/primitives/switch";
import { useOverflowEdges } from "@/components/shell/use-overflow-edges";
import { SearchPill } from "@/components/search-pill";
import { WhatsAppText } from "@/components/whatsapp-text";
import { Button, cn } from "@/components/ui";
import { springs } from "@/lib/motion";
import { notify } from "@/lib/notify";
import { ServiceSheet, type EditableService } from "./service-form";
import { toggleServiceAction } from "./actions";

const T = SERVICE_TEXT;
/** Con más servicios que estos, las filas pasan a una línea y aparece el buscador. */
const COMPACT_OVER = 8;
/** Lo que tarda la entrada escalonada (home-enter); después, buscar no la repite. */
const INTRO_MS = 1000;
const DETAIL_ID = "servicio-elegido";
const MESSAGES_ID = "mensajes-del-paso";

/** Lo que manda la página por cada servicio (solo datos planos, T9a). */
export interface ServiceView {
  service: EditableService;
  /** formatPrice(price, currency) */
  priceLabel: string;
  /** serviceBotSteps(…) */
  steps: ServiceBotStep[];
}

/**
 * Lista de servicios y, al lado, el elegido (debajo en el celular). La nube de la marca se desliza al elegido, como
 * en Turnos y Pacientes. El switch "Lo ofrece el bot" cambia el servicio al instante y su fila pasa a "Pausados";
 * pausar muestra "Deshacer" (8 s), que llama a la misma action con `true`.
 */
export function ServicesView({
  services,
  currency,
  mercadoPagoReady,
}: {
  services: readonly ServiceView[];
  currency: string;
  /** HU-023: hay una cuenta de Mercado Pago conectada. */
  mercadoPagoReady: boolean;
}) {
  // Valor optimista por servicio hasta que llega la página revalidada.
  const [overrides, setOverrides] = useState<ReadonlyMap<string, boolean>>(new Map());

  useEffect(() => {
    // La página nueva ya trae el valor: se suelta el optimista que coincide.
    setOverrides((prev) => {
      if (prev.size === 0) return prev;
      const next = new Map(prev);
      for (const { service } of services) {
        if (next.get(service.id) === service.active) next.delete(service.id);
      }
      return next.size === prev.size ? prev : next;
    });
  }, [services]);

  const isActive = (s: EditableService) => overrides.get(s.id) ?? s.active;
  const setActive = (id: string, value: boolean | null) =>
    setOverrides((prev) => {
      const next = new Map(prev);
      if (value === null) next.delete(id);
      else next.set(id, value);
      return next;
    });

  async function toggle(view: ServiceView, next: boolean) {
    const { id } = view.service;
    setActive(id, next);
    const result = await toggleServiceAction(id, next);
    if (!result.ok) {
      setActive(id, null);
      notify.error(result.error);
      return;
    }
    // R6 (017b-3): un solo toast con "Deshacer" vivo por servicio.
    const toastId = `service-paused:${id}`;
    if (next) {
      notify.dismiss(toastId);
      notify.saved(T.resumed);
      return;
    }
    notify.undo(T.pausedToast, async () => {
      setActive(id, true);
      const undo = await toggleServiceAction(id, true);
      if (!undo.ok) {
        setActive(id, false);
        notify.error(undo.error);
        return;
      }
      notify.saved(T.pausedUndone);
    }, { id: toastId });
  }

  const [intro, setIntro] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setIntro(false), INTRO_MS);
    return () => window.clearTimeout(timer);
  }, []);

  const compact = services.length > COMPACT_OVER;
  const [query, setQuery] = useState("");
  const searching = compact && query.trim() !== "";
  const listRef = useRef<HTMLDivElement>(null);
  useOverflowEdges(listRef);

  const active = services.filter((v) => isActive(v.service));
  const paused = services.filter((v) => !isActive(v.service));
  const ordered = [...active, ...paused];
  const matches = (v: ServiceView) => !searching || matchesServiceName(v.service.name, query);
  const shownActive = active.filter(matches);
  const shownPaused = paused.filter(matches);

  const [selectedId, setSelectedId] = useState(ordered[0]?.service.id);
  // De qué lado entra el detalle; null hasta el primer cambio.
  const [from, setFrom] = useState<string | null>(null);
  const selected = ordered.find((v) => v.service.id === selectedId) ?? ordered[0];
  const detailRef = useRef<HTMLElement>(null);

  // Un servicio recién creado queda elegido.
  const known = useRef(new Set(services.map((v) => v.service.id)));
  useEffect(() => {
    const created = services.find((v) => !known.current.has(v.service.id));
    known.current = new Set(services.map((v) => v.service.id));
    if (!created) return;
    setQuery("");
    setSelectedId(created.service.id);
  }, [services]);

  function select(id: string) {
    const index = (key: string | undefined) => ordered.findIndex((v) => v.service.id === key);
    setFrom(index(id) > index(selected?.service.id) ? "1.5rem" : "-1.5rem");
    setSelectedId(id);
    // En el celular el detalle está debajo de la lista: que se vea.
    detailRef.current?.scrollIntoView({ block: "nearest" });
  }

  if (!selected) return null;

  const radius = compact ? "rounded-2xl" : "rounded-[1.5rem]";
  const row = (view: ServiceView, i: number, on: boolean) => {
    const { id, name, durationMin } = view.service;
    const chosen = id === selected.service.id;
    return (
      <m.div key={id} layout="position" transition={springs.standard}>
        <button
          type="button"
          aria-pressed={chosen}
          aria-controls={DETAIL_ID}
          onClick={() => select(id)}
          className={cn(
            "group relative block w-full text-left",
            "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
            chosen && "more-contrast:outline more-contrast:outline-1 more-contrast:outline-input",
            intro && "home-enter",
            radius,
          )}
          style={{ "--i": Math.min(i, COMPACT_OVER) } as CSSProperties}
        >
          <span
            aria-hidden
            className={cn("absolute inset-0 transition-colors duration-hover", !chosen && "group-hover:bg-muted", radius)}
          />
          {chosen ? (
            <m.span layoutId="service-selected" className="absolute inset-0 z-10" transition={springs.standard}>
              <BrandSurface as="span" className={cn("block size-full", radius)} />
            </m.span>
          ) : null}
          <span
            className={cn(
              "pointer-events-none relative z-20",
              compact ? "flex min-h-11 items-center justify-between gap-4 px-5 py-2" : "block px-5 py-4",
            )}
          >
            <span
              className={cn(
                "block min-w-0 truncate",
                compact ? "text-callout font-medium" : "text-headline",
                !on && !chosen && "text-muted-foreground",
              )}
              title={name}
            >
              {name}
            </span>
            <span
              className={cn(
                "block shrink-0 text-callout tabular-nums transition-colors duration-200",
                !compact && "mt-0.5",
                chosen ? "text-foreground/75" : "text-muted-foreground",
              )}
            >
              {compact ? view.priceLabel : `${view.priceLabel} · ${durationMin} min`}
            </span>
          </span>
        </button>
      </m.div>
    );
  };

  return (
    <div className="grid items-start gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,9fr)] lg:min-h-0 lg:flex-1 lg:grid-rows-[minmax(0,1fr)] lg:items-stretch lg:gap-8">
      <div className="flex min-w-0 flex-col lg:min-h-0">
        {compact ? <SearchPill value={query} onChange={setQuery} label={T.search} clearLabel={T.clearSearch} className="mb-4" /> : null}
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
            {/* Lista plana: al pausar, la fila es la misma y se desliza a su lugar nuevo. */}
            <div className={cn("relative isolate", compact ? "space-y-0.5" : "space-y-1")}>
              {searching && shownActive.length === 0 ? null : (
                <GroupTitle key="activos">{T.active(shownActive.length)}</GroupTitle>
              )}
              {active.length === 0 && !searching ? (
                <p key="ninguno" className="px-5 py-3 text-callout text-muted-foreground">
                  {T.noneActive}
                </p>
              ) : null}
              {[
                ...shownActive.map((v, i) => row(v, i, true)),
                ...(shownPaused.length > 0
                  ? [
                      <GroupTitle key="pausados" className="pt-5">
                        {T.paused(shownPaused.length)}
                      </GroupTitle>,
                    ]
                  : []),
                ...shownPaused.map((v, i) => row(v, shownActive.length + i, false)),
              ]}
            </div>
            <p role="status" className="px-5 text-callout text-muted-foreground">
              {searching && shownActive.length + shownPaused.length === 0 ? T.noMatches : null}
            </p>
          </m.div>
        </LayoutGroup>
      </div>

      <ServiceDetail
        ref={detailRef}
        view={selected}
        active={isActive(selected.service)}
        from={from}
        currency={currency}
        mercadoPagoReady={mercadoPagoReady}
        onToggle={(next) => void toggle(selected, next)}
      />
    </div>
  );
}

function GroupTitle({ className, children }: { className?: string; children: string }) {
  return (
    <m.h2 layout="position" className={cn("px-5 pb-1 text-subheadline font-medium text-muted-foreground", className)}>
      {children}
    </m.h2>
  );
}

function ServiceDetail({
  ref,
  view,
  active,
  from,
  currency,
  mercadoPagoReady,
  onToggle,
}: {
  ref: Ref<HTMLElement>;
  view: ServiceView;
  active: boolean;
  from: string | null;
  currency: string;
  mercadoPagoReady: boolean;
  onToggle: (next: boolean) => void;
}) {
  const { service, priceLabel, steps } = view;
  const [editing, setEditing] = useState(false);
  // "Editar" tocado: el diálogo nace ahí.
  const [origin, setOrigin] = useState<HTMLElement | null>(null);

  return (
    <section
      ref={ref}
      id={DETAIL_ID}
      aria-label={service.name}
      className="home-enter overflow-hidden rounded-[1.75rem] border border-black/[0.05] bg-[#fcfbfd] p-6 more-contrast:border-input sm:p-8 md:sticky md:top-6 lg:static lg:flex lg:min-h-0 lg:flex-col"
      style={{ "--i": 1 } as CSSProperties}
    >
      <div
        key={service.id}
        className={cn("lg:flex lg:min-h-0 lg:flex-1 lg:flex-col", from && "home-swap")}
        style={{ "--from": from } as CSSProperties}
      >
        <div className="flex items-start justify-between gap-4">
          <h2 className="min-w-0 break-words text-title-2 font-normal text-muted-foreground">{service.name}</h2>
          <div className="flex shrink-0 items-center gap-4">
            <div className="flex min-h-11 items-center gap-3">
              <Label htmlFor="ofrece-el-bot" className="hidden cursor-pointer text-callout text-muted-foreground xl:block">
                {T.offeredByBot}
              </Label>
              <Switch
                id="ofrece-el-bot"
                tone="brand"
                checked={active}
                onCheckedChange={onToggle}
                aria-label={`${T.offeredByBot}: ${service.name}`}
                title={T.offeredByBot}
              />
            </div>
            <Button
              type="button"
              className="shrink-0 rounded-full bg-[var(--brand-soft)] text-[var(--brand)] hover:bg-[oklch(0.48_calc(0.11*var(--brand-chroma))_var(--brand-hue)/0.18)] pressed:bg-[oklch(0.48_calc(0.11*var(--brand-chroma))_var(--brand-hue)/0.22)]"
              aria-label={`${T.edit} ${service.name}`}
              onClick={(e) => {
                setOrigin(e.currentTarget);
                setEditing(true);
              }}
            >
              {T.edit}
            </Button>
          </div>
        </div>
        <p
          className={cn(
            "mt-1 text-[2.75rem] font-medium leading-tight tracking-tight tabular-nums transition-colors duration-200",
            !active && "text-muted-foreground",
          )}
        >
          {priceLabel}
        </p>

        <BotSteps steps={steps} durationMin={service.durationMin} color={service.color} dimmed={!active} />
      </div>

      <ServiceSheet
        open={editing}
        onOpenChange={setEditing}
        origin={origin}
        editing={service}
        currency={currency}
        mercadoPagoReady={mercadoPagoReady}
        title={`${T.edit} · ${service.name}`}
        description={
          active ? "Los cambios se ven en el bot y en el calendario." : "Está pausado: guardar no lo vuelve a ofrecer."
        }
      />
    </section>
  );
}

/** Lo que vive el paciente, en orden y hasta el turno, que lleva el color del servicio en el calendario: de izquierda
 *  a derecha cuando entra; si no, de arriba hacia abajo. Abajo va la conversación completa; tocar un paso lleva a lo que
 *  manda el bot en ese momento y lo destaca (tocarlo de nuevo lo suelta). */
function BotSteps({
  steps,
  durationMin,
  color,
  dimmed,
}: {
  steps: readonly ServiceBotStep[];
  durationMin: number;
  color: string;
  /** Pausado: el bot no lo está haciendo. */
  dimmed: boolean;
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  // Editar puede sacar el paso elegido.
  const current = steps.find((s) => s.when === chosen);
  const chatRef = useRef<HTMLElement>(null);

  function choose(step: ServiceBotStep, i: number) {
    setChosen(step === current ? null : step.when);
    if (step !== current) chatRef.current?.querySelector(`[data-step="${i}"]`)?.scrollIntoView({ block: "nearest" });
  }

  const text = (when: string, what: string, on: boolean) => (
    <>
      <span
        className={cn(
          "block text-footnote tabular-nums transition-colors duration-200",
          on ? "font-medium text-[var(--brand)]" : "text-muted-foreground",
        )}
      >
        {when}
      </span>
      <span className="mt-0.5 block hyphens-auto break-words text-callout">{what}</span>
    </>
  );
  const item = "relative pb-5 pl-7 last:pb-0 xl:pb-0 xl:pl-0 xl:pr-4 xl:pt-6";
  const dot = "absolute left-0 top-1 size-2.5 rounded-full xl:top-0";

  return (
    <>
      <ol
        aria-label={T.botSteps}
        className={cn("my-6 transition-opacity duration-200 xl:my-8 xl:grid xl:auto-cols-fr xl:grid-flow-col", dimmed && "opacity-50")}
      >
        {steps.map((step, i) => {
          const on = step === current;
          return (
            <li key={step.when} className={cn(item, "group/step")}>
              <span
                aria-hidden
                className="absolute -bottom-1 left-[0.25rem] top-3 w-0.5 bg-[var(--brand)] opacity-20 xl:bottom-auto xl:left-2 xl:right-0 xl:top-1 xl:h-0.5 xl:w-auto"
              />
              <span
                aria-hidden
                className={cn(
                  dot,
                  "bg-[var(--brand)] ring-[var(--brand-soft)] transition-shadow duration-200",
                  on ? "ring-[5px]" : "group-hover/step:ring-4",
                )}
              />
              <button
                type="button"
                aria-pressed={on}
                aria-controls={MESSAGES_ID}
                onClick={() => choose(step, i)}
                // El área del botón es todo el paso, con su punto.
                className="block w-full text-left outline-none after:absolute after:-inset-1 after:rounded-xl after:content-[''] focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-ring"
              >
                {text(step.when, step.what, on)}
              </button>
            </li>
          );
        })}
        <li className={item}>
          <span aria-hidden className={dot} style={{ background: color }} />
          {text(T.appointment, `${durationMin} min`, false)}
        </li>
      </ol>

      <section
        ref={chatRef}
        id={MESSAGES_ID}
        aria-label={T.received}
        // Con scroll propio, tiene que poder recibir el foco para leerlo con el teclado.
        tabIndex={0}
        className={cn(
          "min-h-56 rounded-[1.25rem] bg-[oklch(0.965_calc(0.01*var(--brand-glow))_var(--brand-hue))] p-5 transition-opacity duration-200 motion-safe:scroll-smooth lg:flex-1 lg:overflow-y-auto",
          "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          dimmed && "opacity-60",
        )}
      >
        <h3 className="text-callout font-medium">{T.received}</h3>
        {steps.length === 0 ? <p className="mt-1 text-callout text-muted-foreground">{T.noMessages}</p> : null}
        {steps.map((step, i) => (
          <div
            key={step.when}
            data-step={i}
            className={cn(
              "scroll-my-5 pt-4 transition-opacity duration-200",
              current && step !== current && "opacity-45",
            )}
          >
            <p className="text-footnote text-muted-foreground">{step.when}</p>
            <div className="mt-1.5 space-y-2">
              {step.messages.map((body, j) => (
                <p
                  key={j}
                  className="w-fit max-w-md whitespace-pre-wrap break-words rounded-2xl rounded-tl-md bg-background px-4 py-3 text-callout shadow-sm"
                >
                  <WhatsAppText text={body} />
                </p>
              ))}
            </div>
          </div>
        ))}
      </section>
    </>
  );
}
