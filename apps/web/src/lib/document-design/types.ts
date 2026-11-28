// HU-032a (SDD 7.2): entradas del renderer de diseños. Solo tipos: los importan el renderer
// (servidor), la muestra (sample-plan.ts) y, en 032a-2, el lienzo del editor (cliente).
import type { PdfImage } from "@/lib/pdf-common";
import type { PlanPdfInput } from "@/lib/plan-pdf";

export type DesignBranding = {
  professional: { title: string | null; name: string; licenseNumber: string | null };
  /** Solo PNG/JPG (isPdfDrawableImageMime). */
  logo: PdfImage | null;
  /** Dato sensible: solo hacia el PDF. */
  signature: PdfImage | null;
  /** /ajustes */
  accentColor: string | null;
  /** /ajustes */
  footerText: string | null;
  /** Professional.timezone */
  timeZone: string;
};

export type DesignedPlanPdfInput = Omit<PlanPdfInput, "professionalName" | "logo" | "accentColor" | "footerText"> & {
  issuedAt: Date;
};

export type DesignAssets = Map<string, { data: Buffer; mimeType: string; width: number; height: number }>;
