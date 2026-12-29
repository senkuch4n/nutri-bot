import { Skeleton } from "@/components/primitives/skeleton";
import { cn } from "@/lib/utils";
import { FRAME, HEAD_ROW, PANEL, ROWS, SIDE_COLUMN } from "./recipes-frame";

export default function RecetasLoading() {
  return (
    // El mismo marco que la biblioteca (recipes-view.tsx): al llegar las recetas nada se corre.
    <div
      role="status"
      aria-busy="true"
      className={cn(
        FRAME,
        "-mx-6 -my-8 h-[calc(100dvh-3.5rem)] overflow-hidden bg-background lg:-mx-10 lg:h-[calc(100dvh-1.25rem)] lg:rounded-[1.75rem]",
      )}
    >
      <span className="sr-only">Cargando…</span>
      <div className={cn(HEAD_ROW, "flex items-center gap-x-3 gap-y-3 max-md:mb-4 max-md:flex-wrap md:gap-x-2 xl:gap-x-3")}>
        <div className="mr-auto max-md:contents md:shrink-0">
          <div className="flex h-[2.125rem] items-center max-md:mr-auto">
            <Skeleton className="h-7 w-28" />
          </div>
          <div className="flex h-[1.125rem] items-center max-md:order-2 max-md:-mt-2 max-md:w-full">
            <Skeleton className="h-3.5 w-20" />
          </div>
        </div>
        <div className="flex min-w-0 gap-2 max-md:order-3 max-md:w-full">
          <Skeleton className="h-11 min-w-0 flex-1 rounded-full md:w-[15.5rem] lg:w-[14.25rem] xl:w-64" />
          <Skeleton className="h-11 w-11 shrink-0 rounded-full xl:w-[6.5rem]" />
        </div>
        <Skeleton className="h-9 w-36 shrink-0 rounded-full max-md:order-1" />
      </div>
      {/* En el celular, el alto del panel: lo fijo más el lugar del nombre, que sale de su ancho. */}
      <Skeleton className={cn(PANEL, "h-[calc(27rem+(100vw-5.5rem)*0.205)] rounded-[1.75rem] md:h-auto")} />
      <div className={cn(SIDE_COLUMN, "max-md:mt-6 md:overflow-hidden")}>
        <Skeleton className="h-10 w-full rounded-full" />
        <Skeleton className="mt-7 h-6 w-28" />
        <div className="mt-5 grid grid-cols-3 gap-4">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-44 rounded-[1.25rem]" />
          ))}
        </div>
        <Skeleton className="mt-9 h-6 w-36" />
        <div className={cn(ROWS, "mt-4 grid gap-y-3")}>
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-14 rounded-[1.25rem]" />
          ))}
        </div>
      </div>
    </div>
  );
}
