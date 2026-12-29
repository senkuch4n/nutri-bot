import { Skeleton } from "@/components/primitives/skeleton";
import { cn } from "@/lib/utils";
import "../plantillas/templates.css";

const ROWS = ["w-28", "w-36", "w-44", "w-32", "w-40", "w-24", "w-36", "w-48", "w-32", "w-40", "w-28", "w-36"];

/** La misma pantalla con los alimentos por llegar (foods-view.tsx). */
export default function AlimentosLoading() {
  return (
    <div role="status" aria-busy="true" className="menus-screen" data-open="false">
      <span className="sr-only">Cargando…</span>
      <div className="menus-list px-4 pt-3 md:border-r md:border-border md:px-7 md:pt-[1.125rem]">
        <p aria-hidden className="flex min-h-11 items-center text-lg font-semibold lg:min-h-9">Alimentos</p>
        <div className="mt-4 h-[2.8125rem] border-b border-border" />
        <Skeleton className="mt-4 h-4 w-full" />
        <div className="mt-20 space-y-6">
          {ROWS.map((width, i) => (
            <div key={i} className="flex items-center justify-between">
              <Skeleton className={cn("h-4", width)} />
              <Skeleton className="h-3.5 w-8" />
            </div>
          ))}
        </div>
      </div>
      <div className="menu-reader">
        <div className="menu-column px-4 pt-[calc(var(--bar)+0.5rem)] md:px-6 md:pt-[calc(var(--bar)+1rem)] min-[1200px]:px-10">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="mt-2 h-10 w-72 max-w-full" />
          <Skeleton className="mt-5 h-[17rem] w-full rounded-[1.75rem]" />
          <Skeleton className="mt-10 h-4 w-full" />
          <Skeleton className="mt-7 h-4 w-full" />
        </div>
      </div>
    </div>
  );
}
