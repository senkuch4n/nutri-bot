import { Skeleton } from "@/components/primitives/skeleton";

// La lista y, al lado, la conversación elegida (mensajes-view.tsx).
export default function MensajesLoading() {
  return (
    <div role="status" aria-busy="true" className="lg:flex lg:h-[calc(100dvh-5.25rem)] lg:min-h-[36rem] lg:flex-col">
      <span className="sr-only">Cargando…</span>
      <div className="mb-6 space-y-2">
        <Skeleton className="h-8 w-36" />
        <Skeleton className="h-4 w-64 max-w-full" />
      </div>
      <div className="grid items-start gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,9fr)] lg:flex-1 lg:items-stretch lg:gap-8">
        <div>
          <Skeleton className="mb-4 h-11 rounded-full" />
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-3">
              <Skeleton className="size-11 shrink-0 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-36 max-w-full" />
                <Skeleton className="h-3.5 w-full" />
              </div>
            </div>
          ))}
        </div>
        <Skeleton className="hidden min-h-[28rem] rounded-[1.75rem] md:block" />
      </div>
    </div>
  );
}
