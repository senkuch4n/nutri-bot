import { Skeleton } from "@/components/primitives/skeleton";

// La misma geometría que la pantalla: título con ‹ mes ›, las tarjetas de totales y los turnos por día.
export default function TurnosLoading() {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">Cargando…</span>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="flex items-center gap-4">
          <Skeleton className="h-9 w-32" />
          <Skeleton className="h-10 w-56 rounded-full" />
        </div>
        <Skeleton className="h-10 w-36 rounded-full" />
      </div>
      <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-[1.5rem]" />
        ))}
      </div>
      <div className="space-y-6">
        {[1, 3, 2].map((rows, i) => (
          <div key={i} className="flex gap-3 sm:gap-5">
            <Skeleton className="mx-auto mt-4 size-10 shrink-0 rounded-full sm:mx-1" />
            <div className="flex-1 space-y-2">
              {Array.from({ length: rows }, (_, j) => (
                <Skeleton key={j} className="h-[4.5rem] rounded-2xl" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
