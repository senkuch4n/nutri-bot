// HU-032a (SDD 5.5): catálogo de bloques del editor, dónde se puede poner cada uno y sus props
// por defecto.
import type {
  DesignBlock,
  DesignBlockType,
  DesignZone,
  DocumentDesignV1,
} from "./contract";

export type BlockCatalogEntry = {
  type: DesignBlockType;
  label: string;
  /** Panel izquierdo: "Del plan" / "Contenido" / "Cabecera y pie". */
  group: "plan" | "content" | "headerFooter";
  zones: readonly DesignZone[];
  /** Nombre del ícono lucide (lo mapea web). */
  icon: string;
};

const ALL: readonly DesignZone[] = ["header", "body", "footer"];
const BODY: readonly DesignZone[] = ["body"];
const ZONES: readonly DesignZone[] = ["header", "footer"];

export const DESIGN_BLOCK_CATALOG: readonly BlockCatalogEntry[] = Object.freeze([
  { type: "planHeading", label: "Encabezado formal", group: "plan", zones: BODY, icon: "panel-top" },
  { type: "planTitle", label: "Título del plan", group: "plan", zones: BODY, icon: "heading" },
  { type: "patientName", label: "Datos de la paciente", group: "plan", zones: BODY, icon: "user-round" },
  { type: "patientData", label: "Peso, altura y macros", group: "plan", zones: BODY, icon: "clipboard-list" },
  { type: "issueDate", label: "Fecha de emisión", group: "plan", zones: BODY, icon: "calendar" },
  { type: "meals", label: "Comidas del plan", group: "plan", zones: BODY, icon: "utensils" },
  { type: "planSections", label: "Textos del plan", group: "plan", zones: BODY, icon: "file-text" },
  { type: "planNotes", label: "Notas del plan", group: "plan", zones: BODY, icon: "sticky-note" },
  { type: "signature", label: "Firma", group: "plan", zones: BODY, icon: "signature" },
  { type: "text", label: "Texto", group: "content", zones: ALL, icon: "type" },
  { type: "image", label: "Imagen", group: "content", zones: BODY, icon: "image" },
  { type: "divider", label: "Separador", group: "content", zones: BODY, icon: "minus" },
  { type: "spacer", label: "Espacio", group: "content", zones: BODY, icon: "move-vertical" },
  { type: "logo", label: "Logo del consultorio", group: "headerFooter", zones: ALL, icon: "badge" },
  { type: "professional", label: "Datos de la profesional", group: "headerFooter", zones: ALL, icon: "id-card" },
  { type: "footerText", label: "Texto del pie", group: "headerFooter", zones: ZONES, icon: "align-left" },
  { type: "pageNumber", label: "Número de página", group: "headerFooter", zones: ZONES, icon: "hash" },
] satisfies BlockCatalogEntry[]);

export function canPlaceBlock(type: DesignBlockType, zone: DesignZone): boolean {
  const entry = DESIGN_BLOCK_CATALOG.find((e) => e.type === type);
  return entry ? entry.zones.includes(zone) : false;
}

/**
 * Bloque con props por defecto (el id lo pone quien llama: crypto.randomUUID en el cliente).
 * `image` necesita el id de una imagen ya subida (`opts.assetId`): sin él, tira error.
 */
export function createBlock(type: DesignBlockType, id: string, opts?: { assetId?: string }): DesignBlock {
  switch (type) {
    case "logo":
      return { id, type, heightPt: 40, align: "left" };
    case "professional":
      return {
        id, type, showTitle: true, showLicense: true, layout: "stacked", sizePt: 10, weight: "medium",
        color: "text", align: "right", ifMissing: "hide",
      };
    case "footerText":
      return { id, type, sizePt: 8, color: "muted", align: "left" };
    case "pageNumber":
      return { id, type, format: "short", sizePt: 8, color: "muted", align: "right" };
    case "text":
      return {
        id, type, text: "Texto", sizePt: 10, weight: "regular", color: "text", align: "left", background: null,
        borderWidthPt: 0, borderColor: "accent", paddingPt: 0, marginTopPt: 8,
      };
    case "planTitle":
      return { id, type, sizePt: 18, weight: "bold", color: "text", align: "left", marginTopPt: 12 };
    case "planHeading":
      return { id, type, showLogo: true, showDate: true, marginTopPt: 0 };
    case "patientData":
      return { id, type, title: "Datos", showPatient: true, showMacros: true, marginTopPt: 18 };
    case "patientName":
      return { id, type, label: "Paciente:", sizePt: 10, color: "muted", align: "left", marginTopPt: 4 };
    case "issueDate":
      return { id, type, label: "Fecha:", format: "long", sizePt: 9, color: "muted", align: "left", marginTopPt: 4 };
    case "meals":
      return {
        id, type, showNotes: true, showQuantities: true, showTotals: true, mealTitleStyle: "bar",
        dayTitleStyle: "plain", layout: "cards", marginTopPt: 0,
      };
    case "planSections":
      return { id, type, mode: "all", titles: [], titleStyle: "plain", ifMissing: "hide", marginTopPt: 0 };
    case "planNotes":
      return { id, type, title: "Notas", ifMissing: "hide", marginTopPt: 0 };
    case "signature":
      return { id, type, align: "right", showLicense: true, ifMissing: "hide" };
    case "image": {
      if (!opts?.assetId) throw new Error("document_design:image_needs_asset");
      return { id, type, assetId: opts.assetId, widthPct: 50, align: "center", marginTopPt: 8 };
    }
    case "divider":
      return { id, type, thicknessPt: 0.5, color: "muted", marginVerticalPt: 12 };
    case "spacer":
      return { id, type, heightPt: 16 };
  }
}

/** "Nuevo diseño" en blanco: A4 vertical, cabecera y pie vacíos, sin bloques. */
export function blankPlanDesign(): DocumentDesignV1 {
  return {
    schemaVersion: 1,
    kind: "PLAN",
    page: { size: "A4", orientation: "portrait", marginsPt: { top: 44, right: 44, bottom: 44, left: 44 } },
    theme: { accent: "settings", fonts: { body: "inter", heading: "inter" }, baseSizePt: 10 },
    header: { repeat: "everyPage", background: "none", accentRule: false, blocks: [] },
    body: { blocks: [] },
    footer: { topRule: false, blocks: [] },
  };
}
