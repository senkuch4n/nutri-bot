"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Unplug } from "lucide-react";
import type { BotShellStatus } from "@/lib/shell";
import { cn } from "@/lib/utils";
import { isActive, navGroups, settingsItem, sidebarItemClass, type NavBadges, type NavItem } from "./nav-config";
import { RailTooltip } from "./rail-tooltip";
import { SidebarAccount, botStatusMeta } from "./sidebar-account";
import { useOptimisticPath } from "./use-optimistic-path";

function SidebarLink({
  item,
  collapsed,
  active,
  count,
  onNavigate,
  markPending,
}: {
  item: NavItem;
  collapsed: boolean;
  active: boolean;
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
        // Activo: pastilla en tinta, como las pestañas de las páginas; suma peso (no solo color; S2). Es el fondo
        // del propio link, sin deslizarse: con texto blanco, una pastilla que llega después lo deja ilegible.
        className={cn(
          sidebarItemClass,
          active &&
            "bg-foreground font-medium text-background transition-none hover:bg-foreground pressed:bg-foreground [&>svg]:text-background",
        )}
      >
        <Icon className="size-4 shrink-0" strokeWidth={active ? 2 : 1.75} aria-hidden />
        {hasCount ? (
          <>
            <span className="panel-sidebar-label flex min-w-0 flex-1 items-center gap-2" aria-hidden="true">
              <span className="truncate">{item.label}</span>
              {/* Q3: tinta, no rojo (el rojo queda para error/destructivo). */}
              <span
                className={cn(
                  "ml-auto min-w-5 shrink-0 rounded-full px-1.5 text-center text-caption font-semibold leading-5 tabular-nums",
                  active ? "bg-background text-foreground" : "bg-foreground text-background",
                )}
              >
                {(count ?? 0) > 99 ? "99+" : count}
              </span>
            </span>
            {collapsed ? (
              <span
                className={cn(
                  "panel-sidebar-rail-dot absolute left-[1.625rem] top-1.5 size-2 rounded-full ring-2",
                  active ? "bg-background ring-foreground" : "bg-foreground ring-[#f6f5f8]",
                )}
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
 * Navegación agrupada + pie (Ajustes, aviso si WhatsApp está desconectado y tarjeta de la cuenta). La usan la sidebar de
 * escritorio (colapsable) y el Sheet del menú en pantallas chicas (siempre expandida, `density="touch"`).
 */
export function SidebarContent({
  collapsed = false,
  professionalName,
  email,
  botStatus,
  account,
  badges,
  onNavigate,
  density = "default",
}: {
  collapsed?: boolean;
  professionalName: string | null;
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

  return (
    <>
      {/* El overflow-y-auto cubre las alturas chicas (notebook 1366×768 con el navegador abierto). */}
      <nav aria-label="Principal" data-density={density} className="group/nav flex-1 overflow-y-auto overflow-x-hidden px-2 pb-2 pt-1">
        {navGroups.map((group) => (
          <div key={group.label ?? "principal"}>
            {group.label ? (
              <p
                className="panel-sidebar-detail whitespace-nowrap px-3 pb-1 pt-3.5 text-subheadline font-medium text-muted-foreground"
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
                    count={item.badge ? badges?.[item.badge] : undefined}
                    onNavigate={onNavigate}
                    markPending={markPending}
                  />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div data-density={density} className="panel-sidebar-footer group/nav mt-auto space-y-1 p-2">
        {/* Siempre en el mismo lugar: si cambiara entre la lista y la tarjeta, colapsar movería todo el pie. */}
        <SidebarLink
          item={settingsItem}
          collapsed={collapsed}
          active={isActive(pathname, settingsItem.href)}
          onNavigate={onNavigate}
          markPending={markPending}
        />
        {botStatus === "disconnected" ? (
          <RailTooltip enabled={collapsed} label={botStatusMeta.disconnected.label}>
            <Link
              href="/ajustes/whatsapp"
              aria-label="Conectar WhatsApp (está desconectado)"
              onClick={onNavigate}
              className={cn(
                sidebarItemClass,
                "bg-destructive-muted font-medium text-destructive hover:bg-destructive-muted-hover pressed:bg-destructive-muted-pressed [&>svg]:text-destructive",
              )}
            >
              <Unplug className="shrink-0" strokeWidth={1.75} aria-hidden />
              <span className="panel-sidebar-label truncate" aria-hidden="true">Conectar WhatsApp</span>
            </Link>
          </RailTooltip>
        ) : null}
        <SidebarAccount
          collapsed={collapsed}
          professionalName={professionalName}
          email={email}
          botStatus={botStatus}
          account={account}
          onNavigate={onNavigate}
        />
      </div>
    </>
  );
}
