import { Skeleton } from "@/components/primitives/skeleton";

export default function AlimentosLoading() {
  return (
    <div role="status" aria-busy="true" className="lg:flex lg:h-[calc(100dvh-5.25rem)] lg:min-h-[44rem] lg:flex-col">
      <span className="sr-only">Cargando…</span>
      <div className="mb-6 space-y-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      {/* La lista y, al lado, el alimento elegido (foods-list.tsx). */}
      <div className="grid items-start gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:flex-1 lg:items-stretch lg:gap-8">
        <div>
          <div className="mb-3 flex gap-2">
            <Skeleton className="h-11 flex-1 rounded-full" />
            <Skeleton className="h-11 w-28 rounded-full" />
          </div>
          <Skeleton className="mb-11 h-8 w-full rounded-full" />
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <div key={i} className="flex min-h-12 items-center justify-between gap-4 px-5">
              <Skeleton className="h-4 w-44 max-w-full" />
              <Skeleton className="h-4 w-14" />
            </div>
          ))}
        </div>
        <div className="rounded-[1.75rem] border border-black/[0.05] bg-[#fcfbfd] p-6 sm:p-8">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="mt-2 h-6 w-56 max-w-full" />
          <Skeleton className="mt-7 h-40 w-full rounded-[1.5rem]" />
          <Skeleton className="mt-6 h-4 w-64 max-w-full" />
          <Skeleton className="mt-3 h-3 w-full rounded-full" />
          <Skeleton className="mt-4 h-12 w-full" />
        </div>
      </div>
    </div>
  );
}
