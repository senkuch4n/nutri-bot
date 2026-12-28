/** Lo que se eligió para un alimento (en tus planes o no) y todavía no confirmó la página. */
interface Choice {
  on: boolean;
  /** Cuál de todas: una respuesta solo toca la elección que la pidió. */
  turn: number;
  /** El servidor ya la guardó; falta que llegue la página revalidada. */
  saved: boolean;
}
export type Choices = ReadonlyMap<string, Choice>;

export function choose(choices: Choices, id: string, on: boolean, turn: number): Choices {
  return new Map(choices).set(id, { on, turn, saved: false });
}

export function save(choices: Choices, id: string, turn: number): Choices {
  const mine = choices.get(id);
  return mine?.turn === turn ? new Map(choices).set(id, { ...mine, saved: true }) : choices;
}

/** No se pudo guardar: vuelve lo que dice la página, salvo que ya se haya elegido otra cosa. */
export function reject(choices: Choices, id: string, turn: number): Choices {
  if (choices.get(id)?.turn !== turn) return choices;
  const next = new Map(choices);
  next.delete(id);
  return next;
}

/** Llegó la página: las guardadas que ya dice se sueltan. Una sin guardar puede coincidir con una página vieja: se queda. */
export function confirm(choices: Choices, foods: readonly { id: string; active: boolean }[]): Choices {
  if (choices.size === 0) return choices;
  const next = new Map(choices);
  for (const { id, active } of foods) {
    const mine = next.get(id);
    if (mine?.saved && mine.on === active) next.delete(id);
  }
  return next.size === choices.size ? choices : next;
}
