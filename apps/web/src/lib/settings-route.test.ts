import { describe, expect, it } from "vitest";
import { isSettingsModalPath } from "./settings-route";

describe("isSettingsModalPath", () => {
  it.each(["/ajustes", "/ajustes/whatsapp"])("%s se ve en el modal", (path) => {
    expect(isSettingsModalPath(path)).toBe(true);
  });

  it.each(["/", "/resumen", "/servicios", "/ajustes/suscripcion"])("%s lo cierra", (path) => {
    expect(isSettingsModalPath(path)).toBe(false);
  });
});
