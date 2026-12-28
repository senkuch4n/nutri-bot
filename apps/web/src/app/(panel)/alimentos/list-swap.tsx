"use client";

import { Component, createRef, type ReactNode, type RefObject } from "react";
import { Pace, arrive, glideFrom, leave, leaveBehind, prefersReducedMotion, settle } from "@/lib/soft-focus";

/** Lo que tarda cada fila después de la anterior, en ms; las que siguen a la última llegan con ella. */
const STEP = 14;
const LAST = 10;
const ARRIVE = { x: 0, y: 8, blur: 8, wait: 60 };
const LEAVE = { x: 0, y: -4, blur: 8, ms: 170 };

/** Un nombre de grupo no viaja: cruzaría por encima de las filas. Se va y llega, con su cantidad nueva. */
export const GROUP = "grupo:";

interface Props {
  /** Las filas, en su orden (`data-row`); los nombres de grupo empiezan con GROUP. Otra lista es otro contenido. */
  rows: readonly string[];
  scroller: RefObject<HTMLElement | null>;
  /** Donde quedan las copias de las que se van: por debajo del encabezado y sin scroll. */
  layer: RefObject<HTMLElement | null>;
  children: ReactNode;
}
type Before = { tops: Map<string, number>; ghosts: HTMLElement[]; still: boolean };

/**
 * Al buscar, cambiar de estante o de orden: las filas que se van pierden el foco, las que llegan lo toman y las que siguen viajan a su
 * lugar. Solo se anima lo que se ve, así con cientos de alimentos cuesta lo mismo. Es una clase para mirar el DOM antes de que cambie.
 */
export class ListSwap extends Component<Props> {
  private host = createRef<HTMLDivElement>();
  private pace = new Pace();

  /** Las filas a la vista, con su lugar. */
  private seen(): { el: HTMLElement; id: string; top: number }[] {
    const view = this.props.scroller.current!.getBoundingClientRect();
    const seen = [];
    for (const el of this.host.current!.querySelectorAll<HTMLElement>("[data-row]")) {
      const { top, bottom } = el.getBoundingClientRect();
      if (top > view.bottom) break;
      if (bottom > view.top) seen.push({ el, id: el.dataset.row!, top });
    }
    return seen;
  }

  getSnapshotBeforeUpdate(prev: Props): Before | null {
    const { rows, layer, scroller } = this.props;
    if (prev.rows === rows || prev.rows.join() === rows.join() || !this.host.current || !layer.current || !scroller.current) return null;
    layer.current.replaceChildren();
    // Escribiendo rápido, cada letra se ve ya.
    if (this.pace.hurried()) return { tops: new Map(), ghosts: [], still: true };
    const next = new Set(rows);
    const seen = this.seen();
    const going = prefersReducedMotion() ? [] : seen.filter(({ id }) => id.startsWith(GROUP) || !next.has(id));
    return {
      tops: new Map(seen.map(({ id, top }) => [id, top])),
      ghosts: going.map(({ el }) => leaveBehind(el, layer.current!)),
      still: false,
    };
  }

  componentDidUpdate(_prev: Props, _state: unknown, before: Before | null) {
    if (!before) return;
    let order = 0;
    for (const { el, id, top } of this.seen()) {
      settle(el);
      if (before.still) continue;
      const from = id.startsWith(GROUP) ? undefined : before.tops.get(id);
      if (from !== undefined) glideFrom(el, 0, from - top);
      else arrive(el, ARRIVE, (before.ghosts.length > 0 ? ARRIVE.wait : 0) + Math.min(order++, LAST) * STEP);
    }
    for (const ghost of before.ghosts) leave(ghost, LEAVE, LEAVE.ms);
  }

  render() {
    return <div ref={this.host}>{this.props.children}</div>;
  }
}
