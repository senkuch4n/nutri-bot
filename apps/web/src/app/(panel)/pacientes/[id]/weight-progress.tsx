"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { PATIENT_SUMMARY_TEXT, type WeightStop } from "@nutri-bot/core";
import { BrandSurface } from "@/components/brand-surface";
import { SoftSwap } from "@/components/soft-swap";
import { Button } from "@/components/ui";
import { curvePoints, softPath } from "@/lib/soft-curve";
import { cn } from "@/lib/utils";
import { usePatientTabs } from "./patient-tabs";
import { useScheduleAppointment } from "./schedule-appointment";
import "./ficha.css";

const T = PATIENT_SUMMARY_TEXT;
const kg = new Intl.NumberFormat("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export interface NextAppointment {
  whenLabel: string;
  serviceName: string;
  awaitingPayment: boolean;
  dayKey: string;
}

const quietLink =
  "rounded-sm underline decoration-foreground/25 underline-offset-4 transition-colors duration-hover hover:decoration-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const onCloud = "rounded-full bg-white/85 hover:bg-white pressed:bg-white/70";

/** Cómo viene la paciente: el peso en el tiempo, con lo que se anotó en cada momento, y al final de la curva lo que sigue. */
export function WeightProgress({
  patientId,
  stops,
  hasConsultations,
  nextAppointment,
}: {
  patientId: string;
  stops: WeightStop[];
  hasConsultations: boolean;
  nextAppointment: NextAppointment | null;
}) {
  const { go } = usePatientTabs();
  const [picked, setPicked] = useState<number | null>(null);
  const index = picked !== null && picked < stops.length ? picked : stops.length - 1;
  const stop = stops[index];
  const points = useMemo(() => curvePoints(stops.map((s) => ({ at: s.at, value: s.kg }))), [stops]);
  const measures = () => go({ tab: "historial", view: "medidas" });

  if (!stop) {
    return (
      <BrandSurface className="flex min-h-72 flex-col rounded-[1.75rem] p-5 sm:p-7">
        <div className="flex flex-1 flex-col items-center justify-center py-6 text-center">
          <h2 className="text-title-1 font-semibold">{hasConsultations ? T.noMeasurements : T.startTitle}</h2>
          <p className="mt-2 max-w-sm text-pretty text-body text-foreground/75">{hasConsultations ? T.weightEmpty : T.startHint}</p>
          <Button type="button" variant="ghost" className={cn("mt-5", onCloud)} onClick={measures}>
            {T.loadWeight}
          </Button>
        </div>
        <Next appointment={nextAppointment} />
      </BrandSurface>
    );
  }

  return (
    <BrandSurface className="rounded-[1.75rem]">
      <SoftSwap index={index}>
        <div className="grid gap-x-10 gap-y-3 px-5 pt-5 sm:min-h-[9.5rem] sm:grid-cols-[minmax(13rem,1fr)_2fr] sm:px-8 sm:pt-7 max-sm:min-h-[15rem] max-sm:content-start">
          <div>
            <p className="text-[4rem] font-semibold leading-none tracking-[-0.045em] tabular-nums">
              {kg.format(stop.kg)}
              <span className="ml-1.5 text-title-2 font-medium tracking-tight">kg</span>
            </p>
            <p className="mt-2.5 text-callout font-medium">{stop.changeText}</p>
          </div>
          {stop.note ? (
            <div className="min-w-0 sm:pt-1">
              <Link href={`/pacientes/${patientId}/consultas/${stop.note.consultationId}`} className={cn("text-callout", quietLink)}>
                {T.consultationOn(stop.note.dateLabel)}
              </Link>
              <p className="mt-1.5 line-clamp-3 max-w-xl whitespace-pre-line text-pretty text-title-3 font-normal">{stop.note.text}</p>
            </div>
          ) : null}
        </div>
      </SoftSwap>

      <div className="flex max-sm:flex-col">
        <div className="relative h-48 min-w-0 sm:flex-1" role="group" aria-label={T.weightOverTime}>
          <div className="absolute inset-x-10 bottom-16 top-6 sm:left-14 sm:right-10">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="weight-curve absolute inset-0 size-full overflow-visible">
              <path className="weight-line" vectorEffect="non-scaling-stroke" d={softPath(points)} />
            </svg>
            {points.map(({ x, y }, i) => {
              const { at, kg: value, dateLabel } = stops[i]!;
              return (
                <button
                  key={at}
                  type="button"
                  aria-pressed={i === index}
                  aria-label={`${dateLabel}: ${kg.format(value)} kg`}
                  onClick={() => setPicked(i)}
                  onPointerEnter={(e) => e.pointerType === "mouse" && setPicked(i)}
                  style={{ left: `${x}%` }}
                  className="group absolute -bottom-16 -top-6 w-10 -translate-x-1/2 rounded-2xl press-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:w-14"
                >
                  {/* La caja del punto es la de la curva: el mismo porcentaje cae en el mismo lugar. */}
                  <span aria-hidden className="absolute inset-x-0 bottom-16 top-6">
                    <span className="weight-dot absolute left-1/2 -ml-1.5 -mt-1.5" style={{ top: `${y}%` }} />
                  </span>
                  <span
                    className={cn(
                      "absolute inset-x-0 bottom-5 text-center text-footnote tabular-nums text-foreground/70 group-aria-pressed:font-semibold group-aria-pressed:text-foreground",
                      // En el teléfono, con muchas fechas, solo entra la elegida.
                      stops.length > 5 && "max-sm:invisible max-sm:group-aria-pressed:visible",
                    )}
                  >
                    {dateLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex shrink-0 flex-col justify-end gap-3 px-5 pb-5 sm:w-60 sm:pl-0 sm:pr-7">
          <button type="button" onClick={measures} className={cn("self-end whitespace-nowrap text-callout press-none", quietLink)}>
            {T.seeMeasurements}
          </button>
          <Next appointment={nextAppointment} />
        </div>
      </div>
    </BrandSurface>
  );
}

/** Próximo turno: cuándo es, o el botón para darlo. */
function Next({ appointment }: { appointment: NextAppointment | null }) {
  const schedule = useScheduleAppointment();
  return (
    <div className="text-right text-callout">
      <p className="text-footnote text-foreground/70">{T.nextAppointment}</p>
      {appointment ? (
        <Link href={`/?fecha=${appointment.dayKey}`} className={cn("mt-0.5 inline-block font-medium", quietLink)}>
          {appointment.whenLabel}
        </Link>
      ) : (
        <p className="mt-0.5 font-medium">{T.noAppointment}</p>
      )}
      {appointment ? (
        <p className="text-foreground/75">
          {appointment.serviceName}
          {appointment.awaitingPayment ? <span className="font-medium text-foreground"> · <span className="whitespace-nowrap">{T.awaitingPayment}</span></span> : null}
        </p>
      ) : schedule ? (
        <Button type="button" variant="ghost" className={cn("mt-2", onCloud)} onClick={schedule}>
          {T.scheduleShort}
        </Button>
      ) : null}
    </div>
  );
}
