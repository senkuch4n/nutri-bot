import {
  fetchLatestBaileysVersion,
  fetchLatestWaWebVersion,
  type WAVersion,
} from "@whiskeysockets/baileys";

type VersionResult = { version: WAVersion; isLatest?: boolean; error?: unknown };
type Fetcher = () => Promise<VersionResult>;

/**
 * Versión de WhatsApp Web para el socket. `fetchLatestBaileysVersion` lee un JSON del repo de
 * Baileys que dejó de existir (404) y cae a la versión empaquetada, que WhatsApp rechaza con 405.
 * Primero se pregunta a web.whatsapp.com; si falla, se usa la de Baileys como respaldo.
 */
export async function resolveWaVersion(
  fetchWeb: Fetcher = () => fetchLatestWaWebVersion({}),
  fetchBaileys: Fetcher = () => fetchLatestBaileysVersion(),
): Promise<{ version: WAVersion; source: "web" | "baileys" }> {
  try {
    const web = await fetchWeb();
    if (web.isLatest && !web.error) return { version: web.version, source: "web" };
  } catch {
    // sigue con el respaldo
  }
  const { version } = await fetchBaileys();
  return { version, source: "baileys" };
}
