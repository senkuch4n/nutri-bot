import Image from "next/image";
import { cn } from "@/lib/utils";
// El mismo logo de /numa-logo.png sin su margen transparente. Importado (no en /public) para que no pase
// por el matcher del middleware.
import mark from "./numa-mark.png";

/** El glifo de Numa con el color del tema: una capa con su misma forma le cambia el tono y deja sus luces y sombras.
 *  Con el verde Numa se ve la imagen original. */
export function NumaMark({ className }: { className?: string }) {
  return (
    <span
      className={cn("numa-mark size-8 shrink-0", className)}
      style={{ "--mark": `url("${mark.src}")` } as React.CSSProperties}
    >
      <Image src={mark} alt="" width={64} height={64} className="size-full" />
    </span>
  );
}

/** Marca del shell del panel: glifo + "Numa". Al colapsar, el glifo queda fijo y solo se funde el nombre. */
export function ShellBrand({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2", className)}>
      <NumaMark className="panel-sidebar-mark" />
      <span className="panel-sidebar-detail text-headline font-semibold text-foreground">Numa</span>
    </span>
  );
}
