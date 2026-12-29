import type { ReactNode } from "react";
import { listTemplatesWithMeals } from "@nutri-bot/db/domain";
import { requirePageContext } from "@/lib/tenant-context";
import { TemplatesView } from "../templates-view";
import { toMenuView } from "../to-menu-view";

export const dynamic = "force-dynamic";

/** La lista queda montada mientras se lee o se edita un menú: es la misma pantalla en /plantillas y en /plantillas/<id>. */
export default async function MenusLayout({ children }: { children: ReactNode }) {
  const access = await requirePageContext();
  const templates = await listTemplatesWithMeals(access.tenantId);
  return <TemplatesView menus={templates.map(toMenuView)}>{children}</TemplatesView>;
}
