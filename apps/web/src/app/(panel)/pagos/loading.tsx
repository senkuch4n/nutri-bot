import { Skeleton } from "@/components/primitives/skeleton";

const PANEL = "rounded-[1.75rem] border border-black/[0.05] bg-[#fcfbfd] p-4 sm:p-6";

function Rows({ count, className }: { count: number; className?: string }) {
  return (
    <div className={`${PANEL} ${className ?? ""}`}>
      <Skeleton className="mb-4 mt-2 h-6 w-28" />
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-3.5 py-2.5">
          <Skeleton className="size-11 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-36 max-w-full" />
            <Skeleton className="h-3.5 w-24 max-w-full" />
          </div>
          <Skeleton className="h-4 w-16" />
        </div>
      ))}
    </div>
  );
}

/** Mismo dibujo que la pantalla: encabezado, recipiente del mes, meses y las dos listas. */
export default function PagosLoading() {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">Cargando…</span>
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Skeleton className="h-8 w-24" />
        <Skeleton className="h-10 w-44 rounded-full" />
        <Skeleton className="order-last h-11 w-full rounded-full md:order-none md:ml-auto md:w-64" />
        <Skeleton className="size-10 rounded-full max-md:ml-auto sm:w-40" />
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Skeleton className="h-60 rounded-[1.75rem] sm:h-[15.5rem]" />
        <Skeleton className="h-60 rounded-[1.75rem] max-xl:order-1 sm:h-[15.5rem]" />
        <Rows count={5} />
        <Rows count={5} className="max-xl:order-1" />
      </div>
    </div>
  );
}
