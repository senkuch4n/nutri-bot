import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";
import { loadEnv } from "vite";

const env = loadEnv(process.env.NODE_ENV ?? "production", process.cwd(), "PUBLIC_");

export default defineConfig({
  // Sin PUBLIC_SITE_URL no se publican canonical ni Open Graph absoluto: el dominio no se inventa.
  site: env.PUBLIC_SITE_URL || undefined,
  output: "static",
  vite: { plugins: [tailwindcss()] },
});
