import { describe, expect, it } from "vitest";
import robots from "./robots";

describe("robots.txt", () => {
  it("deja indexar solo las páginas públicas y bloquea el resto", () => {
    const rules = robots().rules;
    expect(rules).toEqual({
      userAgent: "*",
      allow: ["/$", "/acerca", "/privacidad", "/login$"],
      disallow: "/",
    });
  });
});
