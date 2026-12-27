import { listTemplatesWithMeals } from "@nutri-bot/db/domain";
import { requirePageContext } from "@/lib/tenant-context";
import { MENU_PARAM } from "./library";
import { TemplatesView } from "./templates-view";
import { toMenuView } from "./to-menu-view";

export const dynamic = "force-dynamic";

export default async function PlantillasPage({ searchParams }: { searchParams?: Promise<{ [key: string]: string | string[] | undefined }> } = {}) {
  const access = await requirePageContext();
  const [templates, query] = await Promise.all([listTemplatesWithMeals(access.tenantId), searchParams]);
  const menu = query?.[MENU_PARAM];
  return <TemplatesView menus={templates.map(toMenuView)} initialMenu={typeof menu === "string" ? menu : null} />;
}
