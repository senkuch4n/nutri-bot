import { startClosing } from "./closing/closing.ts";
import { startFilm } from "./film.ts";
import { startStill } from "./still.ts";

const film = document.querySelector<HTMLElement>("[data-film]");
const stage = film?.querySelector<HTMLElement>("[data-stage]");
const status = document.querySelector<HTMLElement>("[data-status]");

if (film && stage && status) {
  // Las clases "js" y "still" las pone layouts/Base.astro antes del primer cuadro.
  const still = document.documentElement.classList.contains("still");
  // Los horarios se habilitan recién cuando hay quien los atienda.
  for (const button of stage.querySelectorAll<HTMLButtonElement>("[data-slot-index]")) {
    button.disabled = false;
    if (!still) button.setAttribute("aria-pressed", "false");
  }
  const elements = { film, stage, status, scenes: [...film.querySelectorAll<HTMLElement>("[data-scene]")] };
  if (still) startStill(elements);
  else startFilm(elements);

  const footer = document.querySelector<HTMLElement>("[data-closing]");
  const header = document.querySelector<HTMLElement>("[data-header]");
  if (footer && header) startClosing({ film, footer, header }, still);
  // Pasado el primer cuadro, el arranque terminó bien: Base.astro deja de vigilarlo.
  requestAnimationFrame(() => document.documentElement.setAttribute("data-started", ""));
}
