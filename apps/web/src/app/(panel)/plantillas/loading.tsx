import { Skeleton } from "@/components/primitives/skeleton";
import { cn } from "@/lib/utils";
import { PlantillasTabs } from "./plantillas-tabs";
import "./templates.css";

const ROWS = ["w-36", "w-44", "w-28", "w-40", "w-32", "w-48", "w-36"];
const MEALS = [["w-3/5", "w-2/5", "w-1/2"], ["w-2/5", "w-3/5", "w-1/3", "w-1/2"], ["w-1/2", "w-2/5"]];

/** La misma pantalla con los datos por llegar: el título y las secciones ya están en su lugar (templates-view.tsx). */
export default function PlantillasLoading() {
  return (
    <div role="status" aria-busy="true" className="menus-screen" data-open="false">
      <span className="sr-only">Cargando…</span>
      <div className="menus-list px-4 pt-4 md:border-r md:border-border md:px-5 md:pt-3.5 lg:pt-[1.125rem]">
        <div className="flex min-h-11 items-center justify-between gap-4 lg:min-h-9">
          <p aria-hidden className="text-title-1 font-semibold">Plantillas</p>
          <Skeleton className="h-11 w-28 rounded-full lg:h-9" />
        </div>
        <PlantillasTabs active="menus" className="mb-0 mt-3.5 [&>ul]:grid [&_a]:max-lg:h-10" />
        <Skeleton className="mt-3 h-5 w-72 max-w-full" />
        <Skeleton className="mt-3 h-11 rounded-full lg:h-9" />
        <div className="mt-9 space-y-4 px-0.5">
          {ROWS.map((width, i) => (
            <div key={i} className="flex items-center justify-between">
              <div className="space-y-1.5">
                <Skeleton className={cn("h-4", width)} />
                <Skeleton className="h-3.5 w-20" />
              </div>
              <Skeleton className="h-5 w-12" />
            </div>
          ))}
        </div>
      </div>
      <div className="menu-reader">
        <div className="menu-column px-4 pt-[calc(var(--bar)+0.5rem)] md:px-6 md:pt-[calc(var(--bar)+1rem)] min-[1200px]:px-10">
          <Skeleton className="h-10 w-72 max-w-full" />
          <Skeleton className="mt-2.5 h-8 w-44" />
          <Skeleton className="mt-3 h-4 w-96 max-w-full" />
          <div className="menu-meals mt-8">
            {MEALS.map((foods, i) => (
              <div key={i} className="menu-meal">
                <div className="space-y-1.5 pt-1">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-3.5 w-14" />
                </div>
                <div className="space-y-3 pt-1">
                  {foods.map((width, n) => (
                    <div key={n} className="flex justify-between">
                      <Skeleton className={cn("h-4", width)} />
                      <Skeleton className="h-4 w-16" />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
