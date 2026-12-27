// La lista, la plantilla abierta y sus esqueletos comparten el marco: la franja está siempre en el mismo lugar, arriba, y crece
// cuando hay una plantilla abierta.

/** Sin el fundido de entrada del panel (globals.css, #contenido): la franja no parpadea al pasar de la lista a una plantilla. */
export const TEMPLATES_FRAME = "!animate-none";

/** Más ancha que el contenido: a 1,25 rem del borde del workspace (0,75 en pantallas angostas). Los márgenes descuentan el de <main>. */
export const TEMPLATES_BAND = "-mx-3 -mt-7 rounded-[1.75rem] more-contrast:outline more-contrast:outline-1 more-contrast:outline-input forced-colors:border lg:-mx-5 lg:-mt-3";

/** La franja con una plantilla. A la derecha entra el piso de la última columna antes de la esquina redondeada. En pantallas altas crece: lo que sobra va a las columnas y no queda vacío abajo. */
export const TEMPLATE_HERO =
  "px-5 pt-3 lg:grid lg:h-[clamp(24.5rem,calc(100dvh-26.5rem),44rem)] lg:grid-cols-[18.5rem_minmax(0,1fr)] lg:gap-x-10 lg:pb-0 lg:pl-6 lg:pr-[3.125rem] lg:pt-5 lg:max-[1240px]:grid-cols-[16.25rem_minmax(0,1fr)] lg:max-[1240px]:gap-x-5";
