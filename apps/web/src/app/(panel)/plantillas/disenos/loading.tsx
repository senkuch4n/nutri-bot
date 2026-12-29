import { Skeleton } from "@/components/primitives/skeleton";
import { cn } from "@/lib/utils";
import { PlantillasTabs } from "../plantillas-tabs";
import "../templates.css";

/** La misma pantalla con los datos por llegar: el título y las secciones ya están en su lugar (designs-view.tsx). */
export default function DisenosLoading() {
  return (
    <div role="status" aria-busy="true" className="menus-screen" data-open="false">
      <span className="sr-only">Cargando…</span>
      <div className="menus-list px-4 pt-3 md:border-r md:border-border md:px-7 md:pt-[1.125rem]">
        <div className="flex min-h-11 items-center lg:min-h-9">
          <PlantillasTabs active="disenos" />
        </div>
        <div className="mt-12 space-y-6">
          {["w-36", "w-28", "w-40"].map((width) => (
            <Skeleton key={width} className={cn("h-4", width)} />
          ))}
        </div>
      </div>
      <div className="menu-reader overflow-clip">
        <div className="menu-column px-4 pt-[calc(var(--bar)+0.5rem)] md:px-6 md:pt-[calc(var(--bar)+1rem)] min-[1200px]:px-10">
          <Skeleton className="h-10 w-56 max-w-full" />
          <Skeleton className="mt-3 h-4 w-80 max-w-full" />
          <Skeleton className="mt-6 h-[50rem] w-full rounded-[1.75rem]" />
        </div>
      </div>
    </div>
  );
}
