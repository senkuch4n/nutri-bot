import { BrandSurface } from "@/components/brand-surface";
import { Skeleton } from "@/components/primitives/skeleton";
import { cn } from "@/lib/utils";
import { TEMPLATES_BAND, TEMPLATES_FRAME, TEMPLATE_HERO } from "../templates-frame";

export default function PlantillaLoading() {
  return (
    <div role="status" aria-busy="true" className={TEMPLATES_FRAME}>
      <span className="sr-only">Cargando…</span>
      {/* La franja ya con su alto y los rieles en su lugar (template-band.tsx): al llegar, las columnas se levantan ahí. */}
      <BrandSurface className={cn(TEMPLATES_BAND, TEMPLATE_HERO)}>
        <div className="flex flex-col lg:pb-6">
          <span className="my-2.5 h-6 w-28 rounded-lg bg-white/50" />
          <span className="mt-1 h-8 w-56 max-w-full rounded-lg bg-white/50 lg:mt-3" />
          <span className="mt-4 h-[4.5rem] w-44 rounded-2xl bg-white/50 lg:mt-auto lg:h-20" />
          <span className="mt-4 h-11 w-64 max-w-full rounded-lg bg-white/50 lg:mt-9" />
        </div>
        <div className="mt-5 flex h-60 gap-2 pb-10 lg:mt-0 lg:h-auto lg:gap-2.5 lg:pb-11 lg:pt-1">
          {Array.from({ length: 5 }, (_, i) => (
            <span key={i} className="flex-1 rounded-2xl bg-white/[0.62] lg:rounded-[1.375rem]" />
          ))}
        </div>
      </BrandSurface>
      <div className="mt-6 max-w-[38rem] lg:mt-8">
        <div className="flex justify-between pr-9 lg:pr-11">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-8 w-16" />
        </div>
        <div className="mt-5 space-y-5">
          {["w-3/5", "w-2/5", "w-1/2", "w-2/5"].map((width, i) => (
            <Skeleton key={i} className={cn("h-5", width)} />
          ))}
        </div>
      </div>
    </div>
  );
}
