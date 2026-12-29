"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { PAYMENT_TEXT, formatPrice } from "@nutri-bot/core";
import { SegmentedControl } from "@/components/segmented-control";
import { Button, EmptyState, Field, FormError, Input, Select } from "@/components/ui";
import { notify } from "@/lib/notify";
import { registerManualPaymentAction, type PaymentFormState } from "./actions";

const initial: PaymentFormState = { ok: false };

type Kind = "FULL" | "DEPOSIT";

export interface AppointmentOption {
  id: string;
  label: string;
  priceSnapshot: string;
  /** Opcional (017b-1): para el toast "Pago registrado: $ 15.000 de Brenda Yebara". */
  patientLabel?: string;
  /** Opcional (017b-3): seña configurada del servicio; se precarga al elegir "Seña". */
  depositAmount?: string;
  /** HU-021 (D9, opcional): saldo; si está, "Pago completo" arranca con este monto (editable). */
  balanceAmount?: string;
  /** «Registrar seña» (Inicio): el formulario abre en "Seña"; sin seña calculable, el monto queda vacío. */
  defaultKind?: "DEPOSIT";
}

/** "15000.00" → "15000" (el input numérico arranca con el precio del turno). */
function amountFromPrice(priceSnapshot: string | undefined): string {
  const n = Number(priceSnapshot);
  return priceSnapshot !== undefined && Number.isFinite(n) ? String(n) : "";
}

function defaultAmount(option: AppointmentOption | undefined, kind: Kind): string {
  if (kind === "FULL" && option?.balanceAmount) return amountFromPrice(option.balanceAmount);
  if (kind === "DEPOSIT" && option?.depositAmount) return amountFromPrice(option.depositAmount);
  if (kind === "DEPOSIT" && option?.defaultKind === "DEPOSIT") return "";
  return amountFromPrice(option?.priceSnapshot);
}

export function ManualPaymentForm({
  appointments,
  onDone,
  defaultAppointmentId,
  currency,
}: {
  appointments: AppointmentOption[];
  /** HU-017b-1: recibe el tipo y el monto registrados (el consumidor puede ignorarlos). */
  onDone?: (r: { kind: "DEPOSIT" | "FULL"; amount: number }) => void;
  /** HU-017b-1: turno elegido al abrir (si no, el primero, como siempre). */
  defaultAppointmentId?: string;
  /** HU-017b-1: para el toast con el monto. */
  currency?: string;
}) {
  const [state, action, pending] = useActionState(registerManualPaymentAction, initial);
  const firstId =
    defaultAppointmentId && appointments.some((a) => a.id === defaultAppointmentId)
      ? defaultAppointmentId
      : appointments[0]?.id;
  const [appointmentId, setAppointmentId] = useState(firstId ?? "");
  const first = appointments.find((a) => a.id === firstId);
  const [kind, setKind] = useState<Kind>(first?.defaultKind ?? "FULL");
  const [amount, setAmount] = useState(() => defaultAmount(first, first?.defaultKind ?? "FULL"));

  // El turno elegido ya no está en la lista refrescada: se pasa a uno que sigue, con su propio monto.
  const next = appointments[0];
  if (next && !appointments.some((a) => a.id === appointmentId)) {
    setAppointmentId(next.id);
    setAmount(defaultAmount(next, kind));
  }

  // Se lee en el efecto sin ser dependencia: los consumidores pasan callbacks inline.
  const latest = useRef({ onDone, appointments, currency });
  latest.current = { onDone, appointments, currency };
  /** El turno que se mandó (el select puede cambiar de turno antes de que llegue la respuesta). */
  const submittedId = useRef("");

  useEffect(() => {
    // Solo la identidad de `state`: cada action devuelve un objeto nuevo.
    if (!state.ok) return;
    const { onDone: done, appointments: list, currency: cur } = latest.current;
    const patientLabel = list.find((a) => a.id === submittedId.current)?.patientLabel;
    const paidKind = state.kind ?? "FULL";
    const paid = state.amount ?? 0;
    notify.saved(patientLabel && cur ? PAYMENT_TEXT.registered(formatPrice(paid, cur), patientLabel) : "Pago registrado");
    done?.({ kind: paidKind, amount: paid });
  }, [state]);

  if (appointments.length === 0) {
    return (
      <>
        <EmptyState title={PAYMENT_TEXT.noAppointments} />
        {state.cancelled ? <FormError message={state.error} /> : null}
      </>
    );
  }

  const selected = appointments.find((a) => a.id === appointmentId);

  return (
    <form
      // Sin `action={…}`: React 19 reinicia el formulario después de cada envío y el select saltaba a otro turno.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        submittedId.current = appointmentId;
        startTransition(() => action(data));
      }}
      className="grid gap-4"
    >
      <Field label="Turno">
        <Select
          name="appointmentId"
          value={appointmentId}
          className="h-11"
          onChange={(e) => {
            const id = e.target.value;
            setAppointmentId(id);
            setAmount(defaultAmount(appointments.find((a) => a.id === id), kind));
          }}
        >
          {appointments.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid gap-2">
        <span aria-hidden className="text-subheadline font-medium">
          Tipo
        </span>
        <input type="hidden" name="kind" value={kind} />
        <SegmentedControl<Kind>
          value={kind}
          onValueChange={(next) => {
            setKind(next);
            setAmount(defaultAmount(selected, next));
          }}
          aria-label="Tipo de pago"
          size="lg"
          fullWidth
          options={[
            { value: "FULL", label: PAYMENT_TEXT.kind.FULL },
            { value: "DEPOSIT", label: PAYMENT_TEXT.kind.DEPOSIT },
          ]}
        />
      </div>
      <Field label={currency ? `Monto (${currency})` : "Monto"}>
        <Input
          type="number"
          name="amount"
          step="0.01"
          min="0"
          inputMode="decimal"
          required
          className="h-11 tabular-nums"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </Field>
      <div className="flex items-center justify-end gap-3 pt-2">
        <Button type="submit" size="lg" loading={pending}>
          {pending ? "Guardando…" : "Registrar pago"}
        </Button>
      </div>
      <FormError message={state.error} />
    </form>
  );
}
