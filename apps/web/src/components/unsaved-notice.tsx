"use client";

import { useLayoutEffect, useRef } from "react";
import { BrandSurface } from "@/components/brand-surface";
import { arrive } from "@/lib/soft-focus";

interface UnsavedNoticeProps {
  text: string;
  why: string;
  action: { label: string; run: () => void };
  discard: () => void;
}

const BUTTON =
  "press-sm min-h-10 flex-1 rounded-full px-4 text-callout font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground max-md:min-h-11";

/** El aviso de algo que quedó sin guardar: no es un error del sistema sino algo a medio hacer, y se retoma desde acá. */
export function UnsavedNotice({ text, why, action, discard }: UnsavedNoticeProps) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (ref.current) arrive(ref.current, { x: 0, y: 8, blur: 12 }, 80);
  }, []);
  return (
    <BrandSurface className="w-[var(--width)] max-[600px]:w-full rounded-[1.5rem] p-5 text-foreground shadow-float more-contrast:border more-contrast:border-input">
      <div ref={ref}>
        <p className="text-pretty text-body font-semibold leading-snug [overflow-wrap:anywhere]">{text}</p>
        <p className="mt-1 text-pretty text-callout text-foreground/75">{why}</p>
        <div className="mt-5 flex gap-2">
          <button type="button" onClick={discard} className={`${BUTTON} bg-white/70 hover:bg-white`}>Descartar</button>
          <button type="button" onClick={action.run} className={`${BUTTON} bg-foreground text-background hover:bg-foreground/85`}>{action.label}</button>
        </div>
      </div>
    </BrandSurface>
  );
}
