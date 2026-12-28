// Una foto del celular pesa más de lo que se guarda: se achica acá antes de subirla. Un recorte sin fondo sigue sin fondo.
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_SIDE = 2000;
const READY = ["image/png", "image/jpeg"];

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** ¿Tiene partes transparentes? Se mira una copia chica. */
function hasAlpha(image: ImageBitmap): boolean {
  const probe = document.createElement("canvas");
  [probe.width, probe.height] = [64, 64];
  const ctx = probe.getContext("2d");
  if (!ctx) return false;
  ctx.drawImage(image, 0, 0, 64, 64);
  const { data } = ctx.getImageData(0, 0, 64, 64);
  for (let i = 3; i < data.length; i += 4) if (data[i]! < 250) return true;
  return false;
}

/** El mismo archivo si ya sirve; si no, uno más liviano. Si no se puede leer, el original: el servidor dice qué pasa. */
export async function prepareImage(file: File): Promise<File> {
  if (READY.includes(file.type) && file.size <= MAX_BYTES) return file;
  if (!file.type.startsWith("image/")) return file;
  const image = await createImageBitmap(file).catch(() => null);
  if (!image) return file;
  const type = hasAlpha(image) ? "image/png" : "image/jpeg";
  try {
    for (let side = Math.min(MAX_SIDE, Math.max(image.width, image.height)); side >= 400; side *= 0.75) {
      const k = side / Math.max(image.width, image.height);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * k));
      canvas.height = Math.max(1, Math.round(image.height * k));
      canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await toBlob(canvas, type, 0.88);
      if (blob && blob.size <= MAX_BYTES * 0.95) return new File([blob], file.name, { type });
    }
  } finally {
    image.close();
  }
  return file;
}
