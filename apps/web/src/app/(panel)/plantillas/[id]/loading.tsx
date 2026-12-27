import { BrandSurface } from "@/components/brand-surface";
import { Skeleton } from "@/components/primitives/skeleton";
import { TEMPLATES_FRAME, TEMPLATES_GRID, TEMPLATES_SURFACE } from "../templates-frame";

export default function PlantillaLoading() {
  return (
    <div role="status" aria-busy="true" className={TEMPLATES_FRAME}>
      <span className="sr-only">Cargando…</span>
      <div className="flex items-center justify-between max-lg:-mt-8 max-lg:mb-1 max-lg:h-14 lg:mb-4 lg:h-11">
        <Skeleton className="h-6 w-28" />
        <Skeleton className="size-11 rounded-full" />
      </div>
      {/* La superficie, ya en su lugar, y al lado las comidas (components/template-editor). */}
      <div className={TEMPLATES_GRID}>
        <BrandSurface className={`rounded-[1.75rem] ${TEMPLATES_SURFACE} max-lg:h-[32rem]`} />
        <div className="max-w-[42rem] space-y-8 overflow-hidden">
          <div className="space-y-2">
            <Skeleton className="h-5 w-4/5" />
            <Skeleton className="h-4 w-3/5" />
            <Skeleton className="h-4 w-28" />
          </div>
          {[4, 5, 3].map((n) => (
            <div key={n}>
              <div className="flex justify-between">
                <Skeleton className="h-6 w-32" />
                <Skeleton className="h-6 w-20" />
              </div>
              <div className="mt-4 space-y-5">
                {Array.from({ length: n }, (_, i) => (
                  <div key={i} className="flex justify-between">
                    <Skeleton className="h-5 w-2/5" />
                    <Skeleton className="h-5 w-16" />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
