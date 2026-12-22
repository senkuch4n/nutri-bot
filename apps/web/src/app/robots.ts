import type { MetadataRoute } from "next";

/** Solo las páginas públicas se indexan; el panel, el portal, el alta y la API no
 *  (Search Console marcaba como "Duplicada" las redirecciones a /login?callbackUrl=…). */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/$", "/acerca", "/privacidad", "/login$"],
      disallow: "/",
    },
  };
}
