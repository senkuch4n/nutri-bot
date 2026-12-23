import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const path = vi.hoisted(() => ({ value: "/turnos" }));
vi.mock("next/navigation", () => ({ usePathname: () => path.value }));

import { TooltipProvider } from "@/components/primitives/tooltip";
import type { BotShellStatus } from "@/lib/shell";
import { initials, navGroups } from "./nav-config";
import { SidebarContent } from "./sidebar-content";

function render(props: { botStatus?: BotShellStatus; collapsed?: boolean; name?: string | null } = {}) {
  return renderToStaticMarkup(
    <TooltipProvider>
      <SidebarContent
        collapsed={props.collapsed}
        professionalName={props.name === undefined ? "Ana Pérez" : props.name}
        email="ana@example.test"
        botStatus={props.botStatus ?? "connected"}
        account={null}
        badges={{ pendingInquiries: 3 }}
      />
    </TooltipProvider>,
  );
}
const links = (html: string, href: string) => html.match(new RegExp(`<a [^>]*href="${href}"[^>]*>|<a [^>]*href="${href}"`, "g")) ?? [];

describe("SidebarContent", () => {
  beforeEach(() => {
    path.value = "/turnos";
  });

  it("conserva las 13 secciones del panel, una sola vez cada una", () => {
    const hrefs = navGroups.flatMap((g) => g.items.map((i) => i.href)).sort();
    expect(hrefs).toEqual([
      "/", "/alimentos", "/asistente", "/avisos", "/disponibilidad", "/mensajes", "/pacientes",
      "/pagos", "/plantillas", "/recetas", "/resumen", "/servicios", "/turnos",
    ]);
  });

  it("marca solo la sección actual y anuncia los mensajes pendientes", () => {
    const html = render();
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(links(html, "/turnos")[0]).toContain('aria-current="page"');
    expect(html).toContain('aria-label="Mensajes (3 pendientes)"');
  });

  it.each([false, true])("Ajustes está una sola vez y se marca activo (colapsada: %s)", (collapsed) => {
    path.value = "/ajustes/whatsapp";
    const settings = links(render({ collapsed }), "/ajustes");
    expect(settings).toHaveLength(1);
    expect(settings[0]).toContain('aria-label="Ajustes"');
    expect(settings[0]).toContain('aria-current="page"');
  });

  it("avisa solo cuando WhatsApp está desconectado; el estado siempre está en la cuenta", () => {
    expect(render({ botStatus: "disconnected" })).toContain("Conectar WhatsApp (está desconectado)");
    expect(render({ botStatus: "connected" })).not.toContain("Conectar WhatsApp");
    const paused = render({ botStatus: "paused" });
    expect(paused).not.toContain("Conectar WhatsApp");
    expect(paused).toContain('aria-label="Cuenta de Ana Pérez. Bot pausado"');
  });

  it("sin nombre cargado, la cuenta sigue usable", () => {
    expect(render({ name: null })).toContain('aria-label="Mi cuenta. WhatsApp conectado"');
  });
});

describe("initials", () => {
  it.each([
    ["Ana María Pérez", "AP"],
    ["  ángela  ", "Á"],
    ["", ""],
    [null, ""],
  ])("%j → %j", (name, expected) => expect(initials(name)).toBe(expected));
});
