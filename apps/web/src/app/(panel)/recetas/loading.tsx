import { Skeleton } from "@/components/primitives/skeleton";
import { cn } from "@/lib/utils";
import "../plantillas/templates.css";
import "./recetas.css";

const ROWS = ["w-44", "w-36", "w-52", "w-40", "w-32", "w-48", "w-36", "w-44", "w-40", "w-52"];

/** La misma pantalla con las recetas por llegar (recipes-view.tsx). */
export default function RecetasLoading() {
  return (
    <div role="status" aria-busy="true" className="menus-screen" data-open="false">
      <span className="sr-only">Cargando…</span>
      <div className="menus-list px-4 pt-3 md:border-r md:border-border md:px-7 md:pt-[1.125rem]">
        <p aria-hidden className="flex min-h-11 items-center text-lg font-semibold lg:min-h-9">Recetas</p>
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
        <div className="menu-column recipe-column px-4 pt-[calc(var(--bar)+0.5rem)] md:px-6 md:pt-[calc(var(--bar)+1rem)] min-[1200px]:px-10">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="mt-2 h-10 w-80 max-w-full" />
          <Skeleton className="mt-3 h-4 w-52" />
          <Skeleton className="mt-5 h-[17rem] w-full rounded-[1.75rem]" />
          <Skeleton className="mt-10 h-4 w-full" />
          <Skeleton className="mt-7 h-4 w-full" />
        </div>
      </div>
    </div>
  );
}
