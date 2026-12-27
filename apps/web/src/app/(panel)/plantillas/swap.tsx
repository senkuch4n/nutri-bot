"use client";

import { Component, createRef, type ReactNode, type RefObject } from "react";
import type { Weekday } from "@nutri-bot/core";
import { WEEKDAYS } from "@nutri-bot/core";
import { Pace, arrive, glideFrom, leave, leaveBehind, prefersReducedMotion, settle } from "@/lib/soft-focus";

// Los dos cambios de contenido del menú abierto. Son clases porque hace falta mirar el DOM justo antes de que React lo cambie
// (getSnapshotBeforeUpdate): de ahí sale la copia que se desenfoca. Lo que se anima se marca en el contenido:
//   data-part   un bloque; llega escalonado, y si algo de arriba cambia de alto, acompaña.
//   data-keep   el bloque que sigue siendo el mismo de un menú a otro (sus kcal): viaja, no se reemplaza.
//   data-day    lo que cambia con el día, adentro de un bloque.

const PART = "[data-part]";
const MENU = { travel: 14, blur: 8 };
const DAY = { travel: 12, blur: 6 };
/** Lo que tarda cada bloque después del anterior, en ms; los que siguen al último llegan con él. */
const STEP = 18;
const LAST = 5;

const all = (root: ParentNode, selector: string) => [...root.querySelectorAll<HTMLElement>(selector)];

type MenuBefore = { ghost: HTMLElement | null; name: HTMLElement | null; keepTop: number | null; still: boolean };

interface MenuSwapProps {
  id: string;
  /** Lugar en la lista: dice hacia qué lado se avanza. */
  index: number;
  /** Donde quedan las copias que se van: por debajo de la barra y sin scroll. */
  layer: RefObject<HTMLElement | null>;
  /** La barra: su título también cambia de nombre. */
  chrome: RefObject<HTMLElement | null>;
  /** En el teléfono el menú se cambia tapado: no hay nada que mostrar. */
  still: boolean;
  /** Con el contenido nuevo ya puesto y antes de mostrarlo: volver arriba. */
  onSwap: () => void;
  className?: string;
  children: ReactNode;
}

/** De un menú a otro: el anterior se desenfoca y el nuevo toma el foco, bloque por bloque. */
export class MenuSwap extends Component<MenuSwapProps> {
  private host = createRef<HTMLDivElement>();
  private pace = new Pace();
  private name: HTMLElement | null = null;

  getSnapshotBeforeUpdate(prev: MenuSwapProps): MenuBefore | null {
    const [host, layer] = [this.host.current, this.props.layer.current];
    if (prev.id === this.props.id || !host || !layer) return null;
    const hurried = this.pace.hurried();
    layer.replaceChildren();
    this.name?.remove();
    if (this.props.still || hurried) return { ghost: null, name: null, keepTop: null, still: true };
    const reduced = prefersReducedMotion();
    const chrome = this.props.chrome.current;
    const named = chrome?.hasAttribute("data-titled") ? chrome.querySelector<HTMLElement>("[data-bar-title]") : null;
    this.name = named && chrome && !reduced ? leaveBehind(named, chrome) : null;
    const keep = host.querySelector<HTMLElement>("[data-keep]")?.getBoundingClientRect();
    const seen = keep !== undefined && keep.bottom > layer.getBoundingClientRect().top;
    return { ghost: reduced ? null : leaveBehind(host, layer, PART), name: this.name, keepTop: seen ? keep.top : null, still: false };
  }

  componentDidUpdate(prev: MenuSwapProps, _state: unknown, before: MenuBefore | null) {
    const host = this.host.current;
    if (!before || !host) return;
    this.props.onSwap();
    const parts = all(host, PART);
    parts.forEach(settle);
    if (before.still) return;
    const side = this.props.index < prev.index ? -1 : 1;
    const bottom = this.props.layer.current!.getBoundingClientRect().bottom;
    const tops = parts.map((part) => part.getBoundingClientRect().top);
    let order = 0;
    parts.forEach((part, i) => {
      if (tops[i]! > bottom) return;
      if (part.dataset.keep !== undefined && before.keepTop !== null) {
        const old = before.ghost?.querySelector<HTMLElement>("[data-keep]");
        if (old) old.style.visibility = "hidden";
        glideFrom(part, 0, before.keepTop - tops[i]!);
        return;
      }
      arrive(part, { x: 0, y: side * MENU.travel, blur: MENU.blur }, Math.min(order++, LAST) * STEP);
    });
    if (before.name) leave(before.name, { x: 0, y: side * -MENU.travel * 0.4, blur: MENU.blur });
    if (before.ghost) leave(before.ghost, { x: 0, y: side * -MENU.travel * 0.7, blur: MENU.blur });
  }

  render() {
    return (
      <div ref={this.host} className={this.props.className}>
        {this.props.children}
      </div>
    );
  }
}

type DayBefore = { tops: number[]; ghosts: HTMLElement[]; still: boolean };

/** De un día a otro: cambia solo lo que es de ese día, desde su lado; lo que se repite se queda, y lo de abajo acompaña. */
export class DaySwap extends Component<{ menu: string; day: Weekday; className?: string; children: ReactNode }> {
  private host = createRef<HTMLDivElement>();
  private pace = new Pace();
  private ghosts: HTMLElement[] = [];

  getSnapshotBeforeUpdate(prev: DaySwap["props"]): DayBefore | null {
    const host = this.host.current;
    if (!host || (prev.day === this.props.day && prev.menu === this.props.menu)) return null;
    for (const ghost of this.ghosts) ghost.remove();
    this.ghosts = [];
    if (prev.menu !== this.props.menu) return null;
    const hurried = this.pace.hurried();
    const tops = all(host, PART).map((part) => part.getBoundingClientRect().top);
    if (!hurried && !prefersReducedMotion()) this.ghosts = all(host, "[data-day]").map((el) => leaveBehind(el, el.parentElement!));
    return { tops, ghosts: this.ghosts, still: hurried };
  }

  componentDidUpdate(prev: DaySwap["props"], _state: unknown, before: DayBefore | null) {
    const host = this.host.current;
    if (!before || !host) return;
    const parts = all(host, PART);
    const changing = all(host, "[data-day]").filter((el) => !this.ghosts.includes(el));
    [...parts, ...changing].forEach(settle);
    if (before.still) return;
    const side = WEEKDAYS.indexOf(this.props.day) < WEEKDAYS.indexOf(prev.day) ? -1 : 1;
    const tops = parts.map((part) => part.getBoundingClientRect().top);
    parts.forEach((part, i) => glideFrom(part, 0, before.tops[i]! - tops[i]!));
    changing.forEach((el) => arrive(el, { x: side * DAY.travel, y: 0, blur: DAY.blur }));
    for (const ghost of before.ghosts) leave(ghost, { x: side * -DAY.travel, y: 0, blur: DAY.blur });
  }

  render() {
    return (
      <div ref={this.host} className={this.props.className}>
        {this.props.children}
      </div>
    );
  }
}
