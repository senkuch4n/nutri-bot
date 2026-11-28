// HU-032a: utilidades de los tests del renderer de diseños (sin datos reales).
import { isValidElement, type ReactNode } from "react";
import type { DesignBranding, DesignedPlanPdfInput } from "./types";
import { SAMPLE_PLAN_INPUT } from "./sample-plan";

/** Textos del árbol en orden, expandiendo los componentes función (como plan-pdf.test.tsx). */
export function texts(node: ReactNode): string[] {
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node === "string" || typeof node === "number") return [String(node)];
  if (Array.isArray(node)) return node.flatMap(texts);
  if (!isValidElement(node)) return [];
  const props = node.props as { children?: ReactNode };
  if (typeof node.type === "function") return texts((node.type as (p: unknown) => ReactNode)(props));
  const children = texts(props.children);
  return node.type === "TEXT" ? [children.join("")] : children;
}

export const BRANDING: DesignBranding = {
  professional: { title: "Lic.", name: "Laura Gómez", licenseNumber: "M.N. 00000" },
  logo: null,
  signature: null,
  accentColor: "#477863",
  footerText: null,
  timeZone: "America/Argentina/Buenos_Aires",
};

/** 27/11/2026 23:30 en Buenos Aires. */
export const ISSUED_AT = new Date("2026-11-28T02:30:00Z");

export const SAMPLE_INPUT: DesignedPlanPdfInput = { ...SAMPLE_PLAN_INPUT, issuedAt: ISSUED_AT };
