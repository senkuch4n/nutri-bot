import { CLASSIC_DESIGN_ID, DESIGN_TEXT, isFreeDesign, type DesignContent } from "@nutri-bot/core/document-design";

export type DesignState = "system" | "active" | "archived";

/** Para qué es: con los de planes salen los PDF de cada paciente; las fichas las llena la profesional. */
export type DesignGroup = "plans" | "sheets" | "archived";
export const designGroup = ({ state, free }: Pick<DesignView, "state" | "free">): DesignGroup => (state === "archived" ? "archived" : free ? "sheets" : "plans");

export interface DesignView {
  id: string;
  name: string;
  state: DesignState;
  /** Con este salen los PDF nuevos. */
  isDefault: boolean;
  /** Ficha o folleto (lienzo libre): no se usa para los planes. */
  free: boolean;
  /** Sin nada adentro; null si el contenido no se puede leer. */
  blank: boolean | null;
  /** "27 dic", para la lista. */
  edited: string | null;
  /** "27 dic 2026". */
  editedLong: string | null;
  /** Para la vista previa. null: el del sistema, o uno que no se puede leer. */
  content: DesignContent | null;
}

interface Saved {
  id: string;
  name: string;
  isDefault: boolean;
  updatedAt: Date;
  content: DesignContent | null;
}

export function isBlankDesign(content: DesignContent): boolean {
  if (isFreeDesign(content)) return content.pages.every(({ elements, background: { color, texture, assetId } }) => !elements.length && !assetId && texture === "none" && color === "#FFFFFF");
  const { header, body, footer } = content;
  return body.blocks.length === 0 && header.blocks.length === 0 && footer.blocks.length === 0 && !header.accentRule && !footer.topRule;
}

/** Los diseños en el orden de la lista: los de planes (los propios y el del sistema), las fichas y los archivados. */
export function toDesignViews({ active, archived, timeZone }: { active: readonly Saved[]; archived: readonly Saved[]; timeZone: string }): DesignView[] {
  const short = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "short", timeZone });
  const long = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeZone });
  const view = (state: DesignState) => ({ id, name, isDefault, updatedAt, content }: Saved): DesignView => ({
    id, name, state, content,
    isDefault: state === "active" && isDefault,
    free: !!content && isFreeDesign(content),
    blank: content && isBlankDesign(content),
    edited: short.format(updatedAt),
    editedLong: long.format(updatedAt),
  });
  const own = active.map(view("active"));
  return [
    ...own.filter(({ free }) => !free),
    {
      id: CLASSIC_DESIGN_ID, name: DESIGN_TEXT.classicName, state: "system", free: false, blank: false, edited: null, editedLong: null, content: null,
      isDefault: !own.some(({ isDefault }) => isDefault),
    },
    ...own.filter(({ free }) => free),
    ...archived.map(view("archived")),
  ];
}
