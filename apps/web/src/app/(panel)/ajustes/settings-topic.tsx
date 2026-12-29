import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { BrandSurface } from "@/components/brand-surface";
import { cn } from "@/lib/utils";

// Piezas de Ajustes sin "use client": las usan la pantalla (servidor) y los formularios (cliente).

/** Fondo gris suave: la lista de secciones del celular. */
export const SETTINGS_SURFACE = "bg-[#f4f3f6] more-contrast:border more-contrast:border-input";
export const SETTINGS_PILL = "rounded-full px-5";
/** El botón secundario; sobre la nube va blanco. */
export const SETTINGS_PILL_SOFT = "rounded-full px-5 group-data-[cloud]/topic:bg-card";

/**
 * Un tema de Ajustes: qué es a la izquierda y su control a la derecha, separado del anterior por una línea. Lo que no
 * entra al costado (textos largos, imágenes, listas) va abajo, en `children`.
 */
export function SettingsTopic({
  icon: Icon,
  title,
  htmlFor,
  description,
  descriptionId,
  control,
  wide = false,
  cloud = false,
  tone = "brand",
  children,
}: {
  icon?: LucideIcon;
  title: ReactNode;
  /** El campo que nombra el título, cuando el control es un campo. */
  htmlFor?: string;
  description?: ReactNode;
  descriptionId?: string;
  control?: ReactNode;
  /** El control es un campo: en el celular baja y ocupa todo el ancho. */
  wide?: boolean;
  /** La nube de la marca de fondo: lo que está conectado y andando. */
  cloud?: boolean;
  tone?: "brand" | "danger";
  children?: ReactNode;
}) {
  const body = (
    <>
      <div className={cn("flex gap-x-6 gap-y-3", wide ? "flex-col sm:flex-row sm:items-center" : "flex-wrap items-center sm:flex-nowrap")}>
        {/* En el celular un interruptor entra al lado del texto; un botón baja. */}
        <div className={cn("min-w-0", wide ? "sm:flex-1" : "flex-[1_1_9rem]")}>
          <h3 className="flex items-center gap-2 text-body font-medium">
            {Icon ? (
              <Icon aria-hidden strokeWidth={1.75} className={cn("size-5 shrink-0", tone === "danger" && "text-destructive")} />
            ) : null}
            {htmlFor ? <label htmlFor={htmlFor}>{title}</label> : title}
          </h3>
          {description ? (
            <div
              id={descriptionId}
              className={cn("mt-0.5 max-w-[30rem] text-callout", cloud ? "text-foreground/75" : "text-muted-foreground")}
            >
              {description}
            </div>
          ) : null}
        </div>
        {control ? <div className={wide ? "w-full sm:w-64 sm:shrink-0" : "shrink-0"}>{control}</div> : null}
      </div>
      {children ? <div className="mt-4 space-y-4">{children}</div> : null}
    </>
  );
  return cloud ? (
    <div data-cloud="" className="group/topic pb-5">
      <BrandSurface className="relative rounded-[1.75rem] p-5 sm:p-6">
        <div className="relative">{body}</div>
      </BrandSurface>
    </div>
  ) : (
    <section className="group/topic border-t border-border py-5">{body}</section>
  );
}

/** Lista de datos adentro de un tema: a lo ancho del texto, o en blanco sobre la nube. */
export function SettingsList({ children }: { children: ReactNode }) {
  return (
    <ul className="-mx-4 [&>li]:after:right-4 group-data-[cloud]/topic:mx-0 group-data-[cloud]/topic:overflow-hidden group-data-[cloud]/topic:rounded-[1.25rem] group-data-[cloud]/topic:bg-card">
      {children}
    </ul>
  );
}

/** Aviso arriba de la sección: qué pasa y el botón que lo resuelve. */
export function SettingsNotice({
  tone,
  icon: Icon,
  title,
  action,
  children,
}: {
  tone: "danger" | "warning";
  icon: LucideIcon;
  title: string;
  action: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-border py-4"
    >
      <span
        aria-hidden
        className={cn(
          "grid size-10 shrink-0 place-items-center rounded-full",
          tone === "danger" ? "bg-destructive-muted text-destructive" : "bg-warning-muted text-warning",
        )}
      >
        <Icon className="size-5" strokeWidth={1.75} />
      </span>
      <div className="min-w-0 flex-[1_1_14rem]">
        <p className="text-callout font-medium">{title}</p>
        <p className="text-footnote text-muted-foreground">{children}</p>
      </div>
      {action}
    </div>
  );
}
