import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CLASSIC_DESIGN_ID, CLASSIC_PLAN_DESIGN, blankFreeDesign, blankPlanDesign, type DesignContent } from "@nutri-bot/core/document-design";

const address = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(address.search), useRouter: () => ({}) }));
vi.mock("@/components/confirm", () => ({ useConfirm: () => vi.fn() }));
vi.mock("@/components/more-actions-menu", () => ({ MoreActionsMenu: ({ label }: { label: string }) => <button>{label}</button> }));
vi.mock("./actions", () => ({}));

import { designGroup, isBlankDesign, toDesignViews } from "./design-view";
import { DesignsView } from "./designs-view";

const saved = (id: string, content: DesignContent | null, isDefault = false) => ({ id, name: `Diseño ${id}`, isDefault, updatedAt: new Date("2026-12-28T01:00:00Z"), content });
const ACTIVE = [saved("propio", CLASSIC_PLAN_DESIGN), saved("vacio", blankPlanDesign()), saved("roto", null)];
const views = (active = ACTIVE, archived = [saved("viejo", CLASSIC_PLAN_DESIGN)]) => toDesignViews({ active, archived, timeZone: "America/Argentina/Buenos_Aires" });
const render = (id?: string, designs = views()) => {
  address.search = id ? `diseno=${id}` : "";
  return renderToStaticMarkup(<DesignsView designs={designs} sheets={{ propio: "HOJA PROPIA", [CLASSIC_DESIGN_ID]: "HOJA CLÁSICA" }} />);
};
const reader = (html: string) => /<article[\s\S]*<\/article>/.exec(html)![0];
const title = (html: string) => /<h2[^>]*>([^<]*)<\/h2>/.exec(html)![1];

describe("toDesignViews", () => {
  it("separa los de planes, con el del sistema, de las fichas", () => {
    const mixed = views([saved("ficha", blankFreeDesign()), ...ACTIVE], [saved("ficha-vieja", blankFreeDesign())]);
    expect(mixed.map((design) => [design.id, designGroup(design)])).toEqual([
      ["propio", "plans"], ["vacio", "plans"], ["roto", "plans"], [CLASSIC_DESIGN_ID, "plans"], ["ficha", "sheets"], ["ficha-vieja", "archived"],
    ]);
  });
  it("sin fichas: los propios, el del sistema y los archivados", () => {
    expect(views().map(({ id, state }) => [id, state])).toEqual([
      ["propio", "active"], ["vacio", "active"], ["roto", "active"], [CLASSIC_DESIGN_ID, "system"], ["viejo", "archived"],
    ]);
  });
  it("sin uno predeterminado, los PDF salen con Clásico", () => {
    const defaults = (designs: ReturnType<typeof views>) => designs.filter(({ isDefault }) => isDefault).map(({ id }) => id);
    expect(defaults(views())).toEqual([CLASSIC_DESIGN_ID]);
    expect(defaults(views([saved("a", null), saved("b", CLASSIC_PLAN_DESIGN, true)]))).toEqual(["b"]);
  });
  it("la fecha es la del consultorio", () => {
    expect(views()[0]).toMatchObject({ edited: "27 dic", editedLong: "27 dic 2026" });
  });
  it("una hoja con una raya o un pie no está en blanco", () => {
    const blank = blankPlanDesign();
    expect(isBlankDesign(blank)).toBe(true);
    expect(isBlankDesign({ ...blank, footer: { ...blank.footer, topRule: true } })).toBe(false);
    expect(isBlankDesign({ ...blank, header: { ...blank.header, accentRule: true } })).toBe(false);
  });
});

describe("la pantalla", () => {
  it("la lista nombra cada grupo por para qué es, y solo si tiene algo", () => {
    const titles = (html: string) => [...html.matchAll(/<p role="presentation"[^>]*><span>([^<]*)</g)].map(([, name]) => name);
    expect(titles(render())).toEqual(["Planes de pacientes", "Archivados"]);
    expect(titles(render(undefined, views([saved("ficha", blankFreeDesign())])))).toEqual(["Planes de pacientes", "Fichas y folletos", "Archivados"]);
  });
  it("abre con el que se usa, y con el de la dirección si existe", () => {
    expect(title(render())).toBe("Clásico");
    expect(title(render("propio"))).toBe("Diseño propio");
    expect(title(render("borrado"))).toBe("Clásico");
  });
  it("Clásico se mira y se duplica, no se edita", () => {
    const html = reader(render());
    expect(html).toContain("HOJA CLÁSICA");
    expect(html).toContain(">Ver PDF<");
    expect(html).toContain(">Duplicar<");
    expect(html).not.toContain(">Editar<");
    expect(html).not.toContain("Más opciones");
  });
  it("uno propio se edita y se puede dejar como predeterminado", () => {
    const html = reader(render("propio"));
    expect(html).toMatch(/<a [^>]*href="\/plantillas\/disenos\/propio"[^>]*>Editar</);
    expect(html).toContain("Usar como predeterminado");
    expect(reader(render("propio", views([saved("propio", CLASSIC_PLAN_DESIGN, true)])))).not.toContain("Usar como predeterminado");
  });
  it("una hoja en blanco lo dice, y lo que sigue es diseñarla", () => {
    const html = reader(render("vacio"));
    expect(html).toContain("Esta hoja está en blanco");
    expect(html).toContain(">Diseñar<");
    expect(html).not.toContain(">Ver PDF<");
  });
  it("un lienzo libre se edita, pero no se usa para los planes", () => {
    const drawn = blankFreeDesign();
    drawn.pages[0]!.background.color = "#EDE5D8";
    drawn.pages.push({ ...drawn.pages[0]!, id: "pagina-2" });
    const html = reader(render("libre", views([saved("libre", drawn)])));
    expect(html).toContain("2 hojas. Editado el ");
    expect(html).toContain(">Ver PDF<");
    expect(html).not.toContain("Usar como predeterminado");
    expect(isBlankDesign(drawn)).toBe(false);
    expect(isBlankDesign(blankFreeDesign())).toBe(true);
  });
  it("uno que no se puede leer no ofrece editarlo ni verlo", () => {
    const html = reader(render("roto"));
    expect(html).toContain("El diseño tiene contenido no válido.");
    expect(html).not.toMatch(/>(Editar|Diseñar|Ver PDF)</);
  });
  it("uno archivado solo se mira o se restaura", () => {
    const html = reader(render("viejo"));
    expect(html).toContain(">Restaurar<");
    expect(html).not.toMatch(/>(Editar|Usar como predeterminado)</);
  });
});
