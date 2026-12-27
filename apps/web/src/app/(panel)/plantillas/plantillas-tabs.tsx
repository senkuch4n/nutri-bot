import Link from "next/link";
import { cn } from "@/lib/utils";

// HU-032a-2 (SDD 8.1, D13): pestañas de Plantillas. Son links (cada una es una ruta), con el aspecto del
// control segmentado del panel y `aria-current="page"` en la activa.
const TABS = [
  { value: "planes", label: "Planes", href: "/plantillas" },
  { value: "disenos", label: "Diseños de PDF", href: "/plantillas/disenos" },
] as const;

export function PlantillasTabs({ active, className }: { active: (typeof TABS)[number]["value"]; className?: string }) {
  return (
    <nav aria-label="Secciones de plantillas" className={cn("mb-6", className)}>
      <ul className="inline-grid grid-flow-col auto-cols-fr items-stretch rounded-full bg-secondary p-0.5">
        {TABS.map((tab) => {
          const current = tab.value === active;
          return (
            <li key={tab.value} className="flex">
              <Link
                href={tab.href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "inline-flex h-8 min-w-0 flex-1 items-center justify-center whitespace-nowrap rounded-full px-4 text-subheadline font-medium text-foreground press-none touch-target transition-[background-color,opacity] duration-hover ease-out-soft",
                  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  current ? "bg-background font-semibold shadow-thumb" : "hover:bg-overlay-hover pressed:opacity-60",
                )}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
