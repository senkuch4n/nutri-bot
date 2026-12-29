import { Skeleton } from "@/components/primitives/skeleton";
import { BrandSurface } from "@/components/brand-surface";

/** Carga del plan (página y modal de la ficha): la barra, la nube y las comidas en su lugar, para que no salte al llegar los datos. */
export default function PlanLoading() {
  const soft = "bg-black/[0.06]";
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">Cargando…</span>
      <div className="mb-2 flex h-[3.5625rem] items-center">
        <Skeleton className="h-4 w-36" />
      </div>
      <BrandSurface className="min-h-72 rounded-[1.75rem] px-5 pb-5 pt-6 sm:px-8 sm:pt-8">
        <div className="flex flex-wrap justify-between gap-6">
          <div className="space-y-4">
            <Skeleton className={`h-9 w-56 max-w-full ${soft}`} />
            <Skeleton className={`h-4 w-72 max-w-full ${soft}`} />
          </div>
          <Skeleton className={`h-14 w-44 ${soft}`} />
        </div>
      </BrandSurface>
      <div className="mt-10 space-y-10 px-1">
        {["w-3/4", "w-2/3", "w-4/5"].map((width) => (
          <div key={width} className="grid gap-x-6 gap-y-3 sm:grid-cols-[11rem_minmax(0,1fr)]">
            <Skeleton className="h-5 w-28" />
            <div className="space-y-4">
              <Skeleton className="h-4 w-full" />
              <Skeleton className={`h-4 ${width}`} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
