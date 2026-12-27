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
      {/* Los estantes: rieles todavía sin medir (templates-view.tsx). */}
      <div className="mt-6 lg:mt-8">
        <Skeleton className="h-6 w-24" />
        <div className="mt-[1.125rem] grid grid-cols-2 gap-x-6 gap-y-7 sm:grid-cols-3 lg:gap-x-[3.25rem]">
          {[5, 6, 5, 4, 5, 5].map((columns, i) => (
            <div key={i}>
              <div className="flex h-[6.5rem] gap-1 lg:h-[8.5rem] lg:gap-1.5">
                {Array.from({ length: columns }, (_, n) => (
                  <span key={n} className="w-[calc((100%-1.875rem)/6)] rounded-[0.4375rem] bg-[oklch(0.48_0.11_var(--brand-hue)/0.08)] lg:rounded-lg" />
                ))}
              </div>
              <Skeleton className="mt-4 h-7 w-24" />
              <Skeleton className="mt-2 h-5 w-36 max-w-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
