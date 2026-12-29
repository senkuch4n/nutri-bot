"use client";

import { useCallback, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { m, useReducedMotionConfig } from "motion/react";

/** Lo que tarda la plata en llegar: el total cambia en ese instante. */
export const FLIGHT_MS = 460;
/** «Cobrar todos» manda pocas: más taparían el número. */
const MAX_FLIGHTS = 5;
const STAGGER_MS = 45;

interface Flight {
  id: number;
  label: string;
  delay: number;
  from: { x: number; y: number };
  to: { x: number; y: number };
}

function centerOf(el: Element) {
  const box = el.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

/** La plata que va de la fila cobrada al total. `launch` avisa cuando llega (enseguida con movimiento reducido). */
export function useMoneyFlight() {
  const reduced = useReducedMotionConfig();
  const [flights, setFlights] = useState<Flight[]>([]);
  const nextId = useRef(0);

  const launch = useCallback(
    (sources: { el: Element; label: string }[], target: Element | null, onLand: () => void) => {
      if (reduced || !target || sources.length === 0) {
        onLand();
        return;
      }
      const to = centerOf(target);
      // Con el total fuera de pantalla, la plata se va por el borde de arriba.
      to.y = Math.max(-40, to.y);
      const batch = sources
        .slice(0, MAX_FLIGHTS)
        .map(({ el, label }, i): Flight => ({ id: nextId.current++, label, delay: i * STAGGER_MS, from: centerOf(el), to }));
      setFlights((list) => [...list, ...batch]);
      window.setTimeout(onLand, FLIGHT_MS);
    },
    [reduced],
  );

  const layer =
    flights.length > 0
      ? createPortal(
          <div aria-hidden className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
            {flights.map((f) => (
              <m.span
                key={f.id}
                className="absolute left-0 top-0"
                initial={{ x: f.from.x, y: f.from.y }}
                animate={{ x: f.to.x, y: f.to.y }}
                transition={{
                  // Distinta curva en cada eje: el camino sale en arco.
                  x: { duration: FLIGHT_MS / 1000, delay: f.delay / 1000, ease: [0.5, 0, 0.6, 1] },
                  y: { duration: FLIGHT_MS / 1000, delay: f.delay / 1000, ease: [0.3, 0, 0.2, 1] },
                }}
                onAnimationComplete={() => setFlights((list) => list.filter((x) => x.id !== f.id))}
              >
                <m.span
                  className="block -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full bg-[var(--brand)] px-3.5 py-1.5 text-callout font-medium tabular-nums text-white shadow-[0_10px_24px_-10px_oklch(0.35_calc(0.1*var(--brand-chroma))_var(--brand-hue)/0.7)]"
                  initial={{ scale: 0.7 }}
                  animate={{ scale: [0.7, 1.06, 1, 0.92] }}
                  transition={{ duration: FLIGHT_MS / 1000, delay: f.delay / 1000, times: [0, 0.3, 0.7, 1] }}
                >
                  {f.label}
                </m.span>
              </m.span>
            ))}
          </div>,
          document.body,
        )
      : null;

  return { launch, layer };
}
