// HU-032a (SDD 5.6): helpers puros de los diseños. Los usan los dos renderers (HTML y react-pdf),
// el dominio y la página del plan.
import { professionalDisplayName } from "../professional-identity";
import { DOCUMENT_DESIGN_LIMITS, type DesignColor, type DocumentDesignV1, type FooterTextBlock, type IfMissing, type PlanSectionsBlock, type ProfessionalBlock } from "./contract";
import { DESIGN_TEXT } from "./text";

/** Dato faltante (null, "" o espacios) → null ("hide") o "No disponible". Nunca "0". */
export function resolveMissingText(value: string | null | undefined, ifMissing: IfMissing): string | null {
  const v = value?.trim() ?? "";
  if (v !== "") return v;
  return ifMissing === "showUnavailable" ? DESIGN_TEXT.notAvailable : null;
}

/** Líneas del bloque "Datos de la profesional". inline: una sola línea "Lic. X · M.P. 1"; stacked: dos. */
export function professionalBlockLines(
  p: { title: string | null; name: string; licenseNumber: string | null },
  b: Pick<ProfessionalBlock, "showTitle" | "showLicense" | "layout" | "ifMissing">,
): string[] {
  const name = b.showTitle ? professionalDisplayName(p) : p.name.trim();
  const license = b.showLicense ? resolveMissingText(p.licenseNumber, b.ifMissing) : null;
  const lines = [name, license].filter((s): s is string => s !== null && s !== "");
  return b.layout === "inline" ? (lines.length ? [lines.join(" · ")] : []) : lines;
}

/** Pie de la hoja: el texto de Ajustes o, si no hay, la fecha o quién lo firma (`whenEmpty`). */
export function footerTextLine(
  b: Pick<FooterTextBlock, "whenEmpty">,
  data: { footerText: string | null; professional: { title: string | null; name: string; licenseNumber: string | null }; issuedAt: Date; timeZone: string },
): string {
  const own = data.footerText?.trim();
  if (own) return own;
  if (b.whenEmpty === "professional") {
    return professionalBlockLines(data.professional, { showTitle: true, showLicense: true, layout: "stacked", ifMissing: "hide" }).join(", ");
  }
  return `Generado el ${formatIssueDate(data.issuedAt, "short", data.timeZone)}`;
}

/** "1 / 3" | "Página 1 de 3" | "1 de 3". */
export function pageNumberText(n: number, total: number, format: "short" | "long" | "of"): string {
  if (format === "of") return `${n} de ${total}`;
  return format === "short" ? `${n} / ${total}` : `Página ${n} de ${total}`;
}

/** es-AR en la zona de la profesional: "27/11/2026" | "27 de noviembre de 2026". */
export function formatIssueDate(date: Date, format: "short" | "long", timeZone: string): string {
  const opts: Intl.DateTimeFormatOptions =
    format === "short"
      ? { day: "2-digit", month: "2-digit", year: "numeric", timeZone }
      : { day: "numeric", month: "long", year: "numeric", timeZone };
  return new Intl.DateTimeFormat("es-AR", opts).format(date);
}

function normalizeTitle(s: string): string {
  return s.trim().toLocaleLowerCase("es");
}

/** "all": todas; "selected": las que coinciden (trim, sin distinguir mayúsculas), en el orden del plan. */
export function selectPlanSections<T extends { title: string }>(
  sections: readonly T[],
  b: Pick<PlanSectionsBlock, "mode" | "titles">,
): T[] {
  if (b.mode === "all") return [...sections];
  const wanted = new Set(b.titles.map(normalizeTitle));
  return sections.filter((s) => wanted.has(normalizeTitle(s.title)));
}

/** Ids de imágenes del diseño: únicos, en orden de aparición (cabecera, cuerpo, pie). */
export function collectDesignAssetIds(doc: DocumentDesignV1): string[] {
  const ids: string[] = [];
  for (const b of [...doc.header.blocks, ...doc.body.blocks, ...doc.footer.blocks]) {
    if (b.type === "image" && !ids.includes(b.assetId)) ids.push(b.assetId);
  }
  return ids;
}

/** "X (copia)", "X (copia 2)"…; recorta X para no pasar de 80 caracteres. */
export function copyDesignName(name: string, existing: readonly string[]): string {
  const base = name.trim();
  const taken = new Set(existing.map((s) => s.trim()));
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? " (copia)" : ` (copia ${n})`;
    const room = DOCUMENT_DESIGN_LIMITS.nameMax - suffix.length;
    const candidate = `${base.slice(0, room).trimEnd()}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** Estado del último PDF del plan frente al predeterminado actual (Q3: renombrar también cuenta). */
export function planPdfDesignStatus(
  last: { hasPdf: boolean; designId: string | null; revision: number | null },
  current: { id: string; revision: number } | null,
): "none" | "upToDate" | "designChanged" {
  if (!last.hasPdf) return "none";
  if (last.designId === null && current === null) return "upToDate";
  if (current && last.designId === current.id && last.revision === current.revision) return "upToDate";
  return "designChanged";
}

/** Color final (hex) de un token del tema o de un hex propio. */
export function resolveDesignColor(
  c: DesignColor,
  accentHex: string,
  palette: { text: string; muted: string; subtle: string },
): string {
  switch (c) {
    case "text":
      return palette.text;
    case "muted":
      return palette.muted;
    case "subtle":
      return palette.subtle;
    case "accent":
      return accentHex;
    case "white":
      return "#FFFFFF";
    default:
      return c;
  }
}
