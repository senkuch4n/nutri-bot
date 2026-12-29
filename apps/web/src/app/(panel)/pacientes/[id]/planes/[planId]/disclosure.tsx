"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { m } from "motion/react";
import { useOpenHeight } from "@/components/template-editor/use-open-height";
import { cn } from "@/lib/utils";

/** Un renglón que se abre en su lugar: para lo que se consulta de vez en cuando. */
export function Disclosure({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const height = useOpenHeight();
  return (
    <section className="mt-6">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className="press-none -mx-3 flex w-[calc(100%+1.5rem)] items-center gap-3 rounded-2xl px-4 py-3 text-left hover:bg-overlay-hover pressed:bg-overlay-pressed"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-title-3">{title}</span>
            <span className="block text-callout font-normal text-muted-foreground">{description}</span>
          </span>
          <ChevronDown aria-hidden strokeWidth={1.75} className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-release ease-out-soft motion-reduce:transition-none", open && "rotate-180")} />
        </button>
      </h2>
      <m.div id={id} inert={!open} initial={false} animate={open ? height.open : height.shut} transition={height.transition}>
        <div className="px-1 pb-2 pt-4">{children}</div>
      </m.div>
    </section>
  );
}
