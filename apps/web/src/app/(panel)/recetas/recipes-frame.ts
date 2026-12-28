/**
 * El marco de la pantalla de Recetas. La biblioteca y la receta abierta lo comparten para que el panel verde quede exactamente en
 * el mismo lugar: desde md, una fila de encabezado y dos columnas (panel y lado derecho); en el celular, una sola.
 */
export const FRAME =
  "px-6 pt-4 md:grid md:grid-cols-[18rem_minmax(0,1fr)] md:grid-rows-[4.25rem_minmax(0,1fr)] md:gap-x-7 lg:grid-cols-[19rem_minmax(0,1fr)] lg:px-10 lg:pt-8 xl:grid-cols-[23rem_minmax(0,1fr)] xl:gap-x-11 min-[1400px]:grid-cols-[25rem_minmax(0,1fr)]";

/** Donde van la biblioteca y la receta. Desde md no baja del alto en el que las barras del panel todavía se leen. */
export const STAGE = "relative h-full overflow-clip md:min-h-[32rem] xl:min-h-[36rem]";

/** La fila del encabezado, de alto fijo desde md. */
export const HEAD_ROW = "md:col-span-2 md:h-[3.375rem]";

/**
 * El lado derecho, hasta el borde de la pantalla: ahí scrollea. Es un contenedor: lo de adentro se acomoda a su ancho y no al de la
 * ventana, que no dice si la sidebar está abierta.
 */
export const SIDE_COLUMN = "min-w-0 [container-type:inline-size] md:col-start-2 md:row-start-2 md:min-h-0 md:-mr-6 md:pr-6 lg:-mr-10 lg:pr-10";

/** El panel, que llega hasta abajo salvo en pantallas muy altas. */
export const PANEL = "md:col-start-1 md:row-start-2 md:mb-6 md:min-h-0 md:max-h-[42rem] lg:max-h-[46rem]";

/** Renglones de un estante: de a dos solo si a cada nombre le quedan dos líneas cómodas. */
export const ROWS = "grid-cols-1 [@container_(min-width:40.5rem)]:grid-cols-2 [@container_(min-width:40.5rem)]:gap-x-2";
