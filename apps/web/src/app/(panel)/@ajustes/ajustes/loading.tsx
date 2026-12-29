import { Skeleton } from "@/components/primitives/skeleton";

/** La forma de Ajustes dentro del modal: índice lateral desde 1024 px y la sección en tarjetas. */
export default function SettingsLoading() {
  return (
    <div role="status" aria-busy="true" className="lg:grid lg:grid-cols-[12.5rem_minmax(0,1fr)] lg:gap-7">
      <span className="sr-only">Cargando…</span>
      <div>
        <Skeleton className="mb-5 mt-1 h-8 w-28 lg:hidden" />
        <div className="hidden space-y-0.5 lg:block">
          {Array.from({ length: 7 }, (_, i) => (
            <Skeleton key={i} className="h-11 w-full rounded-full" />
          ))}
        </div>
      </div>
      <div>
        <Skeleton className="mb-5 mt-1.5 hidden h-7 w-32 lg:block" />
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex items-center justify-between gap-6 border-t border-border py-5">
            <div className="space-y-2">
              <Skeleton className="h-5 w-36" />
              <Skeleton className="h-4 w-52" />
            </div>
            <Skeleton className="h-11 w-32 rounded-[1rem]" />
          </div>
        ))}
      </div>
    </div>
  );
}
