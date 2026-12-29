"use client";

import { Component, createRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Pace, arrive, leave, leaveBehind, prefersReducedMotion, settle } from "@/lib/soft-focus";

const SWAP = { travel: 10, blur: 12, leave: 190, wait: 60 };

type Before = { ghost: HTMLElement | null; still: boolean };

interface SoftSwapProps {
  /** Lugar de lo que se ve: cuando cambia, dice hacia qué lado se avanza. */
  index: number;
  /** Los hijos son paneles siempre montados, marcados con `data-panel={índice}`; sin esto, el contenido es uno que cambia. */
  panels?: boolean;
  className?: string;
  children: ReactNode;
}

/** Cambia un contenido por otro como en las apps de Apple: lo que se va pierde el foco mientras lo que llega lo toma. Es una
 *  clase porque hay que mirar el DOM justo antes de que React lo cambie: de ahí sale la copia que se desenfoca. */
export class SoftSwap extends Component<SoftSwapProps> {
  private host = createRef<HTMLDivElement>();
  private layer = createRef<HTMLDivElement>();
  private pace = new Pace();

  private shown(index: number): HTMLElement | null {
    const host = this.host.current;
    return (this.props.panels ? host?.querySelector<HTMLElement>(`:scope > [data-panel="${index}"]`) : host) ?? null;
  }

  getSnapshotBeforeUpdate(prev: SoftSwapProps): Before | null {
    const layer = this.layer.current;
    if (prev.index === this.props.index || !layer) return null;
    const still = this.pace.hurried();
    layer.replaceChildren();
    const going = this.shown(prev.index);
    return { ghost: still || !going || prefersReducedMotion() ? null : leaveBehind(going, layer), still };
  }

  componentDidUpdate(prev: SoftSwapProps, _state: unknown, before: Before | null) {
    const coming = before && this.shown(this.props.index);
    if (!coming) return;
    settle(coming);
    if (before.still) return;
    const side = this.props.index < prev.index ? -1 : 1;
    arrive(coming, { x: side * SWAP.travel, y: 0, blur: SWAP.blur }, SWAP.wait);
    if (before.ghost) leave(before.ghost, { x: side * -SWAP.travel, y: 0, blur: SWAP.blur }, SWAP.leave);
  }

  render() {
    return (
      <div className={cn("relative", this.props.className)}>
        {/* Las copias que se van. Recortada: la de un panel alto no estira la página. */}
        <div
          ref={this.layer}
          aria-hidden
          className={cn("pointer-events-none absolute inset-0", this.props.panels && "overflow-clip [overflow-clip-margin:1rem]")}
        />
        <div ref={this.host}>{this.props.children}</div>
      </div>
    );
  }
}
