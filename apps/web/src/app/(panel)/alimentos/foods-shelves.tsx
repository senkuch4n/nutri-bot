"use client";

import { useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import type { FoodShelf } from "@nutri-bot/core";
import { foodGroupShortLabel } from "@/lib/food-groups";
import { isShortcut } from "../recetas/held-press";
import { whole, type FoodItem } from "./food-row";
import { LIGHTS, lightOf } from "./foods-lights";
import { useTravelingLine } from "./foods-line";
import { groupNameIn, nextShelf } from "./foods-shelf";
import { foodsText } from "./foods-view";

const PANEL = "alimentos-grupos";
const tabId = (i: number) => `alimentos-estante-${i}`;

/**
 * La portada: los estantes y, del que está en foco, sus grupos en grande. Arriba y abajo cambian de estante; a la derecha se entra a
 * sus grupos y a la izquierda se vuelve.
 */
export function FoodsShelves({
  shelves,
  shelf,
  onPick,
  onOpen,
  className,
}: {
  shelves: readonly FoodShelf<FoodItem>[];
  /** El nombre del que está en foco. */
  shelf: string;
  onPick: (shelf: string) => void;
  onOpen: (group: string) => void;
  className?: string;
}) {
  const list = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const at = Math.max(0, shelves.findIndex((s) => s.title === shelf));
  const groups = shelves[at]?.groups ?? [];
  useTravelingLine(list, shelf);

  // Los nombres suben o bajan según hacia dónde se fue; los primeros, al llegar, ya están en su lugar.
  const [step, setStep] = useState({ at, way: 0 });
  if (step.at !== at) setStep({ at, way: at > step.at ? 1 : -1 });

  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (isShortcut(e)) return;
    const tabs = [...(list.current?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])];
    const on = tabs.indexOf(document.activeElement as HTMLElement);
    const to = on < 0 ? null : nextShelf(e.key, on, tabs.length);
    if (to !== null) {
      onPick(shelves[to]!.title);
      tabs[to]?.focus({ preventScroll: true });
    } else if (on >= 0 && e.key === "ArrowRight") panel.current?.querySelector<HTMLElement>("[data-group]")?.focus({ preventScroll: true });
    else if (on < 0 && e.key === "ArrowLeft") tabs[at]?.focus({ preventScroll: true });
    else return;
    e.preventDefault();
  }

  return (
    <div className={`foods-home ${className ?? ""}`} onKeyDown={onKeyDown}>
      <div ref={list} role="tablist" aria-label="Estantes" aria-orientation="vertical" className="foods-shelves">
        {shelves.map(({ title }, i) => (
          <button
            key={title}
            type="button"
            role="tab"
            id={tabId(i)}
            aria-selected={i === at}
            aria-controls={PANEL}
            tabIndex={i === at ? 0 : -1}
            onClick={() => onPick(title)}
          >
            {i === at ? <span data-line aria-hidden /> : null}
            {title}
          </button>
        ))}
      </div>
      <div
        ref={panel}
        id={PANEL}
        role="tabpanel"
        aria-labelledby={tabId(at)}
        style={{ "--size": `${LIGHTS[lightOf(shelf)]!.size}rem`, "--way": step.way } as CSSProperties}
      >
        <ul key={shelf} className={step.way === 0 ? undefined : "foods-rise"}>
          {groups.map(({ group, foods }, i) => (
            <li key={group} data-cell style={{ "--i": i } as CSSProperties}>
              <button
                type="button"
                data-group={group}
                aria-label={`${foodGroupShortLabel(group)}, ${foodsText(foods.length)}`}
                onClick={() => onOpen(group)}
                className="foods-entry"
              >
                <b>{groupNameIn(group, shelf)}</b>
                <span>{whole.format(foods.length)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
