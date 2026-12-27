// La lista, la plantilla abierta y sus esqueletos comparten el marco: la franja está siempre en el mismo lugar, arriba, y crece
// cuando hay una plantilla abierta.

/** Sin el fundido de entrada del panel (globals.css, #contenido): la franja no parpadea al pasar de la lista a una plantilla. */
export const TEMPLATES_FRAME = "!animate-none";

/** Más ancha que el contenido: a 1,25 rem del borde del workspace (0,75 en pantallas angostas). Los márgenes descuentan el de <main>. */
const WIDE = "-mx-3 lg:-mx-5";
export const TEMPLATES_BAND = `${WIDE} -mt-7 rounded-[1.75rem] more-contrast:outline more-contrast:outline-1 more-contrast:outline-input forced-colors:border lg:-mt-3`;

/** La plantilla abierta es una sola grilla: a la izquierda su nombre y debajo sus notas; a la derecha las columnas y debajo los alimentos. */
const COLUMNS =
  "lg:grid lg:grid-cols-[18.5rem_minmax(0,1fr)] lg:gap-x-10 lg:px-6 lg:max-[1240px]:grid-cols-[16.25rem_minmax(0,1fr)] lg:max-[1240px]:gap-x-5";

/** La franja con una plantilla: el mismo margen de los cuatro lados. En pantallas altas crece: lo que sobra va a las columnas. */
export const TEMPLATE_HERO = `px-5 pt-3 lg:h-[clamp(24.5rem,calc(100dvh-26.5rem),40rem)] lg:pb-0 lg:pt-5 ${COLUMNS}`;

/** Lo de abajo, en las mismas columnas. */
export const TEMPLATE_BODY = `px-3 lg:grid-rows-[auto_minmax(0,1fr)] lg:items-start ${WIDE} ${COLUMNS}`;
