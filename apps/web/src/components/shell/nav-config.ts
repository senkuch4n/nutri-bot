import {
  Apple,
  CalendarDays,
  ChefHat,
  Clock,
  Files,
  House,
  Inbox,
  ListChecks,
  Megaphone,
  Settings,
  Sparkles,
  Tag,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

/** Contadores que puede mostrar un ítem de la sidebar (HU-011). */
export type NavBadgeKey = "pendingInquiries";
export type NavBadges = Partial<Record<NavBadgeKey, number>>;

export type NavItem = { href: string; label: string; icon: LucideIcon; badge?: NavBadgeKey };
/** `label: null` → grupo sin título (el de uso diario). */
export type NavGroup = { label: string | null; items: NavItem[] };

/** Grupos de la sidebar del panel: primero lo de todos los días; después, configurar el consultorio y nutrición. */
export const navGroups: NavGroup[] = [
  {
    label: null,
    items: [
      { href: "/resumen", label: "Inicio", icon: House },
      { href: "/", label: "Calendario", icon: CalendarDays },
      // HU-021: lista de turnos del mes con su estado y lo registrado como pagado.
      { href: "/turnos", label: "Turnos", icon: ListChecks },
      { href: "/pacientes", label: "Pacientes", icon: Users },
      // HU-011: bandeja de consultas que dejan los pacientes por la opción 0 del bot.
      { href: "/mensajes", label: "Mensajes", icon: Inbox, badge: "pendingInquiries" },
      { href: "/asistente", label: "Asistente", icon: Sparkles },
    ],
  },
  {
    label: "Consultorio",
    items: [
      { href: "/servicios", label: "Servicios", icon: Tag },
      { href: "/disponibilidad", label: "Disponibilidad", icon: Clock },
      { href: "/pagos", label: "Pagos", icon: Wallet },
      { href: "/avisos", label: "Avisos", icon: Megaphone },
    ],
  },
  {
    label: "Nutrición",
    items: [
      { href: "/alimentos", label: "Alimentos", icon: Apple },
      { href: "/recetas", label: "Recetas", icon: ChefHat },
      { href: "/plantillas", label: "Plantillas", icon: Files },
    ],
  },
];

/** Ítem del pie. También queda activo en /ajustes/whatsapp. */
export const settingsItem: NavItem = { href: "/ajustes", label: "Ajustes", icon: Settings };

/** Anchos de la sidebar de escritorio (los mismos que --panel-sidebar-* de sidebar-layout.css). */
export const SIDEBAR_WIDTH = { collapsed: "3.5rem", expanded: "14rem" } as const;

/** Cookie con el estado de la sidebar: "collapsed" | "expanded". */
export const SIDEBAR_COOKIE = "nb-sidebar";

/** Regla de activo, igual que la barra anterior. */
export function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

/** Iniciales para el avatar de la cuenta: primera y última palabra ("Ana María Pérez" → "AP"). */
export function initials(name: string | null): string {
  const words = name?.trim().split(/\s+/).filter(Boolean) ?? [];
  const letters = words.length > 1 ? [words[0]!, words[words.length - 1]!] : words;
  return letters.map((w) => Array.from(w)[0]!.toLocaleUpperCase("es")).join("");
}

/**
 * Clase base de un ítem de la sidebar (la comparten los enlaces y el botón "Cerrar sesión").
 * HU-017a §10.1: press en pointer-down, hover solo con puntero fino, 44 px en el menú táctil
 * (`density="touch"` en `SidebarContent`). El foco va hacia adentro para no recortarse en el rail.
 */
export const sidebarItemClass =
  "relative isolate flex h-9 w-full overflow-hidden items-center gap-2.5 rounded-full px-3 text-callout text-foreground press-sm transition-colors duration-hover hover:bg-black/[0.04] pressed:bg-black/[0.07] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring group-data-[density=touch]/nav:h-11 [&>svg]:size-[1.125rem] [&>svg]:text-muted-foreground";
