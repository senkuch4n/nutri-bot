"use client";

import { Component, createRef, type ReactNode, type RefObject } from "react";
import { WEEKDAYS, type Weekday } from "@nutri-bot/core";
import { Pace, arrive, glideFrom, leave, leaveBehind, prefersReducedMotion, settle } from "@/lib/soft-focus";
import type { MenuPaneHandle } from "./menu-pane";

// Los dos cambios de contenido del menú abierto. Son clases porque hace falta mirar el DOM justo antes de que React lo cambie
// (getSnapshotBeforeUpdate): de ahí sale la copia que se desenfoca. Lo que se anima se marca en el contenido:
//   data-part   un bloque; llega escalonado, y si algo de arriba cambia de alto, acompaña.
//   data-day    lo que cambia con el día, adentro de un bloque.
//   data-meal   un bloque que es una comida, con su id: editando se agregan, se quitan y cambian de lugar.

const PART = "[data-part]";
export const MENU = { travel: 8, blur: 12, leave: 220, wait: 75 };
export const DAY = { travel: 8, blur: 10, leave: 170, wait: 50 };
/** Lo que tarda cada bloque después del anterior, en ms; los que siguen al último llegan con él. */
const STEP = 6;
const LAST = 5;

const all = (root: ParentNode, selector: string) => [...root.querySelectorAll<HTMLElement>(selector)];

type MenuBefore = { ghost: HTMLElement | null; name: HTMLElement | null; still: boolean };

interface MenuSwapProps {
  id: string;
  /** Lugar en la lista: dice hacia qué lado se avanza. */
  index: number;
  /** Donde quedan las copias que se van: por debajo de la barra y sin scroll. */
  layer: RefObject<HTMLElement | null>;
  /** El título de su barra también cambia de nombre. */
  pane: RefObject<MenuPaneHandle | null>;
  /** En el teléfono el menú se cambia tapado: no hay nada que mostrar. */
  still: boolean;
  /** Con el contenido nuevo ya puesto y antes de mostrarlo: volver arriba. */
  onSwap: () => void;
  className?: string;
  children: ReactNode;
}

/** De un menú a otro: el anterior se desenfoca entero y, ya ilegible, se funde en el nuevo, que toma el foco. */
export class MenuSwap extends Component<MenuSwapProps> {
  private host = createRef<HTMLDivElement>();
  private pace = new Pace();
  private name: HTMLElement | null = null;

  getSnapshotBeforeUpdate(prev: MenuSwapProps): MenuBefore | null {
    const [host, layer] = [this.host.current, this.props.layer.current];
    if (prev.id === this.props.id || !host || !layer) return null;
    const hurried = this.pace.hurried();
    this.name?.remove();
    if (this.props.still || hurried) {
      layer.replaceChildren();
      return { ghost: null, name: null, still: true };
    }
    // Si el anterior todavía se está yendo, termina de irse: sacarlo de golpe se vería como un parpadeo.
    const reduced = prefersReducedMotion();
    const chrome = this.props.pane.current?.bar;
    const named = chrome?.hasAttribute("data-titled") ? chrome.querySelector<HTMLElement>("[data-bar-title]") : null;
    this.name = named && chrome && !reduced ? leaveBehind(named, chrome) : null;
    return { ghost: reduced ? null : leaveBehind(host, layer, PART), name: this.name, still: false };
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
      arrive(part, { x: 0, y: side * MENU.travel, blur: MENU.blur }, MENU.wait + Math.min(order++, LAST) * STEP);
    });
    if (before.name) leave(before.name, { x: 0, y: side * -MENU.travel * 0.4, blur: MENU.blur }, MENU.leave);
    if (before.ghost) leave(before.ghost, { x: 0, y: side * -MENU.travel * 0.7, blur: MENU.blur }, MENU.leave);
  }

  render() {
    return (
      <div ref={this.host} className={this.props.className}>
        {this.props.children}
      </div>
    );
  }
}

interface DaySwapProps {
  menu: string;
  /** null: la semana entera. */
  day: Weekday | null;
  /** Las comidas, en su orden (editando). */
  order?: readonly string[];
  className?: string;
  children: ReactNode;
}
type DayBefore = { tops: Map<Element, number>; still: boolean };

/**
 * De un día a otro: cambia solo lo que es de ese día, desde su lado; lo que se repite se queda, y lo de abajo acompaña. Y lo mismo si
 * cambian las comidas: la nueva toma el foco, la que se borra lo pierde y las demás van a su nuevo lugar.
 */
export class DaySwap extends Component<DaySwapProps> {
  private host = createRef<HTMLDivElement>();
  private pace = new Pace();
  private ghosts: HTMLElement[] = [];

  getSnapshotBeforeUpdate(prev: DaySwapProps): DayBefore | null {
    const { menu, day, order } = this.props;
    const host = this.host.current;
    const sameDay = prev.day === day;
    if (!host || (sameDay && prev.menu === menu && prev.order?.join() === order?.join())) return null;
    for (const ghost of this.ghosts) ghost.remove();
    this.ghosts = [];
    if (prev.menu !== menu) return null;
    const still = this.pace.hurried();
    const parts = all(host, PART);
    const tops = new Map(parts.map((part) => [part as Element, part.getBoundingClientRect().top]));
    if (!still && !prefersReducedMotion()) {
      const going = sameDay ? parts.filter(({ dataset }) => dataset.meal !== undefined && !order?.includes(dataset.meal)) : all(host, "[data-day]");
      this.ghosts = going.map((el) => leaveBehind(el, sameDay ? host : el.parentElement!));
    }
    return { tops, still };
  }

  componentDidUpdate(prev: DaySwapProps, _state: unknown, before: DayBefore | null) {
    const host = this.host.current;
    if (!before || !host) return;
    const isGhost = (el: HTMLElement) => this.ghosts.some((ghost) => ghost.contains(el));
    const parts = all(host, PART).filter((el) => !isGhost(el));
    const sameDay = prev.day === this.props.day;
    const changing = sameDay ? parts.filter((part) => !before.tops.has(part)) : all(host, "[data-day]").filter((el) => !isGhost(el));
    [...parts, ...changing].forEach(settle);
    if (before.still) return;
    const tops = parts.map((part) => part.getBoundingClientRect().top);
    parts.forEach((part, i) => {
      const top = before.tops.get(part);
      if (top !== undefined) glideFrom(part, 0, top - tops[i]!);
    });
    const at = (day: Weekday | null) => (day === null ? -1 : WEEKDAYS.indexOf(day));
    const side = sameDay ? 0 : at(this.props.day) < at(prev.day) ? -1 : 1;
    // Una comida que se agrega no reemplaza a otra: esperar sería mostrar un hueco.
    const wait = this.ghosts.length > 0 ? DAY.wait : 0;
    for (const el of changing) arrive(el, { x: side * DAY.travel, y: 0, blur: DAY.blur }, wait);
    for (const ghost of this.ghosts) leave(ghost, { x: side * -DAY.travel, y: 0, blur: DAY.blur }, DAY.leave);
  }

  render() {
    return (
      <div ref={this.host} className={this.props.className}>
        {this.props.children}
      </div>
    );
  }
}
