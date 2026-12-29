import { Skeleton } from "@/components/primitives/skeleton";

export default function ServiciosLoading() {
  return (
    <div role="status" aria-busy="true" className="lg:flex lg:h-[calc(100dvh-5.25rem)] lg:min-h-[46rem] lg:flex-col xl:min-h-[38rem]">
      <span className="sr-only">Cargando…</span>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <Skeleton className="h-10 w-44 rounded-full" />
      </div>
      {/* La lista y, al lado, el servicio elegido (services-view.tsx). */}
      <div className="grid items-start gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,9fr)] lg:flex-1 lg:items-stretch lg:gap-8">
        <div className="space-y-1">
          <Skeleton className="mb-3 ml-5 h-4 w-20" />
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-2 px-5 py-4">
              <Skeleton className="h-4 w-40 max-w-full" />
              <Skeleton className="h-4 w-28" />
            </div>
          ))}
        </div>
        <div className="rounded-[1.75rem] border border-black/[0.05] bg-[#fcfbfd] p-6 sm:p-8 lg:flex lg:flex-col">
          <div className="flex items-start justify-between gap-4">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-10 w-20 rounded-full" />
          </div>
          <Skeleton className="mt-2 h-11 w-44" />
          <Skeleton className="my-8 h-14 w-full" />
          <Skeleton className="min-h-56 rounded-[1.25rem] lg:flex-1" />
        </div>
      </div>
    </div>
  );
}
