import { describe, expect, it } from "vitest";
import { designImageSizeError, readImageDimensions, validateDesignImage } from "./image";

const INVALID = "La imagen tiene que ser PNG o JPG de hasta 2 MB.";

/** PNG mínimo: firma + IHDR con ancho y alto (suficiente para leer dimensiones). */
function png(width: number, height: number): Uint8Array {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  b.set([0, 0, 0, 13], 8);
  b.set([0x49, 0x48, 0x44, 0x52], 12);
  const dv = new DataView(b.buffer);
  dv.setUint32(16, width);
  dv.setUint32(20, height);
  return b;
}

/** JPEG mínimo: SOI + APP0 (JFIF) + SOF0 con alto y ancho. */
function jpeg(width: number, height: number): Uint8Array {
  const app0 = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00];
  const sof0 = [0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  return new Uint8Array([0xff, 0xd8, ...app0, ...sof0, 0xff, 0xd9]);
}

describe("validateDesignImage", () => {
  it("PNG válido con dimensiones", () => {
    expect(validateDesignImage(png(640, 480))).toEqual({ ok: true, mimeType: "image/png", width: 640, height: 480 });
  });
  it("JPEG válido con dimensiones", () => {
    expect(validateDesignImage(jpeg(1200, 800))).toEqual({ ok: true, mimeType: "image/jpeg", width: 1200, height: 800 });
  });
  it.each([
    ["SVG", new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>')],
    ["PDF renombrado a .png", new TextEncoder().encode("%PDF-1.7\n%âãÏÓ\n1 0 obj")],
    ["WebP", new TextEncoder().encode("RIFF\u0000\u0000\u0000\u0000WEBPVP8 ")],
    ["vacío", new Uint8Array(0)],
    ["PNG sin IHDR", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])],
  ])("%s → imageInvalid", (_n, bytes) => {
    expect(validateDesignImage(bytes)).toEqual({ ok: false, error: INVALID });
  });
  it("2 MB + 1 → imageInvalid; 2 MB justos pasan el tamaño", () => {
    const big = new Uint8Array(2 * 1024 * 1024 + 1);
    big.set(png(10, 10));
    expect(validateDesignImage(big)).toEqual({ ok: false, error: INVALID });
    expect(designImageSizeError(2 * 1024 * 1024)).toBeNull();
    expect(designImageSizeError(2 * 1024 * 1024 + 1)).toBe(INVALID);
    expect(designImageSizeError(0)).toBe(INVALID);
  });
});

describe("readImageDimensions", () => {
  it("lee PNG y JPEG; null si el encabezado no está", () => {
    expect(readImageDimensions(png(3000, 1), "image/png")).toEqual({ width: 3000, height: 1 });
    expect(readImageDimensions(jpeg(7, 9), "image/jpeg")).toEqual({ width: 7, height: 9 });
    expect(readImageDimensions(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), "image/jpeg")).toBeNull();
    expect(readImageDimensions(png(0, 5), "image/png")).toBeNull();
  });
});
