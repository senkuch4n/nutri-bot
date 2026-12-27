import { Skeleton } from "@/components/primitives/skeleton";
import { TEMPLATES_FRAME } from "./templates-frame";

export default function PlantillasLoading() {
  return (
    <div role="status" aria-busy="true" className={TEMPLATES_FRAME}>
      <span className="sr-only">Cargando…</span>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2.5 lg:h-11 lg:flex-nowrap">
        <Skeleton className="mr-auto h-8 w-32 lg:mr-0" />
        <Skeleton className="order-4 h-9 w-full rounded-full lg:order-none lg:w-60" />
        <Skeleton className="order-5 my-2.5 h-4 w-24 lg:hidden" />
        <Skeleton className="order-3 h-11 w-full rounded-full lg:order-none lg:ml-auto lg:w-56 lg:shrink" />
        <Skeleton className="h-11 w-40 shrink-0 rounded-full" />
      </div>
      {/* La superficie y, al lado, los estantes (templates-view.tsx). */}
      <div className="lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-[20rem_minmax(0,1fr)] lg:gap-x-8 xl:grid-cols-[25rem_minmax(0,1fr)] xl:gap-x-11">
        <Skeleton className="mb-6 h-[26rem] rounded-[1.75rem] lg:mb-0 lg:h-auto" />
        <div className="space-y-6 overflow-hidden">
          {[6, 2, 1].map((n) => (
            <div key={n}>
              <Skeleton className="h-6 w-32" />
              <div className="mt-4 grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
                {Array.from({ length: n }, (_, i) => (
                  <div key={i} className="flex items-end gap-3">
                    <Skeleton className="h-16 w-[3.25rem] shrink-0" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-7 w-16" />
                      <Skeleton className="h-4 w-full max-w-36" />
                    </div>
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
