// HU-032a: normalización real con sharp sobre imágenes generadas en memoria (sin red ni base).
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { InvalidDesignImageError, normalizeDesignImage, recipePhotoToDesignImage } from "./design-image";

const solid = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: { r: 30, g: 120, b: 90 } } });

describe("normalizeDesignImage", () => {
  it("JPEG con EXIF sale JPEG sin metadatos y con sus dimensiones", async () => {
    const input = await solid(400, 300)
      .jpeg()
      .withMetadata({ orientation: 1, exif: { IFD0: { Copyright: "Prueba HU-032a" } } })
      .toBuffer();
    expect((await sharp(input).metadata()).exif).toBeDefined();
    const out = await normalizeDesignImage(input, "image/jpeg");
    const meta = await sharp(out.data).metadata();
    expect([out.mimeType, out.width, out.height, meta.format]).toEqual(["image/jpeg", 400, 300, "jpeg"]);
    expect(meta.exif).toBeUndefined();
  });

  it("PNG de 4000×1000 se achica a 3000×750 (lado mayor ≤ 3000) y sigue siendo PNG", async () => {
    const out = await normalizeDesignImage(await solid(4000, 1000).png().toBuffer(), "image/png");
    expect([out.mimeType, out.width, out.height]).toEqual(["image/png", 3000, 750]);
    expect(out.data.subarray(0, 4).toString("hex")).toBe("89504e47");
  });

  it("no agranda una imagen chica", async () => {
    const out = await normalizeDesignImage(await solid(20, 10).png().toBuffer(), "image/png");
    expect([out.width, out.height]).toEqual([20, 10]);
  });

  it("bytes basura con magic de PNG → InvalidDesignImageError", async () => {
    const garbage = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.from("garbage".repeat(50))]);
    await expect(normalizeDesignImage(garbage, "image/png")).rejects.toBeInstanceOf(InvalidDesignImageError);
  });
});

describe("recipePhotoToDesignImage", () => {
  it("una foto WebP pasa a JPEG del mismo tamaño", async () => {
    const out = await recipePhotoToDesignImage(await solid(1200, 900).webp().toBuffer());
    expect([out.mimeType, out.width, out.height]).toEqual(["image/jpeg", 1200, 900]);
  });

  it("una recortada sigue sin fondo y sin el aire de los costados", async () => {
    const plate = await solid(300, 300).png().toBuffer();
    const input = await sharp({ create: { width: 1200, height: 900, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: plate, left: 100, top: 200 }])
      .webp({ lossless: true })
      .toBuffer();
    const out = await recipePhotoToDesignImage(input);
    expect([out.mimeType, out.width, out.height]).toEqual(["image/png", 300, 300]);
  });

  it("lo que no se puede leer → InvalidDesignImageError", async () => {
    await expect(recipePhotoToDesignImage(Buffer.from("nada"))).rejects.toBeInstanceOf(InvalidDesignImageError);
  });
});
