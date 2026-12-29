"use client";

import { useEffect, useId, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { RESCHEDULE_TEXT, dayKeyInTz, exceptionDayLabel } from "@nutri-bot/core";
import { MiniCalendar } from "@/components/mini-calendar";
import { MorphDialog, MorphDialogContent, MorphDialogHeader, MorphDialogTitle } from "@/components/primitives/morph-dialog";
import { SlotPills } from "@/components/slot-pills";
import { Button, FormError } from "@/components/ui";
import { getRescheduleSlotsAction, rescheduleAppointmentAction } from "@/app/(panel)/actions";

const T = RESCHEDULE_TEXT;

type SlotsState = { status: "loading" } | { status: "ready"; slots: string[] } | { status: "error"; message: string };

type RescheduleDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Elemento tocado ("Fecha y hora"): el diálogo crece en su lugar. */
  origin: HTMLElement | null;
  appointmentId: string;
  /** Inicio actual del turno (ISO). */
  currentStart: string;
  tz: string;
  /** "yyyy-MM-dd" de hoy en `tz` (por defecto, el del reloj del navegador). */
  todayKey?: string;
  onDone: (next: { start: string; end: string }) => void;
};

/**
 * HU-022 (S1–S4). "Cambiar horario": crece desde "Fecha y hora" del detalle del turno. El mismo
 * calendario y los mismos horarios de "Nuevo turno"; los libres de cada día los da el servidor y, al guardar, el servidor vuelve a validar
 * (si el horario se ocupó, el error se muestra acá y el turno no cambia).
 */
export function RescheduleDialog(props: RescheduleDialogProps) {
  return (
    <MorphDialog open={props.open} onOpenChange={props.onOpenChange} origin={props.origin}>
      <MorphDialogContent
        className="ink-accent w-[min(100%,24rem)] bg-[#f9f8fa] [&_[data-morph-scroll-body]]:max-h-[min(85dvh,var(--morph-anchor-available-height,85dvh))]"
        closeSide="left"
        anchor="origin"
        aria-describedby={undefined}
      >
        <MorphDialogHeader className="min-h-10 justify-center pl-14 pr-0">
          <MorphDialogTitle className="text-title-2 font-semibold">{T.title}</MorphDialogTitle>
        </MorphDialogHeader>
        <RescheduleBody {...props} />
      </MorphDialogContent>
    </MorphDialog>
  );
}

// Se monta con cada apertura (el diálogo lo desmonta al cerrarse): el estado arranca de cero.
function RescheduleBody({ onOpenChange, appointmentId, currentStart, tz, todayKey, onDone }: RescheduleDialogProps) {
  const today = todayKey ?? dayKeyInTz(new Date(), tz);
  const startDay = dayKeyInTz(new Date(currentStart), tz);
  const [dayKey, setDayKey] = useState(startDay < today ? today : startDay);
  const [slots, setSlots] = useState<SlotsState>({ status: "loading" });
  const [slot, setSlot] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const id = useId();

  useEffect(() => {
    let alive = true;
    setSlots({ status: "loading" });
    setSlot("");
    getRescheduleSlotsAction(appointmentId, dayKey)
      .then((res) => {
        if (!alive) return;
        if (!res.ok) {
          setSlots({ status: "error", message: res.error });
          return;
        }
        const free = [...new Set(res.slots)];
        setSlots({ status: "ready", slots: free });
        // En el día del turno arranca marcado el horario que tiene; en otro, lo elige ella.
        setSlot(free.find((s) => new Date(s).getTime() === new Date(currentStart).getTime()) ?? "");
      })
      .catch(() => {
        if (alive) setSlots({ status: "error", message: T.loadError });
      });
    return () => {
      alive = false;
    };
  }, [appointmentId, dayKey, currentStart]);

  // Sin cambios no se guarda: guardar el mismo horario reiniciaría la confirmación y avisaría a la paciente.
  const unchanged = slot !== "" && new Date(slot).getTime() === new Date(currentStart).getTime();

  async function save() {
    if (!slot) return;
    setSaving(true);
    setSaveError(null);
    try {
      const res = await rescheduleAppointmentAction(appointmentId, slot);
      if (res.ok) {
        onDone({ start: res.start, end: res.end });
        onOpenChange(false);
      } else {
        setSaveError(res.error);
      }
    } catch {
      setSaveError(T.saveError);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-4 space-y-5">
      <div className="rounded-[1.25rem] bg-background p-4">
        <p id={`${id}-dia`} className="sr-only">
          {T.day}
        </p>
        <MiniCalendar
          value={dayKey}
          onChange={(next) => {
            if (saving) return;
            setSaveError(null);
            setDayKey(next);
          }}
          todayKey={today}
          min={today}
          labelledBy={`${id}-dia`}
        />
        {/* Alto reservado: el diálogo se ubica al abrir, antes de que lleguen los horarios. */}
        <div className="mt-4 min-h-[13.5rem] space-y-2 border-t border-black/[0.05] pt-4">
          <p id={`${id}-horario`} className="px-1 text-subheadline text-muted-foreground">
            {`${T.time} · ${exceptionDayLabel(dayKey, today)}`}
          </p>
          {slots.status === "loading" ? (
            <p role="status" className="flex items-center gap-2 px-1 text-callout text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" aria-hidden />
              {T.loading}
            </p>
          ) : slots.status === "error" ? (
            <FormError message={slots.message} />
          ) : slots.slots.length === 0 ? (
            <p role="status" className="px-1 text-callout text-muted-foreground">
              {T.noSlots}
            </p>
          ) : (
            <SlotPills
              slots={slots.slots}
              value={slot}
              onChange={(v) => {
                setSaveError(null);
                setSlot(v);
              }}
              tz={tz}
              labelledBy={`${id}-horario`}
              disabled={saving}
            />
          )}
        </div>
      </div>

      <FormError message={saveError} />

      {/* Fijo al pie, como en "Nuevo turno": con muchos horarios, guardar sigue a la vista. */}
      <div className="sticky -bottom-6 z-10 -mx-6 -mb-6 flex justify-end gap-3 bg-[#f9f8fa] px-6 py-4">
        <Button type="button" variant="secondary" className="h-12 rounded-full px-5" disabled={saving} onClick={() => onOpenChange(false)}>
          {T.cancel}
        </Button>
        <Button type="button" className="h-12 rounded-full px-5" loading={saving} disabled={!slot || unchanged} onClick={save}>
          {saving ? T.saving : T.save}
        </Button>
      </div>
    </div>
  );
}
