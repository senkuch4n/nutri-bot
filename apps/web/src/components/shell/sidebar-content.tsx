"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { m } from "motion/react";
import { springs } from "@/lib/motion";
import type { BotShellStatus } from "@/lib/shell";
import { cn } from "@/lib/utils";
import { isActive, navGroups, settingsItem, sidebarItemClass, type NavBadges, type NavItem } from "./nav-config";
import { RailTooltip } from "./rail-tooltip";
import { SidebarAccount } from "./sidebar-account";
import { useOverflowEdges } from "./use-overflow-edges";
import { useOptimisticPath } from "./use-optimistic-path";

const lensClass = "bg-[var(--brand-soft)] more-contrast:outline more-contrast:outline-1 more-contrast:-outline-offset-1 more-contrast:outline-[var(--brand)]";

function SidebarLink({
  item,
  collapsed,
  active,
  ownLens,
  count,
  onNavigate,
  markPending,
}: {
  item: NavItem;
  collapsed: boolean;
  active: boolean;
  /** Pinta la selección en el propio link: hasta que se mide la lista (HTML del servidor). */
  ownLens: boolean;
  /** HU-011: contador (p. ej. mensajes pendientes). 0 o undefined → no se muestra. */
  count?: number;
  onNavigate?: () => void;
  markPending: (href: string, e: React.MouseEvent) => void;
}) {
  const Icon = item.icon;
  const hasCount = typeof count === "number" && count > 0;
  // El número va en el nombre accesible del link, con contexto ("3 pendientes"); el pill es visual.
  const accessibleLabel = hasCount ? `${item.label} (${count} pendientes)` : item.label;
  return (
    <RailTooltip enabled={collapsed} label={item.label}>
      <Link
        href={item.href}
        onClick={(e) => {
          markPending(item.href, e);
          onNavigate?.();
        }}
        aria-current={active ? "page" : undefined}
        aria-label={accessibleLabel}
        // Activo: el fondo verde lo pone la lente que se desliza; acá suman peso e ícono (no solo color; S2).
        className={cn(
          sidebarItemClass,
          active
            ? "font-semibold text-[var(--brand)] hover:bg-transparent [&>svg]:fill-[var(--brand-soft)] [&>svg]:text-[var(--brand)]"
            : "font-medium text-muted-foreground hover:text-foreground hover:[&>svg]:text-foreground",
          active && ownLens && lensClass,
        )}
      >
        <Icon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
        {hasCount ? (
          <>
            <span className="panel-sidebar-label flex min-w-0 flex-1 items-center gap-2" aria-hidden="true">
              <span className="truncate">{item.label}</span>
              {/* Q3: acento, no rojo (el rojo queda para error/destructivo). */}
              <span
                className={cn(
                  "ml-auto min-w-5 shrink-0 rounded-full px-1.5 text-center text-caption font-semibold leading-5 tabular-nums text-[var(--brand)]",
                  active ? "bg-background" : "bg-[var(--brand-soft)]",
                )}
              >
                {(count ?? 0) > 99 ? "99+" : count}
              </span>
            </span>
            {collapsed ? (
              <span
                className="panel-sidebar-rail-dot absolute left-[1.625rem] top-1.5 size-2 rounded-full bg-[var(--brand)] ring-2 ring-background"
                aria-hidden="true"
              />
            ) : null}
          </>
        ) : (
          <span className="panel-sidebar-label truncate" aria-hidden="true">{item.label}</span>
        )}
      </Link>
    </RailTooltip>
  );
}

/**
 * Navegación agrupada + pie (cuenta, estado de WhatsApp y Ajustes). La usan la sidebar de
 * escritorio (colapsable) y el Sheet del menú en pantallas chicas (siempre expandida, `density="touch"`).
 */
export function SidebarContent({
  collapsed = false,
  accountName,
  email,
  botStatus,
  account,
  badges,
  onNavigate,
  density = "default",
}: {
  collapsed?: boolean;
  accountName: string | null;
  email?: string | null;
  botStatus: BotShellStatus;
  /** Slot para el botón "Cerrar sesión" (server component con su action inline). */
  account: ReactNode;
  /** HU-011: contadores por ítem (ver `NavItem.badge`). */
  badges?: NavBadges;
  onNavigate?: () => void;
  /** `touch`: ítems de 44 px (menú del celular). */
  density?: "default" | "touch";
}) {
  const { pathname, markPending } = useOptimisticPath();
  const nav = useRef<HTMLElement>(null);
  useOverflowEdges(nav);
  const list = useRef<HTMLDivElement>(null);
  const [lens, setLens] = useState<{ y: number; height: number } | null>(null);
  const inList = navGroups.some((group) => group.items.some((item) => isActive(pathname, item.href)));

  // La lente es un solo elemento que va hasta el ítem activo. Se vuelve a medir si cambia el tamaño del texto.
  useLayoutEffect(() => {
    const root = list.current;
    if (!root) return;
    const measure = () => {
      const el = root.querySelector<HTMLElement>('[aria-current="page"]');
      if (!el) return;
      const next = { y: el.offsetTop, height: el.offsetHeight };
      setLens((prev) => (prev?.y === next.y && prev.height === next.height ? prev : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [pathname]);

  return (
    <>
      {/* El overflow-y-auto cubre las alturas chicas (notebook 1366×768 con el navegador abierto). */}
      <nav ref={nav} aria-label="Principal" data-density={density} className="group/nav flex-1 overflow-y-auto overflow-x-hidden px-2 pb-2 pt-1">
        <div ref={list} className="relative">
          {lens ? (
            <m.div
              aria-hidden
              className={cn("pointer-events-none absolute inset-x-0 top-0 rounded-[0.875rem]", lensClass)}
              style={{ height: lens.height }}
              initial={false}
              animate={{ y: lens.y, opacity: inList ? 1 : 0 }}
              transition={springs.toggle}
            />
          ) : null}
          {navGroups.map((group) => (
            <div key={group.label ?? "principal"}>
              {group.label ? (
                <p
                  className="panel-sidebar-detail whitespace-nowrap px-3 pb-1 pt-3.5 text-footnote text-muted-foreground"
                  aria-hidden={collapsed}
                >
                  {group.label}
                </p>
              ) : null}
              <ul className="space-y-0.5">
                {group.items.map((item) => (
                  <li key={item.href}>
                    <SidebarLink
                      item={item}
                      collapsed={collapsed}
                      active={isActive(pathname, item.href)}
                      ownLens={!lens}
                      count={item.badge ? badges?.[item.badge] : undefined}
                      onNavigate={onNavigate}
                      markPending={markPending}
                    />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </nav>

      <div data-density={density} className="panel-sidebar-footer group/nav mt-auto p-2">
        <SidebarAccount
          collapsed={collapsed}
          accountName={accountName}
          email={email}
          botStatus={botStatus}
          account={account}
          settingsActive={isActive(pathname, settingsItem.href)}
          onNavigate={onNavigate}
          markPending={markPending}
        />
      </div>
    </>
  );
}
