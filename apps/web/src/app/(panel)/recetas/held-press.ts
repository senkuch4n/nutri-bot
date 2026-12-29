/**
 * Un Enter que se deja apretado repite el clic. Al abrir o cerrar una receta el foco se muda, y esa repetición apretaría el botón
 * al que llegó. El espacio no: hace clic una sola vez, al soltarlo.
 */
export function isHeldPress({ key, repeat }: { key: string; repeat: boolean }): boolean {
  return repeat && key === "Enter";
}

/** Con una de estas la tecla es un atajo del navegador o del sistema: Alt o Cmd y la flecha, por ejemplo, es Atrás. */
export function isShortcut({ altKey, metaKey, ctrlKey }: { altKey: boolean; metaKey: boolean; ctrlKey: boolean }): boolean {
  return altKey || metaKey || ctrlKey;
}
