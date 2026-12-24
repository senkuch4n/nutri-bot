import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { formatPhone } from "@nutri-bot/core";
import { BlurredPhone } from "./blurred-phone";

function parts(label: string) {
  const html = renderToStaticMarkup(<BlurredPhone label={label} />);
  return { text: html.replace(/<[^>]+>/g, ""), blurred: /blur-\[4px\][^>]*>([^<]*)</.exec(html)?.[1] ?? null };
}

describe("BlurredPhone", () => {
  it("deja a la vista el prefijo y los últimos cuatro dígitos", () => {
    const label = formatPhone("5493515552345");
    expect(parts(label)).toEqual({ text: label, blurred: "351 555-" });
  });

  it("sin un prefijo reconocible desenfoca todo menos el final", () => {
    expect(parts("3515552345").blurred).toBe("351555");
  });

  it("si es demasiado corto lo muestra como está", () => {
    expect(parts("911")).toEqual({ text: "911", blurred: null });
  });
});
