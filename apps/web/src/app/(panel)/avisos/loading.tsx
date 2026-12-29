import { Skeleton } from "@/components/primitives/skeleton";

// La forma de la pantalla: la tarjeta del aviso arriba y los mensajes debajo.
export default function AvisosLoading() {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">Cargando…</span>
      <Skeleton className="mb-6 h-9 w-32" />
      <Skeleton className="h-[26rem] w-full rounded-[2rem] lg:h-[23rem]" />
      <Skeleton className="mb-5 mt-12 h-7 w-64 max-w-full" />
      <Skeleton className="h-10 w-full rounded-full sm:w-[34rem]" />
      <div className="space-y-5 px-3 pt-14 sm:px-4">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="flex items-center gap-4">
            <Skeleton className="size-11 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-56 max-w-full" />
              <Skeleton className="h-4 w-full max-w-lg" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
