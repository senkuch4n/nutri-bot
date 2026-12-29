/** Lo que se está mostrando y con qué búsqueda se encontró. */
export interface Settled<T> {
  value: T;
  typed: string;
}

/**
 * Qué mostrar ahora. Mientras se escribe queda lo anterior, hasta la pausa; borrar todo, o cambiar otro filtro con la misma
 * búsqueda, se ve en el acto y pasa a ser lo que se está mostrando.
 */
export function settle<T>(now: Settled<T>, value: T, typed: string): Settled<T> {
  if (typed !== "" && typed !== now.typed) return now;
  return now.value === value && now.typed === typed ? now : { value, typed };
}
