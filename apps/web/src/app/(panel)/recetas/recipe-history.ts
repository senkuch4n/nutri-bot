/** Marca las entradas del historial que agregó la biblioteca al abrir una receta: detrás de ellas está la lista. */
const OPENED = "recetaAbierta";

/**
 * La receta abierta vive en la dirección (`?receta=`): el Atrás del navegador la cierra. Usa la API del historial, que Next
 * sincroniza con su router sin volver a pedir la página; lo que se ve cambia al instante por `show`, sin esperarlo.
 */
export function createRecipeHistory(win: Pick<Window, "history" | "location">, show: (id: string | null) => void) {
  /** `back()` responde después, con un `popstate`: hasta entonces la dirección todavía es la vieja. */
  let leaving = false;
  let next: string | null = null;
  // El estado no lleva la marca interna de Next, así su router se entera del cambio (ver patient-tab-route.ts).
  const push = (href: string) => win.history.pushState({ [OPENED]: true }, "", href);

  const inUrl = () => new URLSearchParams(win.location.search).get("receta");
  /** La dirección todavía no es la que vale, o ya es de otra pantalla. */
  const elsewhere = () => leaving || win.location.pathname !== "/recetas";

  /** Muestra lo que dice la dirección, que pudo cambiar por un enlace. */
  function synced() {
    if (!elsewhere()) show(inUrl());
  }

  return {
    synced,
    /** Saca de la dirección una receta que no está en la lista (borrada, o de otro estado). */
    forget(id: string, libraryHref: string) {
      if (!elsewhere() && inUrl() === id) win.history.replaceState(null, "", libraryHref);
    },
    /** Una receta recién creada: su entrada ocupó la del modal, así que detrás también está la lista. Lo que guardó Next sigue ahí. */
    adopt(id: string) {
      if (elsewhere() || inUrl() !== id) return;
      win.history.replaceState({ ...(win.history.state as object | null), [OPENED]: true }, "", win.location.pathname + win.location.search);
    },
    open(id: string, href: string) {
      show(id);
      if (leaving) next = href;
      else push(href);
    },
    close(libraryHref: string) {
      show(null);
      if (leaving) {
        next = null;
      } else if ((win.history.state as Record<string, unknown> | null)?.[OPENED]) {
        leaving = true;
        win.history.back();
      } else {
        win.history.replaceState(null, "", libraryHref);
      }
    },
    /** El navegador cambió de entrada. */
    popped() {
      if (!leaving) return synced();
      leaving = false;
      if (next) push(next);
      next = null;
    },
  };
}
