import { describe, expect, it } from "vitest";
import { avatarVars } from "./account-avatar";

describe("avatarVars", () => {
  it("es estable para la misma cuenta, sin importar mayúsculas ni espacios", () => {
    expect(avatarVars(" Ana@Example.test ")).toEqual(avatarVars("ana@example.test"));
  });

  it("cambia entre cuentas", () => {
    expect(avatarVars("ana@example.test")).not.toEqual(avatarVars("eva@example.test"));
  });

  it("funciona sin semilla", () => {
    expect(Object.values(avatarVars("")).join()).not.toContain("NaN");
  });
});
