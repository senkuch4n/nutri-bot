import { BrandSurface } from "@/components/brand-surface";
import { Skeleton } from "@/components/primitives/skeleton";
import { cn } from "@/lib/utils";
import { TEMPLATES_BAND, TEMPLATES_FRAME } from "./templates-frame";

export default function PlantillasLoading() {
  return (
    <div role="status" aria-busy="true" className={TEMPLATES_FRAME}>
      <span className="sr-only">Cargando…</span>
      <BrandSurface className={cn(TEMPLATES_BAND, "flex flex-wrap items-center gap-2.5 p-5 lg:flex-nowrap lg:gap-3 lg:px-6 lg:py-8")}>
        <div className="mr-auto min-w-0 flex-1 lg:flex-none">
          <p aria-hidden className="text-title-1 font-medium lg:text-large-title lg:font-medium">Plantillas</p>
          <span className="block h-5 w-24 rounded-md bg-white/50 max-lg:my-1 lg:h-6" />
        </div>
        <span className="order-4 h-10 w-full rounded-full bg-white/50 lg:order-none lg:w-64" />
        <span className="order-3 h-11 w-full rounded-full bg-white/85 lg:order-none lg:w-60 lg:max-[1240px]:w-40" />
        <span className="h-11 w-40 rounded-full bg-white/50" />
      </BrandSurface>
      {/* Los planes: su nombre, sus kcal y el piso de sus columnas, que se levantan al llegar (templates-view.tsx). */}
      <div className="mt-6 lg:mt-8">
        <Skeleton className="h-5 w-[36rem] max-w-full" />
        <Skeleton className="mt-7 h-6 w-40" />
        <div className="mt-5 grid gap-x-12 gap-y-9 sm:grid-cols-2 min-[1241px]:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i}>
              <Skeleton className="h-5 w-44" />
              <Skeleton className="mt-2 h-5 w-56 max-w-full" />
              <div className="mt-1 flex h-40 items-end gap-1.5 pb-8 lg:h-44">
                {Array.from({ length: 5 }, (_, n) => (
                  <span key={n} className="h-1.5 flex-1 rounded-full bg-[oklch(0.48_0.11_var(--brand-hue)/0.12)]" />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
