"use client";

import { useSearchParams } from "next/navigation";
import { Skeleton } from "@/components/primitives/skeleton";
import { frameProps, useLastShelf } from "./foods-frame";
import { readFoodsPlace } from "./foods-history";
import { FoodsLight } from "./foods-light";
import { lightOf } from "./foods-lights";
import { shelfOfGroup } from "./foods-shelf";
import "./alimentos.css";

/** Mientras llegan los alimentos: la misma superficie, ya con la luz del estante en el que se va a empezar. */
export function FoodsLoading({ shelf: saved }: { shelf: string | null }) {
  const place = readFoodsPlace(useSearchParams()?.toString() ?? "");
  const remembered = useLastShelf(saved);
  const shelf = place.group ? shelfOfGroup(place.group) : remembered;
  const light = shelf ? lightOf(shelf) : 0;
  const inside = Boolean(place.group || place.food || place.inactive);
  return (
    <div role="status" aria-busy="true" {...frameProps(light, inside)} data-row={inside ? "siblings" : undefined}>
      <span className="sr-only">Cargando…</span>
      <FoodsLight light={light} open={inside} />
      <div aria-hidden className="foods-bar">
        {inside ? null : <div className="foods-title text-[2.125rem] font-medium leading-[2.5625rem] tracking-[-0.022em]">Alimentos</div>}
      </div>
      {inside ? (
        <div className="foods-scroll">
          <div className="foods-list mt-14 space-y-6">
            {Array.from({ length: 12 }, (_, i) => (
              <Skeleton key={i} className="h-5 w-full" />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
