import type { ReactNode } from "react";

/** Pastilla gris de las acciones que acompañan. */
export const QUIET_PILL = "rounded-full bg-black/[0.05] px-4 font-normal hover:bg-black/[0.08] max-md:h-11";

/** Superficie suave para lo que ya está cargado y para los formularios. */
export const SOFT_PANEL = "rounded-[1.5rem] bg-secondary/60 p-5 sm:p-6";

/** Una parte de la consulta: título, qué es y su acción. Se separan con una línea fina, sin cajas. */
export function ConsultationBlock({ title, description, actions, children }: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="border-t border-border/60 py-7 first:border-t-0 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h2 className="text-title-3">{title}</h2>
          {description ? <p className="mt-0.5 text-pretty text-callout text-muted-foreground">{description}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-1">{actions}</div> : null}
      </div>
      {children ? <div className="mt-4">{children}</div> : null}
    </section>
  );
}
