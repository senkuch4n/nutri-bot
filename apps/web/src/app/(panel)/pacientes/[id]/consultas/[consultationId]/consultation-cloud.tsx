"use client";

import { useRef, type ReactNode } from "react";
import { BrandSurface } from "@/components/brand-surface";
import { RecordBar, usePassed } from "../../record-bar";

const kg = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });

/** La consulta de un vistazo: de quién y de cuándo es, a qué vino y cuánto pesa. */
export function ConsultationCloud({ back, title, about, origin, reason, weight, dateAction, menu }: {
  back: { href: string; name: string };
  /** "Consulta del martes 29/12" */
  title: string;
  /** "Agustina Romero, 35 años" */
  about: string;
  /** "Sin turno", o el servicio y la hora. */
  origin: string;
  /** Motivo de la reserva (HU-013, D8): de solo lectura. */
  reason: string | null;
  /** El de esta consulta o, si no se pesó, el último anterior. `bmi`: "IMC 24,4, normal". */
  weight: { kg: number; dateLabel: string | null; bmi: string | null } | null;
  dateAction: ReactNode;
  menu: ReactNode;
}) {
  const cloud = useRef<HTMLDivElement>(null);
  const passed = usePassed(cloud);
  return (
    <>
      <RecordBar back={back} passed={passed} summary={title}>
        {menu}
      </RecordBar>
      <div ref={cloud}>
        <BrandSurface className="rounded-[1.75rem] px-5 py-6 sm:px-8 sm:py-8">
          <div className="grid items-start gap-x-10 gap-y-6 md:grid-cols-[minmax(0,1fr)_auto]">
            <div className="min-w-0">
              <p className="mb-1 text-callout text-foreground/75">{about}</p>
              <h1 className="text-balance text-title-1 font-semibold md:text-large-title md:font-semibold">{title}</h1>
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-callout text-foreground/75">
                {dateAction}
                <span className="tabular-nums">{origin}</span>
              </div>
              {reason ? (
                <div className="mt-5 max-w-[34rem]">
                  <p className="text-footnote text-foreground/75">Motivo de la reserva, se edita desde el turno en el calendario</p>
                  <p className="mt-0.5 whitespace-pre-wrap break-words text-pretty text-body">{reason}</p>
                </div>
              ) : null}
            </div>
            {weight ? (
              <div className="md:text-right">
                <p className="text-[3.5rem] font-semibold leading-none tracking-[-0.045em] tabular-nums md:text-[4rem]">
                  {kg.format(weight.kg)}
                  <span className="ml-1.5 text-title-3 font-medium tracking-tight">kg</span>
                </p>
                {weight.bmi ? <p className="mt-2 text-callout font-medium tabular-nums">{weight.bmi}</p> : null}
                {weight.dateLabel ? <p className="mt-0.5 text-callout tabular-nums text-foreground/75">Último peso, del {weight.dateLabel}</p> : null}
              </div>
            ) : (
              <p className="text-title-3 text-foreground/75">Sin peso cargado</p>
            )}
          </div>
        </BrandSurface>
      </div>
    </>
  );
}
