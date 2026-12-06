import { describe, expect, it, vi } from "vitest";

vi.mock("@whiskeysockets/baileys", () => ({
  fetchLatestBaileysVersion: vi.fn(),
  fetchLatestWaWebVersion: vi.fn(),
}));

import { resolveWaVersion } from "./wa-version";

describe("resolveWaVersion", () => {
  it("usa la versión de web.whatsapp.com cuando la obtiene", async () => {
    const baileys = vi.fn();
    const result = await resolveWaVersion(async () => ({ version: [2, 3000, 1057574009], isLatest: true }), baileys);
    expect(result).toEqual({ version: [2, 3000, 1057574009], source: "web" });
    expect(baileys).not.toHaveBeenCalled();
  });

  it("cae a la de Baileys si la consulta web devuelve error", async () => {
    const result = await resolveWaVersion(
      async () => ({ version: [2, 3000, 1], isLatest: false, error: new Error("404") }),
      async () => ({ version: [2, 3000, 2] }),
    );
    expect(result).toEqual({ version: [2, 3000, 2], source: "baileys" });
  });

  it("cae a la de Baileys si la consulta web lanza", async () => {
    const result = await resolveWaVersion(
      async () => {
        throw new Error("sin red");
      },
      async () => ({ version: [2, 3000, 3] }),
    );
    expect(result).toEqual({ version: [2, 3000, 3], source: "baileys" });
  });
});
