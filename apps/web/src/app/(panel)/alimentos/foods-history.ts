const PATH = "/alimentos";
/** Marca la entrada del historial que agregó la despensa al entrar a un grupo o a una búsqueda: detrás están los estantes. */
const INSIDE = "despensaAdentro";

/** Lo que dice la dirección. Lo buscado no está: se escribe letra por letra. */
export interface FoodsPlace {
  /** "" = ninguno. */
  group: string;
  /** Los que están fuera de los planes. */
  inactive: boolean;
  /** El alimento abierto, que ya dice su grupo. */
  food: string | null;
}

export function foodsHref({ group, inactive, food }: FoodsPlace): string {
  if (food) return `${PATH}?alimento=${encodeURIComponent(food)}`;
  const params = new URLSearchParams();
  if (group) params.set("grupo", group);
  if (inactive) params.set("inactivos", "1");
  return params.size > 0 ? `${PATH}?${params}` : PATH;
}

export function readFoodsPlace(search: string): FoodsPlace {
  const params = new URLSearchParams(search);
  return { group: params.get("grupo") ?? "", inactive: params.get("inactivos") === "1", food: params.get("alimento") };
}

/**
 * Entrar a un grupo o a una búsqueda es una entrada del historial, así el Atrás del navegador vuelve a los estantes. Lo que cambia
 * adentro la reemplaza. Usa la API del historial, que Next sincroniza con su router sin volver a pedir la página (como en
 * recetas/recipe-history.ts). `show` avisa solo lo que no hizo la pantalla: Atrás, Adelante o un enlace.
 */
export function createFoodsHistory(win: Pick<Window, "history" | "location">, show: (place: FoodsPlace) => void) {
  /** `back()` responde después, con un `popstate`: hasta entonces la dirección todavía es la vieja. */
  let leaving = false;
  let next: string | null = null;
  /** Lo último que se escribió o se leyó. */
  let known = win.location.search;
  const marked = () => Boolean((win.history.state as Record<string, unknown> | null)?.[INSIDE]);
  /** Los estantes están en la entrada de atrás. No alcanza con leer la marca: Next la borra al revalidar una acción o seguir un enlace. */
  let behind = marked();

  // El estado no lleva la marca interna de Next, así su router se entera del cambio.
  const write = (how: "pushState" | "replaceState", href: string, mark: boolean) => {
    win.history[how](mark ? { [INSIDE]: true } : null, "", href);
    known = win.location.search;
    behind = mark;
  };

  function synced() {
    if (leaving || win.location.pathname !== PATH || win.location.search === known) return;
    known = win.location.search;
    behind = marked();
    show(readFoodsPlace(known));
  }

  return {
    synced,
    /** De los estantes hacia adentro. */
    enter(href: string) {
      if (leaving) next = href;
      else write("pushState", href, true);
    },
    /** Otro grupo, otra búsqueda u otro alimento, ya adentro. */
    replace(href: string) {
      if (leaving) {
        if (next !== null) next = href;
      } else if (href !== win.location.pathname + win.location.search) write("replaceState", href, behind);
    },
    /** De vuelta a los estantes. */
    leave() {
      if (leaving) next = null;
      else if (behind) {
        leaving = true;
        win.history.back();
      } else write("replaceState", PATH, false);
    },
    /** Repone la marca si Next la borró: hace falta al recargar o al volver desde la ficha. Conserva lo suyo y no toca la dirección. */
    keep() {
      if (leaving || !behind || marked() || win.location.pathname !== PATH || win.location.search !== known) return;
      win.history.replaceState({ ...(win.history.state as object | null), [INSIDE]: true }, "");
    },
    /** El navegador cambió de entrada. */
    popped() {
      if (win.location.pathname !== PATH) return;
      behind = marked();
      if (!leaving) {
        // Una búsqueda y los estantes tienen la misma dirección: acá siempre es una novedad.
        known = win.location.search;
        show(readFoodsPlace(known));
        return;
      }
      leaving = false;
      known = win.location.search;
      if (next) write("pushState", next, true);
      next = null;
    },
  };
}
