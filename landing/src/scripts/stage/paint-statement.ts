import { exitMotion, wordMotion } from "../statement-motion.ts";

const EXIT_BLUR = 8;
const EXIT_RISE = 40;

/** El texto de una escena: se enfoca y se enciende palabra por palabra, y se va entero. */
export class StatementPainter {
  private readonly words: HTMLElement[];
  /** Avance ya pintado de cada palabra: en reposo no se toca nada. */
  private readonly painted: number[];
  private exit = -1;

  constructor(private readonly copy: HTMLElement) {
    this.words = [...copy.querySelectorAll<HTMLElement>("[data-word]")];
    this.painted = this.words.map(() => -1);
    copy.setAttribute("data-ready", "");
  }

  paint(distance: number): void {
    const { copy, words } = this;
    // Las palabras del hero no están en la lista: se encienden solas al cargar (CSS).
    words.forEach((word, i) => {
      const { focus, light } = wordMotion(distance, i, words.length);
      const sum = focus + light;
      if (sum === this.painted[i]) return;
      this.painted[i] = sum;
      const settled = sum === 2;
      word.toggleAttribute("data-moving", !settled && sum > 0);
      word.toggleAttribute("data-dark", sum === 0);
      if (settled || sum === 0) {
        word.style.removeProperty("--focus");
        word.style.removeProperty("--light");
        return;
      }
      word.style.setProperty("--focus", focus.toFixed(3));
      word.style.setProperty("--light", light.toFixed(3));
    });

    const exit = exitMotion(distance);
    const { blur, offset } = exit;
    // Antes de entrar se apaga también el texto entero: el navegador no lo cuenta como contenido pintado.
    const opacity = this.painted.length && this.painted[0] === 0 ? 0 : exit.opacity;
    if (opacity !== this.exit) {
      this.exit = opacity;
      copy.style.opacity = opacity === 1 ? "" : `${opacity}`;
      copy.style.filter = blur > 0 && blur < 1 ? `blur(${(blur * EXIT_BLUR).toFixed(2)}px)` : "";
      copy.style.transform = offset ? `translateY(${offset * EXIT_RISE}px)` : "";
    }
    // Los links responden solo cuando se leen, y el degradé vivo corre solo con el texto a la vista.
    copy.toggleAttribute("data-off", distance < -0.2 || distance > 0.1);
    copy.toggleAttribute("data-awake", distance > -0.52 && distance < 0.18);
  }
}
