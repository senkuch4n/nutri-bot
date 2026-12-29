// Ajustes se abre en un modal (slot `@ajustes` del panel) y se cierra solo al ir a otra pantalla.

/** Las pantallas que se ven dentro del modal. `/ajustes/suscripcion` es una página aparte. */
export function isSettingsModalPath(pathname: string): boolean {
  return pathname === "/ajustes" || pathname === "/ajustes/whatsapp";
}

let origin: HTMLElement | null = null;

/** El botón tocado: el modal se monta después de navegar y no le llega por props. */
export function setSettingsOrigin(el: HTMLElement | null): void {
  origin = el;
}

/** Null si ya no se ve (p. ej. el menú del celular se cerró): el modal entra con un fundido. */
export function getSettingsOrigin(): HTMLElement | null {
  return origin?.isConnected && origin.getClientRects().length > 0 ? origin : null;
}
