"use client";

import { Component, createRef, type ReactNode, type RefObject } from "react";
import { Pace, arrive, glideFrom, leave, leaveBehind, prefersReducedMotion } from "@/lib/soft-focus";

const FLIP = "[data-flip]";
const TOOL = "[data-tool]";
/** Como los otros cambios (swap.tsx): lo que se va se desenfoca antes de apagarse, y lo que llega espera a que ya no se lea. */
export const MODE = { travel: 0, blur: 10, leave: 200, wait: 60 };
/** Los controles toman el foco de arriba hacia abajo, en ms; los de más abajo llegan con el último. */
const STEP = 6;
const LAST = 8;

const all = (root: ParentNode, selector: string) => [...root.querySelectorAll<HTMLElement>(selector)];
const placesOf = (root: ParentNode) => new Map(all(root, FLIP).map((el) => [el.dataset.flip!, el.getBoundingClientRect()]));

interface ModeSwapProps {
  /** El menú que se está editando; null si se lee. */
  editing: string | null;
  menu: string;
  layer: RefObject<HTMLElement | null>;
  /** No se ve (teléfono, con la lista adelante). */
  still: boolean;
  children: ReactNode;
}
type Before = { places: Map<string, DOMRect>; ghost: HTMLElement | null; scroll: number; top: number; focus: boolean; still: boolean };

/**
 * De leer a editar, y al revés, sin salir del menú: lo que es lo mismo en los dos (`data-flip`) va de donde estaba a su nuevo lugar, los
 * controles (`data-tool`) toman el foco y lo que ya no va lo pierde. Es una clase porque mira el DOM justo antes de que React lo cambie.
 */
export class ModeSwap extends Component<ModeSwapProps> {
  private host = createRef<HTMLDivElement>();
  private pace = new Pace();

  getSnapshotBeforeUpdate(prev: ModeSwapProps): Before | null {
    const { editing, menu, still: hidden } = this.props;
    const [host, layer] = [this.host.current, this.props.layer.current];
    if (prev.editing === editing || !host || !layer) return null;
    const scroller = host.querySelector<HTMLElement>("[data-scroller]");
    const page = scroller?.firstElementChild as HTMLElement | undefined;
    if (!scroller || !page) return null;
    const still = this.pace.hurried() || hidden;
    // Una copia que todavía se está yendo termina de irse, salvo que haya apuro.
    if (still) layer.replaceChildren();
    const active = document.activeElement;
    return {
      places: prev.menu === menu ? placesOf(page) : new Map(),
      ghost: still || prefersReducedMotion() ? null : leaveBehind(page, layer),
      scroll: scroller.scrollTop,
      top: scroller.getBoundingClientRect().top + parseFloat(getComputedStyle(scroller).paddingTop),
      focus: active !== null && host.contains(active),
      still,
    };
  }

  componentDidUpdate(_prev: ModeSwapProps, _state: unknown, before: Before | null) {
    const host = this.host.current;
    const scroller = host?.querySelector<HTMLElement>("[data-scroller]");
    if (!before || !host || !scroller) return;
    const same = before.places.size > 0;
    const parts = all(host, FLIP);
    if (same && before.scroll > 0) {
      // Lo primero que se estaba leyendo queda donde estaba, aunque lo de arriba haya cambiado de alto.
      const anchor = parts.find(({ dataset }) => (before.places.get(dataset.flip!)?.top ?? -1) >= before.top);
      if (anchor) scroller.scrollTop += anchor.getBoundingClientRect().top - before.places.get(anchor.dataset.flip!)!.top;
    }
    // El foco sigue al botón que ocupa el lugar del que se apretó.
    if (before.focus) host.querySelector<HTMLElement>("[data-mode-action]")?.focus({ preventScroll: true });
    if (before.still) return;

    const bottom = scroller.getBoundingClientRect().bottom;
    const now = placesOf(host);
    const moved = new Map<Element, { x: number; y: number }>();
    for (const part of parts) {
      const [from, to] = [before.places.get(part.dataset.flip!), now.get(part.dataset.flip!)!];
      if (!from) continue;
      // Lo que va contra la derecha (`data-flip-end`) se compara por ahí: su caja no mide lo mismo leyendo que editando.
      const by = { x: part.dataset.flipEnd === undefined ? from.left - to.left : from.right - to.right, y: from.top - to.top };
      moved.set(part, by);
      // Lo que ya lleva el bloque en el que está no se suma dos veces.
      const block = moved.get(part.parentElement!.closest(FLIP)!) ?? { x: 0, y: 0 };
      if (Math.min(from.top, to.top) < bottom) glideFrom(part, by.x - block.x, by.y - block.y);
    }
    const arriving = all(host, TOOL).filter((tool) => tool.getBoundingClientRect().top < bottom);
    arriving.forEach((tool, i) => arrive(tool, { x: 0, y: 0, blur: MODE.blur }, MODE.wait + Math.min(i, LAST) * STEP));
    if (!same) all(host, "[data-part]").forEach((part) => arrive(part, { x: 0, y: 0, blur: MODE.blur }, MODE.wait));
    if (!before.ghost) return;
    for (const el of all(before.ghost, "[data-flip]:not(:has([data-flip]))")) if (now.has(el.dataset.flip!)) el.style.visibility = "hidden";
    // De las comidas que se van quedan solo sus controles: ni su fondo, que taparía a las de abajo, ni los renglones que las separan.
    for (const el of all(before.ghost, "[data-flip]:has([data-flip])")) Object.assign(el.style, { background: "none", borderColor: "transparent" });
    leave(before.ghost, { x: 0, y: 0, blur: MODE.blur }, MODE.leave);
  }

  render() {
    return (
      <div ref={this.host} className="h-full">
        {this.props.children}
      </div>
    );
  }
}
