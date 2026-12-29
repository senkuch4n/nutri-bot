import { Skeleton } from "@/components/primitives/skeleton";

// La misma geometría que la lista: título, las cuatro tarjetas de totales y las filas.
export default function PacientesLoading() {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">Cargando…</span>
      <Skeleton className="mb-7 h-9 w-40" />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-[1.5rem]" />
        ))}
      </div>
      <div className="flex flex-col gap-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-[4.75rem] rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
