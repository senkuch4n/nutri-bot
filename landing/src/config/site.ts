/** Precio y links de la landing. Es el único lugar donde se cambian. */
export const MONTHLY_PRICE_ARS = 60_000;

/** El panel publicado. Se reemplaza con la variable pública PUBLIC_APP_URL al construir. */
export const DEFAULT_APP_URL = "https://numa.arzium.com.ar";

const thousands = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });

export function formatPesos(amount: number): string {
  return `$${thousands.format(amount)}`;
}

export function buildLinks(appUrl?: string) {
  const base = appUrl || DEFAULT_APP_URL;
  if (!/^https?:\/\//.test(base) || !URL.canParse(base)) {
    throw new Error(`PUBLIC_APP_URL tiene que ser una URL http(s) completa: "${base}"`);
  }
  const root = base.replace(/\/+$/, "");
  return { signUp: `${root}/login`, logIn: `${root}/login`, privacy: `${root}/privacidad` };
}

export const monthlyPrice = formatPesos(MONTHLY_PRICE_ARS);
export const links = buildLinks(import.meta.env.PUBLIC_APP_URL);

/** El estudio que hace Numa. */
export const studio = {
  name: "Arzium",
  url: "https://arzium.com.ar",
  email: "arzium.dev@gmail.com",
} as const;

export const site = {
  name: "Numa",
  title: "Numa: entra un mensaje, sale un turno",
  description: `Numa atiende el WhatsApp de tu consultorio de nutrición, agenda los turnos, cobra las señas y guarda la ficha de cada paciente. ${monthlyPrice} por mes.`,
  themeColor: "#ffffff",
} as const;
