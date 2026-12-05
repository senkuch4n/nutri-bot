import "server-only";
// HU-032a (D8, SDD 7.2): logo, color, pie, título, matrícula y firma salen de /ajustes al generar.
// La firma es un dato sensible: solo sale de acá hacia el PDF. No loguea nada.
import { isPdfDrawableImageMime, type AccessGrant } from "@nutri-bot/core";
import { getProfessionalPdfAssets, getTenantProfessional, type TenantRef } from "@nutri-bot/db/domain";
import type { PdfImage } from "@/lib/pdf-common";
import type { DesignBranding } from "./types";

/** Una imagen que react-pdf no dibuja (p. ej. un logo WEBP viejo) no se manda. */
function drawable(img: PdfImage | null): PdfImage | null {
  return img && isPdfDrawableImageMime(img.mimeType) ? img : null;
}

/** 025d (Q5): con un contexto de soporte el documento sale sin la imagen de la firma (C2), igual que
 *  loadProfessionalPdfBranding; título, nombre y matrícula se mantienen. */
export async function loadDesignBranding(t: TenantRef & { access?: AccessGrant }): Promise<DesignBranding> {
  const [a, pro] = await Promise.all([getProfessionalPdfAssets(t), getTenantProfessional(t.tenantId)]);
  return {
    professional: { title: a.title, name: a.name, licenseNumber: a.licenseNumber },
    logo: drawable(a.logo),
    signature: t.access?.kind === "support" ? null : drawable(a.signature),
    accentColor: a.pdfAccentColor,
    footerText: a.pdfFooterText,
    timeZone: pro.timezone,
  };
}
