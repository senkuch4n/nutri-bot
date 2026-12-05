// HU-032a (SDD 7.8): del dato de dominio (getPlanPdfDesignInfo) al prop `design` de PlanPdfActions.
// Puro y sin zod en el cliente: lo llama el componente de servidor del plan.
import { planPdfDesignStatus } from "@nutri-bot/core/document-design";
import type { PlanPdfDesignView } from "./plan-pdf-design";

type PlanPdfDesignInfo = {
  last: { id: string; name: string; revision: number } | null;
  lastRevision: number | null;
  current: { id: string; name: string; revision: number } | null;
} | null;

export function planPdfDesignView(hasPdf: boolean, info: PlanPdfDesignInfo): PlanPdfDesignView {
  if (!info) return { current: null, lastName: null, status: "none" };
  return {
    current: info.current ? { name: info.current.name } : null,
    lastName: info.last?.name ?? null,
    status: planPdfDesignStatus(
      { hasPdf, designId: info.last?.id ?? null, revision: info.lastRevision },
      info.current ? { id: info.current.id, revision: info.current.revision } : null,
    ),
  };
}
