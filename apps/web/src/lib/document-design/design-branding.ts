import "server-only";
// HU-032a (D8, SDD 7.2): logo, color, pie, título, matrícula y firma salen de /ajustes al generar.
// La firma es un dato sensible: solo sale de acá hacia el PDF. No loguea nada.
import { isPdfDrawableImageMime } from "@nutri-bot/core";
import { getProfessionalPdfAssets, getTenantProfessional, type TenantRef } from "@nutri-bot/db/domain";
import type { PdfImage } from "@/lib/pdf-common";
import type { DesignBranding } from "./types";

/** Una imagen que react-pdf no dibuja (p. ej. un logo WEBP viejo) no se manda. */
function drawable(img: PdfImage | null): PdfImage | null {
  return img && isPdfDrawableImageMime(img.mimeType) ? img : null;
}

export async function loadDesignBranding(t: TenantRef): Promise<DesignBranding> {
  const [a, pro] = await Promise.all([getProfessionalPdfAssets(t), getTenantProfessional(t.tenantId)]);
  return {
    professional: { title: a.title, name: a.name, licenseNumber: a.licenseNumber },
    logo: drawable(a.logo),
    signature: drawable(a.signature),
    accentColor: a.pdfAccentColor,
    footerText: a.pdfFooterText,
    timeZone: pro.timezone,
  };
}
