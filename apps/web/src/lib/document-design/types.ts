// HU-032a (SDD 7.2): entradas del renderer de diseños. Solo tipos: los importan el renderer
// (servidor), la muestra (sample-plan.ts) y, en 032a-2, el lienzo del editor (cliente).
import type { PdfImage } from "@/lib/pdf-common";
import type { MealView } from "@/components/meals-editor";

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

/** Lo último cargado en la ficha al generar. `null` = no está, y no aparece. */
export type PlanPatientData = {
  ageYears: number | null;
  weightKg: number | null;
  heightCm: number | null;
  nextAppointment: Date | null;
};

export type DesignedPlanPdfInput = {
  planTitle: string;
  planNotes: string | null;
  patientName: string;
  patientData?: PlanPatientData;
  meals: MealView[];
  /** Textos del plan, en orden (HU-020). */
  sections?: { title: string; body: string }[];
  issuedAt: Date;
};

export type DesignAssets = Map<string, { data: Buffer; mimeType: string; width: number; height: number }>;
