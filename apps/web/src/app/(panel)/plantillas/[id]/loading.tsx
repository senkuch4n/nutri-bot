import { BrandSurface } from "@/components/brand-surface";
import { Skeleton } from "@/components/primitives/skeleton";
import { cn } from "@/lib/utils";
import { TEMPLATES_BAND, TEMPLATES_FRAME, TEMPLATE_BODY, TEMPLATE_HERO } from "../templates-frame";

export default function PlantillaLoading() {
  return (
    <div role="status" aria-busy="true" className={TEMPLATES_FRAME}>
      <span className="sr-only">Cargando…</span>
      {/* La franja ya con su alto y los rieles en su lugar (hero-columns.tsx): al llegar, las columnas se levantan ahí. */}
      <BrandSurface className={cn(TEMPLATES_BAND, TEMPLATE_HERO)}>
        <div className="flex flex-col lg:pb-6">
          <span className="my-2.5 h-6 w-28 rounded-lg bg-white/50" />
          <span className="mt-1 h-8 w-56 max-w-full rounded-lg bg-white/50 lg:mt-3" />
          <span className="mt-4 h-[4.5rem] w-44 rounded-2xl bg-white/50 lg:mt-auto lg:h-20" />
          <span className="mt-4 h-11 w-64 max-w-full rounded-lg bg-white/50 lg:mt-9" />
        </div>
        <div className="mt-5 flex h-64 gap-2 pb-10 lg:mt-0 lg:h-auto lg:gap-2.5 lg:pb-11 lg:pt-1">
          {Array.from({ length: 5 }, (_, i) => (
            <span key={i} className="flex-1 rounded-2xl bg-white/[0.62] lg:rounded-[1.375rem]" />
          ))}
        </div>
      </BrandSurface>
      {/* Debajo de las columnas, los alimentos; debajo del título, las notas (template-editor.tsx). */}
      <div className={TEMPLATE_BODY}>
        <div className="space-y-2.5 max-lg:hidden lg:pt-6">
          {["w-full", "w-4/5", "w-2/5"].map((width) => (
            <Skeleton key={width} className={cn("h-4", width)} />
          ))}
        </div>
        <div className="max-lg:px-2 max-lg:pt-4 lg:pt-6">
          <Skeleton className="h-5 w-72 max-w-full" />
          <div className="mt-8 space-y-7">
            {["w-3/5", "w-2/5", "w-1/2", "w-2/5"].map((width, i) => (
              <div key={i} className="grid grid-cols-[minmax(0,1fr)_4rem] items-center gap-x-6 sm:grid-cols-[minmax(0,1fr)_36%_5.5rem]">
                <Skeleton className={cn("h-6", width)} />
                <span className="h-3 rounded-full bg-[oklch(0.48_0.11_var(--brand-hue)/0.08)] max-sm:hidden" />
                <Skeleton className="ml-auto h-6 w-14" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
