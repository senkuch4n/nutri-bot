import Image from "next/image";
import { cn } from "@/lib/utils";
// El mismo logo de /numa-logo.png sin su margen transparente. Importado (no en /public) para que no pase
// por el matcher del middleware.
import mark from "./numa-mark.png";

/** Marca del shell del panel: glifo + "Numa". Al colapsar, el glifo queda fijo y solo se funde el nombre. */
export function ShellBrand({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2", className)}>
      <Image src={mark} alt="" width={32} height={32} className="panel-sidebar-mark size-8 shrink-0" />
      <span className="panel-sidebar-detail text-headline font-semibold text-foreground">Numa</span>
    </span>
  );
}
