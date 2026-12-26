"use client";

import { useEffect, useRef, useState, useTransition, type CSSProperties, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import {
  PAYMENT_MONTH_TEXT as T,
  PAYMENT_TEXT,
  formatPrice,
  matchesPaymentQuery,
  paymentWhen,
} from "@nutri-bot/core";
import { MorphDialog, MorphDialogContent, MorphDialogHeader, MorphDialogTitle } from "@/components/primitives/morph-dialog";
import { SearchPill } from "@/components/search-pill";
import { Button, FormError } from "@/components/ui";
import { notify } from "@/lib/notify";
import { cn } from "@/lib/utils";
import { registerManualPaymentAction, undoPaymentsAction } from "./actions";
import type { AwaitingDeposit, PayableAppointment } from "./data";
import { PatientAvatar, PatientName } from "./payments-lists";

const isAwaiting = (a: PayableAppointment): a is AwaitingDeposit => "expiresAt" in a;
/** Con más, se busca. */
const MAX_OPTIONS = 30;

/** Registrar un pago en efectivo o transferencia: a quién y cuánto. Con `appointmentId`, directo al monto. */
export function RegisterPaymentDialog({
  open,
  onClose,
  origin,
  appointmentId,
  payable,
  now,
  tz,
  currency,
}: {
  open: boolean;
  onClose: () => void;
  origin: HTMLElement | null;
  appointmentId: string | null;
  payable: readonly PayableAppointment[];
  now: Date;
  tz: string;
  currency: string;
}) {
  // Cada apertura empieza de cero; al cerrar, el contenido queda igual mientras vuelve a su origen.
  const [opening, setOpening] = useState({ id: 0, open: false, appointmentId, origin });
  if (open !== opening.open) {
    setOpening(open ? { id: opening.id + 1, open, appointmentId, origin } : { ...opening, open });
  }
  return (
    <MorphDialog open={open} onOpenChange={(next) => !next && onClose()} origin={opening.origin}>
      <MorphDialogContent className="ink-accent w-[min(100%,27rem)] bg-[#f9f8fa]" closeSide="left" aria-describedby={undefined}>
        <MorphDialogHeader className="min-h-10 justify-center pl-14 pr-0">
          <MorphDialogTitle className="text-title-3 font-normal text-muted-foreground">{T.register}</MorphDialogTitle>
        </MorphDialogHeader>
        <Steps key={opening.id} initialId={opening.appointmentId} payable={payable} now={now} tz={tz} currency={currency} onDone={onClose} />
      </MorphDialogContent>
    </MorphDialog>
  );
}

function Steps({
  initialId,
  payable,
  now,
  tz,
  currency,
  onDone,
}: {
  initialId: string | null;
  payable: readonly PayableAppointment[];
  now: Date;
  tz: string;
  currency: string;
  onDone: () => void;
}) {
  const [chosen, setChosen] = useState<PayableAppointment | null>(() => payable.find((a) => a.appointmentId === initialId) ?? null);
  const [back, setBack] = useState(false);
  const [query, setQuery] = useState("");
  const options = payable.filter((a) => matchesPaymentQuery(a, query)).slice(0, MAX_OPTIONS);

  if (chosen) {
    return (
      <AmountStep
        appointment={chosen}
        now={now}
        tz={tz}
        currency={currency}
        onBack={initialId === null ? () => (setChosen(null), setBack(true)) : null}
        onDone={onDone}
      />
    );
  }
  return (
    <div className={cn("mt-3", back && "home-swap")} style={{ "--from": "-1.5rem" } as CSSProperties}>
      <p className="mb-3 text-title-2 font-medium">{T.whoPaid}</p>
      <SearchPill value={query} onChange={setQuery} label={T.search} clearLabel={T.clearSearch} />
      <ul className="-mx-2 mt-2 h-[min(22rem,50vh)] overflow-y-auto overscroll-contain px-2 [mask-image:linear-gradient(to_bottom,black_calc(100%-1.5rem),transparent)] pb-6">
        {options.map((a) => (
          <li key={a.appointmentId}>
            <button
              type="button"
              onClick={() => setChosen(a)}
              className="group -mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-2xl px-2 py-2 text-left press-none transition-colors duration-hover hover:bg-overlay-hover pressed:bg-overlay-pressed focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
            >
              <PatientAvatar patient={a.patient} className="size-10" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-callout font-medium">
                  <PatientName patient={a.patient} />
                </span>
                <span className="block truncate text-subheadline tabular-nums text-muted-foreground">
                  {isAwaiting(a) ? `${PAYMENT_TEXT.kind.DEPOSIT} · ` : null}
                  {paymentWhen(new Date(a.startsAt), now, tz)}
                </span>
              </span>
              <span className="text-callout font-medium tabular-nums">{formatPrice(isAwaiting(a) ? a.deposit : a.balance, currency)}</span>
            </button>
          </li>
        ))}
        {options.length === 0 ? (
          <li className="py-3 text-callout text-muted-foreground">{payable.length === 0 ? T.noBalance : T.noMatches}</li>
        ) : null}
      </ul>
    </div>
  );
}

/** "15.000,50" → 15000.5; NaN si no es un monto. */
function parseAmount(text: string): number {
  return text.trim() === "" ? NaN : Number(text.replace(/\./g, "").replace(",", "."));
}

/** Miles con punto mientras se escribe; como mucho dos decimales. */
function formatTyped(text: string): string {
  const [whole = "", ...decimals] = text.replace(/[^\d,]/g, "").split(",");
  const grouped = whole.replace(/^0+(?=\d)/, "").slice(0, 9).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return decimals.length > 0 ? `${grouped || "0"},${decimals.join("").slice(0, 2)}` : grouped;
}

const typedFrom = (n: number) => formatTyped(String(n).replace(".", ","));

function AmountStep({
  appointment: a,
  now,
  tz,
  currency,
  onBack,
  onDone,
}: {
  appointment: PayableAppointment;
  now: Date;
  tz: string;
  currency: string;
  onBack: (() => void) | null;
  onDone: () => void;
}) {
  const router = useRouter();
  const awaiting = isAwaiting(a);
  const [typed, setTyped] = useState(() => typedFrom(awaiting ? a.deposit : a.balance));
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => inputRef.current?.select(), []);

  const amount = parseAmount(typed);
  const valid = Number.isFinite(amount) && amount > 0;
  const rest = Math.round((a.balance - (valid ? amount : 0)) * 100) / 100;
  const price = (n: number) => formatPrice(n, currency);
  const symbol = price(0).replace(/[\d\s.,]/g, "");

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid || pending) return;
    setError(undefined);
    const form = new FormData();
    form.set("appointmentId", a.appointmentId);
    form.set("kind", rest <= 0 ? "FULL" : "DEPOSIT");
    form.set("amount", String(amount));
    startTransition(async () => {
      const result = await registerManualPaymentAction({ ok: false }, form).catch(() => ({
        ok: false as const,
        error: "No se pudo registrar el pago. Probá de nuevo.",
        reauth: undefined,
        paymentId: undefined,
      }));
      if (!result.ok) {
        setError(result.error);
        if (result.reauth) router.replace("/inicio");
        return;
      }
      const message = PAYMENT_TEXT.registered(price(amount), a.patient.label);
      const paymentId = result.paymentId;
      // La seña ya le confirmó el turno al paciente por WhatsApp: eso no se deshace.
      if (awaiting || !paymentId) notify.saved(message);
      else
        notify.undo(message, async () => {
          const undone = await undoPaymentsAction([paymentId]);
          if (!undone.ok) notify.error(undone.error);
        });
      onDone();
    });
  }

  return (
    <form onSubmit={submit} className={cn("mt-3 flex flex-col", onBack && "home-swap")} style={{ "--from": "1.5rem" } as CSSProperties}>
      <div className="group flex items-center gap-3">
        <PatientAvatar patient={a.patient} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-callout font-medium">
            <PatientName patient={a.patient} />
          </span>
          <span className="block truncate text-subheadline tabular-nums text-muted-foreground">
            {paymentWhen(new Date(a.startsAt), now, tz)} · {a.service}
          </span>
        </span>
        {onBack ? (
          <button
            type="button"
            aria-label={T.otherPatient}
            title={T.otherPatient}
            onClick={onBack}
            className="group/back grid size-10 shrink-0 place-items-center rounded-full bg-secondary press-sm transition-colors duration-hover hover:bg-secondary/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <ArrowLeft className="size-4 transition-transform duration-200 ease-out-soft group-hover/back:-translate-x-0.5 motion-reduce:transform-none" aria-hidden />
          </button>
        ) : null}
      </div>

      {/* El ancho del campo es el del número: queda centrado con el signo al lado. */}
      <label className="flex cursor-text items-baseline justify-center gap-2 pb-1 pt-9 text-[3.25rem] font-medium leading-none tracking-[-0.035em] tabular-nums">
        <span className={cn("transition-colors", !valid && "text-muted-foreground/60")}>{symbol}</span>
        <span className="inline-grid">
          <span aria-hidden className="invisible col-start-1 row-start-1 whitespace-pre pr-1">
            {typed || "0"}
          </span>
          <input
            ref={inputRef}
            aria-label="Monto"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            size={1}
            // En pantallas táctiles globals.css baja todos los campos a 16 px.
            style={{ fontSize: "inherit" }}
            value={typed}
            onChange={(e) => setTyped(formatTyped(e.target.value))}
            className="col-start-1 row-start-1 w-full min-w-0 bg-transparent p-0 tabular-nums caret-[var(--brand)] outline-none selection:bg-[var(--brand-soft)] placeholder:text-muted-foreground/60"
          />
        </span>
      </label>
      <p aria-live="polite" className={cn("h-6 text-center text-callout tabular-nums", valid && rest === 0 ? "text-[var(--brand)]" : "text-muted-foreground")}>
        {!valid ? null : rest > 0 ? T.remaining(price(rest)) : rest === 0 ? T.settles : T.over(price(-rest))}
      </p>

      {awaiting ? <p className="mt-6 text-center text-subheadline text-muted-foreground">{T.confirmsAppointment}</p> : null}
      <Button
        type="submit"
        size="lg"
        disabled={!valid}
        loading={pending}
        className={cn("w-full rounded-full bg-foreground text-background hover:bg-foreground/85 pressed:bg-foreground/75", awaiting ? "mt-3" : "mt-8")}
      >
        {awaiting && rest > 0 ? T.registerDeposit : T.register}
      </Button>
      <FormError message={error} />
    </form>
  );
}
