import { describe, expect, it } from "vitest";
import { buildLinks, DEFAULT_APP_URL, formatPesos, MONTHLY_PRICE_ARS, monthlyPrice, site } from "./site.ts";

describe("precio", () => {
  it("se escribe con punto de miles y el signo pegado", () => {
    expect(MONTHLY_PRICE_ARS).toBe(60000);
    expect(monthlyPrice).toBe("$60.000");
    expect(site.description).toContain("$60.000 por mes");
  });

  it.each([
    [900, "$900"],
    [25000, "$25.000"],
    [1250000, "$1.250.000"],
  ])("formatea %i", (amount, text) => {
    expect(formatPesos(amount)).toBe(text);
  });
});

describe("links", () => {
  it("salen de la URL de la app", () => {
    expect(buildLinks("https://app.ejemplo.com")).toEqual({
      signUp: "https://app.ejemplo.com/login",
      logIn: "https://app.ejemplo.com/login",
      privacy: "https://app.ejemplo.com/privacidad",
    });
  });

  it("no duplican la barra final", () => {
    expect(buildLinks("https://app.ejemplo.com/").logIn).toBe("https://app.ejemplo.com/login");
  });

  it("sin variable, o con la variable vacía, usan la app publicada", () => {
    expect(DEFAULT_APP_URL).toBe("https://numa.arzium.com.ar");
    for (const missing of [undefined, ""]) {
      expect(buildLinks(missing).privacy).toBe("https://numa.arzium.com.ar/privacidad");
    }
  });

  it("rechazan una URL que no es web", () => {
    expect(() => buildLinks("numa.arzium.com.ar")).toThrow("PUBLIC_APP_URL");
    expect(() => buildLinks("javascript:alert(1)")).toThrow("PUBLIC_APP_URL");
  });
});
