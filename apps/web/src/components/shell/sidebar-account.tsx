"use client";

import Link from "next/link";
import { useState, type MouseEvent, type ReactNode } from "react";
import { MessageCircle, Settings } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/primitives/popover";
import type { BotShellStatus } from "@/lib/shell";
import { setSettingsOrigin } from "@/lib/settings-route";
import { cn } from "@/lib/utils";
import { AccountAvatar } from "./account-avatar";
import { settingsItem, sidebarItemClass } from "./nav-config";
import { RailTooltip } from "./rail-tooltip";

export const botStatusMeta: Record<BotShellStatus, { label: string; dot: string }> = {
  connected: { label: "WhatsApp conectado", dot: "bg-success" },
  paused: { label: "Bot pausado", dot: "bg-warning" },
  disconnected: { label: "WhatsApp desconectado", dot: "bg-destructive" },
};

/**
 * Pie de la sidebar en una fila: la cuenta (abre un popover con el email, el estado del bot y "Cerrar sesión") y
 * Ajustes. Con WhatsApp desconectado, la segunda línea es el link para conectarlo. En el rail, Ajustes queda
 * arriba del avatar.
 * Popover y no menú: "Cerrar sesión" es un `<form>` con server action, y el menú lo desmontaría al elegirlo.
 */
export function SidebarAccount({
  collapsed,
  accountName,
  email,
  botStatus,
  account,
  settingsActive,
  onNavigate,
  markPending,
}: {
  collapsed: boolean;
  /** Quien inició sesión (no la profesional del consultorio). */
  accountName: string | null;
  email?: string | null;
  botStatus: BotShellStatus;
  /** Slot para "Cerrar sesión" (server component con su action inline). */
  account: ReactNode;
  settingsActive: boolean;
  onNavigate?: () => void;
  markPending: (href: string, e: MouseEvent) => void;
}) {
  const [open, setOpen] = useState(false);
  const status = botStatusMeta[botStatus];
  const name = accountName ?? "Mi cuenta";
  const disconnected = botStatus === "disconnected";

  return (
    <div className="panel-sidebar-account relative flex h-11 items-center gap-1">
      <Popover open={open} onOpenChange={setOpen}>
        <RailTooltip enabled={collapsed && !open} label={name}>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={`${accountName ? `Cuenta de ${accountName}` : name}. ${status.label}`}
              className="panel-sidebar-account-trigger flex h-11 min-w-0 flex-1 items-center gap-2.5 overflow-hidden rounded-[0.875rem] pl-0.5 text-left press-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
            >
              <span className="relative size-9 shrink-0">
                <AccountAvatar seed={email ?? name} className="size-9" />
                <span className={cn("absolute bottom-0 right-0 size-2.5 rounded-full ring-2 ring-background", status.dot)} aria-hidden />
              </span>
              <span className="panel-sidebar-detail panel-sidebar-account-text min-w-0 flex-1" aria-hidden="true">
                <span className="block truncate text-callout font-semibold">{name}</span>
                {/* Desconectado: el lugar lo ocupa el link de abajo (un link no puede ir dentro del botón). */}
                <span className={cn("block truncate text-footnote text-muted-foreground", disconnected && "invisible")}>{status.label}</span>
              </span>
            </button>
          </PopoverTrigger>
        </RailTooltip>
        <PopoverContent
          side="top"
          align="start"
          sideOffset={8}
          aria-label="Cuenta"
          className="group/nav w-64 rounded-2xl p-2"
          data-density="touch"
          // El foco va al popover: el primer control que elige Radix es "Cerrar sesión" (saltea los links) y un
          // segundo Enter cerraba la sesión.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement).focus();
          }}
        >
          {email && email !== name ? (
            <p className="truncate px-3 pb-2 pt-1.5 text-footnote text-muted-foreground" title={email}>
              {email}
            </p>
          ) : null}
          {/* Sin precarga: su respuesta reescribe la cookie de sesión y, si llega después de "Cerrar sesión", la
              deja abierta. */}
          <Link
            href="/ajustes/whatsapp"
            prefetch={false}
            className={sidebarItemClass}
            onClick={() => {
              setOpen(false);
              onNavigate?.();
            }}
          >
            <MessageCircle strokeWidth={1.75} aria-hidden />
            <span className="truncate">{status.label}</span>
            <span className={cn("ml-auto size-2 shrink-0 rounded-full", status.dot)} aria-hidden />
          </Link>
          {account}
        </PopoverContent>
      </Popover>
      {disconnected ? (
        <Link
          href="/ajustes/whatsapp"
          prefetch={false}
          aria-label="Conectar WhatsApp (está desconectado)"
          onClick={onNavigate}
          className="panel-sidebar-detail absolute bottom-0 left-12 whitespace-nowrap rounded-sm pb-1 text-footnote font-medium text-destructive hover:underline"
        >
          Conectar WhatsApp
        </Link>
      ) : null}
      <RailTooltip enabled label={settingsItem.label}>
        <Link
          href={settingsItem.href}
          aria-label={settingsItem.label}
          aria-current={settingsActive ? "page" : undefined}
          onClick={(e) => {
            setSettingsOrigin(e.currentTarget);
            markPending(settingsItem.href, e);
            onNavigate?.();
          }}
          className={cn(
            "panel-sidebar-settings flex size-10 shrink-0 items-center justify-center rounded-[0.875rem] text-muted-foreground press-sm transition-colors duration-hover hover:bg-black/[0.04] pressed:bg-black/[0.07] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring group-data-[density=touch]/nav:size-11",
            settingsActive && "bg-[var(--brand-soft)] text-[var(--brand)] hover:bg-[var(--brand-soft)]",
          )}
        >
          <Settings className={cn("size-[1.125rem]", settingsActive && "fill-[var(--brand-soft)]")} strokeWidth={1.75} aria-hidden />
        </Link>
      </RailTooltip>
    </div>
  );
}
