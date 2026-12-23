"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { MessageCircle, UserRound } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/primitives/popover";
import type { BotShellStatus } from "@/lib/shell";
import { cn } from "@/lib/utils";
import { initials, sidebarItemClass } from "./nav-config";
import { RailTooltip } from "./rail-tooltip";

export const botStatusMeta: Record<BotShellStatus, { label: string; dot: string }> = {
  connected: { label: "WhatsApp conectado", dot: "bg-success" },
  paused: { label: "Bot pausado", dot: "bg-warning" },
  disconnected: { label: "WhatsApp desconectado", dot: "bg-destructive" },
};

/**
 * Tarjeta de la cuenta (pie de la sidebar): abre un popover con el email, el estado del bot y "Cerrar
 * sesión". En el rail queda solo el avatar.
 * Popover y no menú: "Cerrar sesión" es un `<form>` con server action, y el menú lo desmontaría al elegirlo.
 */
export function SidebarAccount({
  collapsed,
  professionalName,
  email,
  botStatus,
  account,
  onNavigate,
}: {
  collapsed: boolean;
  professionalName: string | null;
  email?: string | null;
  botStatus: BotShellStatus;
  /** Slot para "Cerrar sesión" (server component con su action inline). */
  account: ReactNode;
  onNavigate?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const status = botStatusMeta[botStatus];
  const name = professionalName ?? "Mi cuenta";
  // Desconectado ya tiene su aviso arriba de la tarjeta: acá no se repite.
  const detail = botStatus === "disconnected" && email ? email : status.label;
  const letters = initials(professionalName);

  return (
    <div className="panel-sidebar-account flex h-12 items-center overflow-hidden rounded-full bg-background p-1 shadow-[0_0_0_1px_rgb(0_0_0/0.05)]">
      <Popover open={open} onOpenChange={setOpen}>
        <RailTooltip enabled={collapsed && !open} label={name}>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={`${professionalName ? `Cuenta de ${professionalName}` : name}. ${status.label}`}
              className="panel-sidebar-account-trigger flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-full text-left press-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
            >
              <span className="relative flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-footnote font-semibold text-foreground">
                {letters || <UserRound className="size-[1.125rem]" strokeWidth={1.75} aria-hidden />}
                <span className={cn("absolute bottom-0 right-0 size-2.5 rounded-full ring-2 ring-background", status.dot)} aria-hidden />
              </span>
              <span className="panel-sidebar-detail panel-sidebar-account-text min-w-0 flex-1" aria-hidden="true">
                <span className="block truncate text-callout font-semibold">{name}</span>
                <span className="block truncate text-footnote text-muted-foreground">{detail}</span>
              </span>
            </button>
          </PopoverTrigger>
        </RailTooltip>
        <PopoverContent side="top" align="start" sideOffset={8} aria-label="Cuenta" className="group/nav w-60 rounded-2xl p-2" data-density="touch">
          {email ? (
            <p className="truncate px-3 pb-2 pt-1.5 text-footnote text-muted-foreground" title={email}>
              {email}
            </p>
          ) : null}
          <Link
            href="/ajustes/whatsapp"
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
    </div>
  );
}
