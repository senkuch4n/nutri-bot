import { BrandSurface } from "@/components/brand-surface";
import { Skeleton } from "@/components/primitives/skeleton";

/** Carga de la consulta: la barra, la nube y las dos columnas en su lugar, para que no salte al llegar los datos. */
export default function ConsultationLoading() {
  const soft = "bg-black/[0.06]";
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">Cargando…</span>
      <div className="-mt-3 mb-2 flex h-[3.5625rem] items-center">
        <Skeleton className="h-4 w-36" />
      </div>
      <BrandSurface className="rounded-[1.75rem] px-5 py-6 sm:px-8 sm:py-8">
        <div className="flex flex-wrap justify-between gap-6">
          <div className="space-y-4">
            <Skeleton className={`h-4 w-40 ${soft}`} />
            <Skeleton className={`h-9 w-80 max-w-full ${soft}`} />
            <Skeleton className={`h-8 w-36 rounded-full ${soft}`} />
          </div>
          <Skeleton className={`h-14 w-40 ${soft}`} />
        </div>
      </BrandSurface>
      <div className="mt-8 grid gap-x-12 gap-y-7 px-1 sm:px-3 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-4">
          <Skeleton className="h-6 w-36" />
          <Skeleton className="h-28 w-full rounded-[1.5rem]" />
          <Skeleton className="h-6 w-56" />
          <Skeleton className="h-28 w-full rounded-[1.5rem]" />
        </div>
        <div className="space-y-4">
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-16 w-full rounded-[1.5rem]" />
          <Skeleton className="h-40 w-full rounded-[1.5rem]" />
        </div>
      </div>
    </div>
  );
}
