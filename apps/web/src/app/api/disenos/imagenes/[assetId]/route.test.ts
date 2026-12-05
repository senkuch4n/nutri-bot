// HU-032a-2 (SDD 8.4, 13.4): imágenes propias de los diseños. Solo del consultorio de la sesión.
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ ctx: vi.fn(), read: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/tenant-context", () => ({ getTenantContext: mocks.ctx }));
vi.mock("@nutri-bot/db/domain/documentDesigns", () => ({ getDocumentAssetBytes: mocks.read }));

import { GET } from "./route";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const CTX = { userId: "u", tenantId: "tenant-a", agendaId: "agenda", professionalId: 1, access: { kind: "member", role: "STAFF" } };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.ctx.mockResolvedValue(CTX);
  mocks.read.mockImplementation(async (t: { tenantId: string }, id: string) =>
    t.tenantId === "tenant-a" && id === "own" ? { data: PNG, mimeType: "image/png" } : null,
  );
});

function get(assetId: string) {
  return GET(new Request(`http://127.0.0.1:1/api/disenos/imagenes/${assetId}?tenantId=tenant-b`), {
    params: Promise.resolve({ assetId }),
  });
}

it("without context → 401 without reading", async () => {
  mocks.ctx.mockResolvedValue(null);
  const res = await get("own");
  expect(res.status).toBe(401);
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(mocks.read).not.toHaveBeenCalled();
});

it.each(["foreign", "missing"])("returns the same 404 for %s, reading with the session tenant", async (id) => {
  const res = await get(id);
  expect(mocks.read).toHaveBeenCalledWith(CTX, id);
  expect(res.status).toBe(404);
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(await res.json()).toEqual({ error: "no encontrada" });
});

it("serves own bytes with the stored mime and hardening headers", async () => {
  const res = await get("own");
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toBe("image/png");
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  expect(res.headers.get("content-security-policy")).toBe("default-src 'none'");
  expect(Buffer.from(await res.arrayBuffer())).toEqual(PNG);
});
