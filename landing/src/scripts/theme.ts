import { DEFAULT_THEME, themeById, themeOnTour, themes, themeVars, type ThemeId } from "../data/themes.ts";

let current: ThemeId = DEFAULT_THEME;
/** El que se está viendo, para lo que se pinta fuera del CSS. */
export const currentTheme = (): ThemeId => current;

/** El color de la página: lo recorre el scroll en su escena, hasta que alguien elige uno. */
export class ThemeControl {
  private chosen: ThemeId | null = null;
  private readonly buttons: HTMLButtonElement[];
  private readonly name: HTMLElement | null;

  /** `changed` avisa cuando hay que volver a dibujar. */
  constructor(root: HTMLElement, private readonly status: HTMLElement, private readonly changed: () => void) {
    this.buttons = [...root.querySelectorAll<HTMLButtonElement>("[data-theme-choice]")];
    this.name = root.querySelector("[data-theme-name]");
    for (const button of this.buttons) {
      button.addEventListener("click", () => {
        this.chosen = button.dataset.themeChoice as ThemeId;
        this.show(this.chosen);
        this.status.textContent = `Color ${themeById(this.chosen).label}.`;
      });
    }
  }

  /** `held`: avance dentro de la escena de los colores. */
  follow(held: number): void {
    if (!this.chosen) this.show(themeOnTour(held));
  }

  private show(id: ThemeId): void {
    if (id === current) return;
    current = id;
    const theme = themes.find((one) => one.id === id)!;
    const { style } = document.documentElement;
    for (const [name, value] of Object.entries(themeVars(theme))) style.setProperty(name, value);
    for (const button of this.buttons) button.setAttribute("aria-pressed", `${button.dataset.themeChoice === id}`);
    if (this.name) this.name.textContent = theme.label;
    this.changed();
  }
}
