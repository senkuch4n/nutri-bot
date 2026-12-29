import Link from "next/link";
import { cn } from "@/lib/utils";

// Las dos secciones de Plantillas son el título de la pantalla: la que está abierta en negro, la otra en gris.
// Son links (cada una es una ruta), con `aria-current="page"` en la activa. El `h1` lo pone cada página.
const TABS = [
  { value: "menus", label: "Menús", href: "/plantillas" },
  { value: "disenos", label: "Diseños de PDF", href: "/plantillas/disenos" },
] as const;

export function PlantillasTabs({ active, className }: { active: (typeof TABS)[number]["value"]; className?: string }) {
  return (
    <nav aria-label="Secciones de Plantillas" className={cn("min-w-0", className)}>
      <ul className="flex items-center gap-4 min-[1200px]:gap-5">
        {TABS.map((tab) => {
          const current = tab.value === active;
          return (
            <li key={tab.value}>
              <Link
                href={tab.href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "touch-target relative block whitespace-nowrap rounded-md text-lg font-semibold transition-colors duration-200",
                  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  current ? "text-foreground" : "text-muted-foreground/85 hover:text-foreground pressed:opacity-60",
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
