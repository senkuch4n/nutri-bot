import "server-only";
// HU-032a-2 (SDD 8.3): la marca del consultorio para el lienzo y las miniaturas. Reusa
// loadDesignBranding (la misma fuente que el PDF) y deja afuera los bytes: la firma es un dato
// sensible y el lienzo solo dibuja un marcador; el logo lo sirve /api/professional/logo.
import type { TenantRef } from "@nutri-bot/db/domain";
import type { CanvasBranding } from "@/components/document-designer/canvas-blocks";
import { loadDesignBranding } from "./design-branding";

export async function loadCanvasBranding(t: TenantRef): Promise<CanvasBranding> {
  const b = await loadDesignBranding(t);
  return {
    professional: b.professional,
    accentColor: b.accentColor,
    footerText: b.footerText,
    hasLogo: b.logo !== null,
    hasSignature: b.signature !== null,
    timeZone: b.timeZone,
  };
}
