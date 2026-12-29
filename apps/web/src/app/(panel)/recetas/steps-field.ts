/** La preparación se guarda como un texto con un paso por renglón: esto es editarla de a un paso. Puro, para poder testearlo. */
export interface StepsEdit {
  text: string;
  /** Dónde queda el cursor. */
  step: number;
  caret: number;
}

export const stepLines = (text: string): string[] => text.split("\n");

/** Reemplaza un paso por lo que se escribió. Al pegar varios renglones, cada uno es un paso. */
export function writeStep(text: string, step: number, value: string): string {
  const lines = stepLines(text);
  lines[step] = value.replace(/\r\n?/g, "\n");
  return lines.join("\n");
}

/** Enter: lo que está después del cursor pasa a ser el paso siguiente. */
export function splitStep(text: string, step: number, start: number, end: number): StepsEdit {
  const lines = stepLines(text);
  const line = lines[step] ?? "";
  lines.splice(step, 1, line.slice(0, start), line.slice(end));
  return { text: lines.join("\n"), step: step + 1, caret: 0 };
}

/** Borrar al principio de un paso lo une con el anterior. */
export function joinStep(text: string, step: number): StepsEdit | null {
  if (step === 0) return null;
  const lines = stepLines(text);
  const before = lines[step - 1]!;
  lines.splice(step - 1, 2, before + lines[step]!);
  return { text: lines.join("\n"), step: step - 1, caret: before.length };
}
