import { Skeleton } from "@/components/primitives/skeleton";

/** Carga de la ficha (HU-017c-2): misma estructura que el Resumen (encabezado en un renglón,
 *  pestañas en píldora, la tarjeta del peso y los datos), para que no salte al llegar los datos. */
export default function PatientLoading() {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">Cargando…</span>
      <div className="flex min-h-11 items-center">
        <Skeleton className="h-4 w-24" />
      </div>
      <div className="mt-2 flex items-center gap-4">
        <Skeleton className="size-14 rounded-full sm:size-16" />
        <div className="min-w-0 space-y-2">
          <Skeleton className="h-8 w-56 max-w-full" />
          <Skeleton className="h-4 w-48 max-w-full" />
        </div>
      </div>
      <div className="mt-4 grid h-14 grid-cols-4 items-center gap-1 sm:flex sm:gap-2">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-10 w-full rounded-full sm:w-24" />
        ))}
      </div>
      <Skeleton className="mt-4 h-[21rem] w-full rounded-[1.75rem]" />
      <div className="mt-6 grid gap-x-14 gap-y-6 px-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        {[4, 7].map((rows) => (
          <div key={rows} className="space-y-5 pt-3">
            {Array.from({ length: rows }, (_, i) => (
              <Skeleton key={i} className="h-5 w-full" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
