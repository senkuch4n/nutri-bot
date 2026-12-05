"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import { CalendarOff, Plus, Trash2 } from "lucide-react";
import { useConfirm } from "@/components/confirm";
import {
  MorphDialog, MorphDialogContent, MorphDialogDescription, MorphDialogHeader, MorphDialogTitle,
} from "@/components/primitives/morph-dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/primitives/sheet";
import { Button, Input, filledInputClass } from "@/components/ui";
import { notify } from "@/lib/notify";
import { useMediaQuery } from "@/lib/use-media-query";
import { removeAbsenceAction, saveAbsenceAction, type AbsenceActionState } from "./actions";
import { FIELD_LABEL } from "./range-sheet";

export type AbsenceData = { id: string; startsOn: string; endsOn: string };
type Editor = { absence?: AbsenceData; origin: HTMLElement };

const civilDate = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeZone: "UTC" });
const dayLabel = (day: string) => civilDate.format(new Date(`${day}T00:00:00Z`));

export function AbsencesSection({ absences, timezone, todayKey }: {
  absences: AbsenceData[];
  timezone: string;
  todayKey: string;
}) {
  const [editor, setEditor] = useState<Editor | null>(null);
  return (
    <section aria-labelledby="ausencias" className="rounded-[1.75rem] bg-[#f6f5f8] p-5 sm:p-7">
      <h2 id="ausencias" className="text-headline text-foreground">Ausencias</h2>
      <p className="mt-1 text-subheadline text-muted-foreground">Bloqueá varios días seguidos sin cambiar tu horario habitual.</p>
      {absences.length ? (
        <ul className="mt-4 space-y-2">
          {absences.map((absence) => (
            <li key={absence.id}>
              <Button variant="ghost" className="h-auto min-h-11 w-full justify-start rounded-2xl bg-background py-3 text-left"
                onClick={(event) => setEditor({ absence, origin: event.currentTarget })}>
                <CalendarOff aria-hidden />
                <span className="min-w-0 whitespace-normal">{dayLabel(absence.startsOn)} – {dayLabel(absence.endsOn)}</span>
                <span className="ml-auto text-muted-foreground">Editar</span>
              </Button>
            </li>
          ))}
        </ul>
      ) : <p className="mt-4 rounded-2xl bg-background/70 p-4 text-subheadline text-muted-foreground">Sin ausencias cargadas.</p>}
      <Button variant="secondary" className="mt-4 rounded-full" onClick={(event) => setEditor({ origin: event.currentTarget })}>
        <Plus aria-hidden /> Agregar ausencia
      </Button>
      {editor && <AbsenceSheet editor={editor} timezone={timezone} todayKey={todayKey} onClose={() => setEditor(null)} />}
    </section>
  );
}

function AbsenceSheet({ editor, timezone, todayKey, onClose }: {
  editor: Editor;
  timezone: string;
  todayKey: string;
  onClose: () => void;
}) {
  const { absence, origin } = editor;
  const compact = useMediaQuery("(max-width: 639px)");
  const confirm = useConfirm();
  const title = absence ? "Editar ausencia" : "Agregar ausencia";
  const description = "No se ofrecen turnos nuevos durante la ausencia. Las dos fechas están incluidas.";
  const [startsOn, setStartsOn] = useState(absence?.startsOn ?? todayKey);
  const [endsOn, setEndsOn] = useState(absence?.endsOn ?? todayKey);
  const [state, setState] = useState<AbsenceActionState | null>(null);
  const [pending, startTransition] = useTransition();
  const errorId = useId();
  const impact = state?.kind === "confirmation_required" ? state : null;
  const error = state?.kind === "error" ? state.error : null;
  const dateTime = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeStyle: "short", timeZone: timezone });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fd = new FormData(event.currentTarget);
    for (const key of impact?.acknowledgement ?? []) fd.append("acknowledged", key);
    startTransition(async () => {
      const result = await saveAbsenceAction(fd);
      if (result.kind === "saved") {
        notify.saved("Ausencia guardada");
        onClose();
      } else {
        setState(result);
      }
    });
  }

  async function remove() {
    if (!absence || !await confirm({
      title: "¿Quitar esta ausencia?",
      description: "En esas fechas vuelve a aplicar tu disponibilidad habitual, salvo que haya otro bloqueo.",
      confirmLabel: "Quitar ausencia",
      cancelLabel: "Volver",
    })) return;
    startTransition(async () => {
      const result = await removeAbsenceAction(absence.id);
      if (result.kind === "removed") {
        notify.saved("Ausencia quitada");
        onClose();
      } else {
        setState(result);
      }
    });
  }

  const form = (
    <form onSubmit={submit} className="mt-6 space-y-5">
      {absence && <input type="hidden" name="id" value={absence.id} />}
      <div className="grid grid-cols-2 gap-3">
        <label className="block min-w-0">
          <span className={FIELD_LABEL}>Desde</span>
          <Input name="startsOn" type="date" value={startsOn} required readOnly={pending}
            onChange={(event) => { setStartsOn(event.target.value); setState(null); }} className={filledInputClass}
            aria-describedby={error ? errorId : undefined} />
        </label>
        <label className="block min-w-0">
          <span className={FIELD_LABEL}>Hasta</span>
          <Input name="endsOn" type="date" value={endsOn} required readOnly={pending}
            onChange={(event) => { setEndsOn(event.target.value); setState(null); }} className={filledInputClass}
            aria-describedby={error ? errorId : undefined} />
        </label>
      </div>
      {error && <p id={errorId} role="alert" className="text-footnote text-destructive">{error}</p>}
      {impact && (
        <section aria-label="Turnos dentro de la ausencia" className="space-y-2 rounded-2xl bg-background p-4">
          <p role="alert" className="font-medium">Hay turnos dentro de la ausencia. Revisalos antes de guardar.</p>
          <p className="text-subheadline text-muted-foreground">No se cancelan ni se reprograman los turnos. Tampoco se envían avisos a los pacientes.</p>
          <ul className="max-h-40 list-disc space-y-1 overflow-y-auto pl-5 text-subheadline">
            {impact.appointments.map((appointment) => (
              <li key={appointment.id}>
                {dateTime.formatRange(new Date(appointment.startsAt), new Date(appointment.endsAt))} · {appointment.patient.name} · {appointment.service.name}
              </li>
            ))}
          </ul>
        </section>
      )}
      <Button type="submit" size="lg" loading={pending} className="w-full rounded-full">
        {impact ? "Confirmar y guardar" : "Guardar ausencia"}
      </Button>
      {absence && (
        <Button type="button" variant="ghost" size="lg" disabled={pending} onClick={() => void remove()}
          className="w-full rounded-full text-destructive hover:text-destructive">
          <Trash2 aria-hidden /> Quitar ausencia
        </Button>
      )}
    </form>
  );

  const onOpenChange = (open: boolean) => { if (!open && !pending) onClose(); };
  if (compact) {
    return (
      <Sheet open onOpenChange={onOpenChange}>
        <SheetContent side="bottom" className="ink-accent max-h-[90dvh] overflow-y-auto bg-[#f9f8fa]">
          <SheetHeader><SheetTitle>{title}</SheetTitle><SheetDescription>{description}</SheetDescription></SheetHeader>
          {form}
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <MorphDialog open onOpenChange={onOpenChange} origin={origin}>
      <MorphDialogContent className="ink-accent w-[min(100%,30rem)] bg-[#f9f8fa]" closeSide="left" anchor="origin">
        <MorphDialogHeader className="min-h-10 justify-center pl-14 pr-0">
          <MorphDialogTitle className="text-title-2 font-normal text-muted-foreground">{title}</MorphDialogTitle>
        </MorphDialogHeader>
        <MorphDialogDescription className="mt-4 px-1">{description}</MorphDialogDescription>
        {form}
      </MorphDialogContent>
    </MorphDialog>
  );
}
