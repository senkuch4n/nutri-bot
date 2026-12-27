// La lista, la plantilla abierta y sus esqueletos comparten estas medidas: la superficie queda en el mismo lugar y del mismo
// tamaño al pasar de una a la otra, y solo cambia lo que tiene al lado.

/**
 * Desde lg la pantalla mide lo que el workspace (sidebar-layout.css: su margen, y el py-8 de <main>, del que abajo toma la
 * mitad) y no baja del alto en el que las comidas de la superficie todavía se leen. Sin el fundido de entrada del panel
 * (globals.css, #contenido): la superficie no parpadea, y entra solo lo de al lado.
 */
export const TEMPLATES_FRAME = "!animate-none lg:-mb-4 lg:flex lg:h-[calc(100dvh-4.25rem)] lg:min-h-[34rem] lg:flex-col";

export const TEMPLATES_GRID =
  "lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-[20rem_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:gap-x-8 xl:grid-cols-[25rem_minmax(0,1fr)] xl:gap-x-11";

export const TEMPLATES_SURFACE = "mb-6 h-[26rem] lg:mb-0 lg:h-auto";

/** Lo que va al lado. Los márgenes negativos dejan lugar al fondo de lo apuntado y llevan el scroll hasta el borde. */
export const TEMPLATES_SIDE =
  "min-w-0 animate-fade-in [container-type:inline-size] lg:-ml-3 lg:-mr-10 lg:overflow-y-auto lg:overscroll-contain lg:pb-8 lg:pl-3 lg:pr-10 lg:data-[more-below]:[mask-image:linear-gradient(to_top,transparent,black_3rem)]";
