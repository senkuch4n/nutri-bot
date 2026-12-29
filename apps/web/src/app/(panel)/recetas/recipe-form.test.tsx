import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("./actions", () => ({}));
vi.mock("@/components/confirm", () => ({ useConfirm: () => async () => true }));

import { RecipeForm } from "./recipe-form";

const render = (dialog: boolean) => renderToStaticMarkup(<RecipeForm recipe={null} foods={[]} usage={{ plans: 0, templates: 0 }} dialog={dialog} />);
/** Los campos con nombre propio. Los de cada ingrediente aparecen al sumarlo: en el modal se empieza sin ninguno. */
const fields = (html: string) =>
  [...html.matchAll(/<(?:input|textarea|button|summary)[^>]* id="(recipe-[^"]+)"/g)].map((m) => m[1]).sort();
/** Lo que se puede elegir (tipo, momentos y etiquetas), con lo que ya está marcado. */
const options = (html: string) => [...html.matchAll(/<button[^>]*data-state="(?:on|off)"[^>]*>([^<]+)</g)].map((m) => m[1]);

describe("el alta en el modal", () => {
  it("tiene los mismos campos y las mismas opciones que la página", () => {
    const [page, modal] = [render(false), render(true)];
    // El primer ingrediente se suma desde la tarjeta; los demás, desde el lado blanco.
    expect(fields(modal)).toEqual([...fields(page), "recipe-first-ingredient"].sort());
    expect(fields(page)).toHaveLength(9);
    expect(options(modal)).toEqual(options(page));
    expect(options(modal).length).toBeGreaterThan(10);
  });

  it("cada campo tiene nombre para quien no lo ve", () => {
    const html = render(true);
    for (const [tag, attrs = ""] of html.matchAll(/<(?:input|textarea)([^>]*)>/g)) {
      const id = / id="([^"]+)"/.exec(attrs)?.[1];
      expect(/aria-label(?:ledby)?="[^"]+"/.test(attrs) || html.includes(`for="${id}"`), tag).toBe(true);
    }
  });

  it("empieza con dos preguntas y sin avisos: nadie se equivocó todavía", () => {
    const html = render(true);
    expect(html).toContain('placeholder="¿Cómo se llama?"');
    expect(html).toContain('placeholder="Sumá el primer ingrediente"');
    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain("aria-invalid");
    // Lo demás ya está armado detrás, pero no se lo puede recorrer.
    expect(html).toMatch(/<div[^>]* inert=""[^>]*>(?:(?!<\/form>)[\s\S])*id="recipe-add-ingredient"/);
  });

  it("no repite el encabezado de la página", () => {
    expect(render(false)).toContain("<h1");
    expect(render(true)).not.toMatch(/<h1/);
    expect(render(true)).toMatch(/type="submit"[^>]*>Guardar/);
  });
});
