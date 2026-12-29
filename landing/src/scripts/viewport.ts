import { clamp } from "./math.ts";
import { DESKTOP } from "./poses/desktop.ts";
import { fitPhone } from "./poses/fit.ts";
import { MOBILE } from "./poses/mobile.ts";
import type { View } from "./stage/frame.ts";

/** La misma condición que la variante `tall` de los estilos. */
const TALL = "(max-width: 760px), (max-width: 1024px) and (orientation: portrait)";

/** Escala el diseño (1440×860 o 390×800) al alto y ancho reales, y publica la escala en `--u`. */
export function readView(stage: HTMLElement): View {
  const { clientWidth: width, clientHeight: height } = stage;
  const mobile = matchMedia(TALL).matches;
  const unit = mobile ? clamp(Math.min(width / 390, height / 800), 0.7, 1.35) : clamp(Math.min(width / 1440, height / 860), 0.56, 1.5);
  document.documentElement.style.setProperty("--u", `${unit}`);
  return { unit, mobile, width, height, poses: mobile ? fitPhone(MOBILE, height / unit) : DESKTOP };
}
