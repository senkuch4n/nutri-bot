"use client";

import { Component, createRef, useEffect, useRef, type KeyboardEventHandler, type ReactNode, type RefObject } from "react";
import { animateSingleValue, m, useMotionValue, useReducedMotionConfig } from "motion/react";
import { easings } from "@/lib/design-tokens";
import { fades, springs } from "@/lib/motion";
import { arrival, springCurve } from "./recipes-motion";

const GLIDE = springCurve(springs.indicator);
const GROW = springCurve({ bounce: 0.15, visualDuration: 0.3 });
/** Lo que se va termina de irse antes de que otra llegue a su lugar. */
const LEAVE_MS = 110;
const WAIT_MS = 50;
/** Si hay otras deslizándose, lo nuevo espera a que pasen: nunca crece un texto debajo de otro. */
const CLEAR_MS = 200;
/** Safari viejo no conoce `linear()`, y con una curva inválida `animate` falla. */
const curve = (easing: string) => (CSS.supports("transition-timing-function", "linear(0, 1)") ? easing : easings.out);

interface Place {
  left: number;
  top: number;
  width: number;
  height: number;
}
type Seen = Map<string, { rect: Place; node: HTMLElement; visible: boolean }>;

/**
 * Los estantes. Cuando cambian los resultados (`stamp`), las recetas que quedan se deslizan hasta su nuevo lugar desde donde se las
 * ve, las que se van se achican en el suyo y las nuevas crecen. Se marca con `data-flip` a lo que participa.
 *
 * Es una clase porque hay que medir justo antes de que React toque la pantalla (getSnapshotBeforeUpdate). Mide todo,
 * pero anima solo lo que está a la vista: no cuesta más con una biblioteca grande.
 */
export class ShelfMotion extends Component<{
  stamp: string;
  className?: string;
  onKeyDown?: KeyboardEventHandler<HTMLElement>;
  children: ReactNode;
}> {
  private scroller = createRef<HTMLDivElement>();
  private content = createRef<HTMLDivElement>();
  private leaving = createRef<HTMLDivElement>();
  private running = new Map<HTMLElement, Animation>();

  private look(): Seen {
    const seen: Seen = new Map();
    const box = this.scroller.current!.getBoundingClientRect();
    const top = Math.max(0, box.top);
    const bottom = Math.min(window.innerHeight, box.bottom);
    for (const node of this.content.current!.querySelectorAll<HTMLElement>("[data-flip]")) {
      const at = node.getBoundingClientRect();
      // La que está creciendo se ve más chica: cuentan su centro y su tamaño entero.
      const [width, height] = [node.offsetWidth, node.offsetHeight];
      const rect = { left: at.left + (at.width - width) / 2, top: at.top + (at.height - height) / 2, width, height };
      seen.set(node.dataset.flip!, { rect, node, visible: at.bottom > top && at.top < bottom });
    }
    return seen;
  }

  getSnapshotBeforeUpdate(prev: { stamp: string }): Seen | null {
    return prev.stamp === this.props.stamp ? null : this.look();
  }

  componentDidUpdate(_props: unknown, _state: unknown, before: Seen | null) {
    if (!before) return;
    const scroller = this.scroller.current!;
    const ghosts = this.leaving.current!;
    for (const animation of this.running.values()) animation.cancel();
    this.running.clear();
    if (scroller.scrollHeight > scroller.clientHeight || scroller.scrollTop > 0) scroller.scrollTop = 0;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.content.current!.animate({ opacity: [0, 1] }, { duration: fades.fast.duration * 1000 });
      return;
    }

    const now = this.look();
    const origin = ghosts.getBoundingClientRect();
    const steps = [...now].map(([name, to]) => {
      const old = before.get(name);
      const far = old && Math.abs(old.rect.top - to.rect.top) > window.innerHeight;
      return { name, ...to, old, how: arrival(far ? undefined : old?.rect, to.rect) };
    });
    // Un título no viaja solo: si no se desliza ninguna receta, todo aparece junto en su lugar.
    const gliding = steps.some((s) => s.how === "glide" && s.node.tagName === "LI" && (s.visible || s.old!.visible));
    const wait = gliding ? CLEAR_MS : WAIT_MS;
    if (!gliding) for (const s of steps) if (s.how === "glide") s.how = "grow";
    let fresh = 0;
    for (const { name, rect, node, visible, old, how } of steps) {
      if (!visible && !(how === "glide" && old!.visible)) {
        if (how !== "grow") before.delete(name);
        continue;
      }
      if (how === "glide") {
        this.play(node, [{ transform: `translateY(${old!.rect.top - rect.top}px)` }, { transform: "none" }], GLIDE, WAIT_MS);
        before.delete(name);
      } else if (how === "still") {
        before.delete(name);
      } else {
        this.play(node, [{ transform: "scale(0.94)" }, { transform: "none" }], GROW, wait + Math.min(fresh, 8) * 18);
        node.animate({ opacity: [0, 1] }, { duration: 180, delay: wait + Math.min(fresh, 8) * 18, fill: "backwards", easing: "ease-out" });
        fresh += 1;
      }
    }
    for (const { rect, node, visible } of before.values()) {
      if (!visible) continue;
      // La que React ya sacó no la usa nadie más; la que sigue en otro lugar deja una copia.
      const ghost = node.isConnected ? (node.cloneNode(true) as HTMLElement) : node;
      for (const el of [ghost, ...ghost.querySelectorAll<HTMLElement>("[data-recipe], [data-flip]")]) {
        el.removeAttribute("data-flip");
        el.removeAttribute("data-recipe");
      }
      Object.assign(ghost.style, {
        position: "absolute",
        margin: "0",
        left: `${rect.left - origin.left}px`,
        top: `${rect.top - origin.top}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
      });
      ghost.inert = true;
      ghosts.append(ghost);
      ghost.animate({ opacity: [1, 0], transform: ["none", "scale(0.96)"] }, { duration: LEAVE_MS, easing: "ease-out", fill: "forwards" }).onfinish = () =>
        ghost.remove();
    }
  }

  private play(node: HTMLElement, frames: Keyframe[], { easing, ms }: { easing: string; ms: number }, delay: number) {
    const animation = node.animate(frames, { duration: ms, easing: curve(easing), delay, fill: "backwards" });
    this.running.set(node, animation);
    animation.onfinish = () => this.running.delete(node);
  }

  render() {
    return (
      <div ref={this.scroller} data-shelves onKeyDown={this.props.onKeyDown} className={this.props.className}>
        <Highlight stamp={this.props.stamp} className="relative isolate md:flex md:min-h-full md:flex-col" contentRef={this.content}>
          {this.props.children}
          <div ref={this.leaving} aria-hidden className="pointer-events-none absolute inset-0 [list-style:none]" />
        </Highlight>
      </div>
    );
  }
}

/** El fondo del renglón apuntado: es uno solo y se desliza de uno a otro, en lugar de prenderse y apagarse en cada uno. */
function Highlight({ stamp, contentRef, className, children }: { stamp: string; contentRef: RefObject<HTMLDivElement | null>; className: string; children: ReactNode }) {
  const mark = useRef<HTMLSpanElement>(null);
  const on = useRef<HTMLElement | null>(null);
  const reduced = useReducedMotionConfig();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const opacity = useMotionValue(0);

  // Cambiaron los resultados: lo que había debajo del puntero ya es otra cosa.
  useEffect(() => {
    on.current = null;
    animateSingleValue(opacity, 0, fades.fast);
  }, [stamp, opacity]);

  function move(target: HTMLElement | null) {
    const row = target?.closest<HTMLElement>("[data-recipe]") ?? null;
    if (row === on.current) return;
    const was = on.current;
    on.current = row;
    if (!row || !contentRef.current || !mark.current) {
      animateSingleValue(opacity, 0, fades.fast);
      return;
    }
    const base = contentRef.current.getBoundingClientRect();
    const at = row.getBoundingClientRect();
    const size = { width: `${row.offsetWidth}px`, height: `${row.offsetHeight}px` };
    // Entre un renglón y una tarjeta no hay de dónde deslizarse: se prende en su lugar.
    const same = was !== null && opacity.get() > 0.2 && mark.current.style.width === size.width && mark.current.style.height === size.height;
    Object.assign(mark.current.style, size);
    // El renglón puede estar apretado: su centro no se mueve.
    const left = at.left + (at.width - row.offsetWidth) / 2 - base.left;
    const top = at.top + (at.height - row.offsetHeight) / 2 - base.top;
    if (same && !reduced) {
      animateSingleValue(x, left, springs.indicator);
      animateSingleValue(y, top, springs.indicator);
    } else {
      x.jump(left);
      y.jump(top);
      opacity.jump(0);
    }
    animateSingleValue(opacity, 1, fades.fast);
  }

  return (
    <div
      ref={contentRef}
      className={className}
      onPointerOver={(e) => e.pointerType === "mouse" && move(e.target as HTMLElement)}
      onPointerLeave={() => move(null)}
    >
      <m.span ref={mark} data-highlight aria-hidden className="pointer-events-none absolute left-0 top-0 -z-10 rounded-[1.25rem] bg-muted" style={{ x, y, opacity }} />
      {children}
    </div>
  );
}
