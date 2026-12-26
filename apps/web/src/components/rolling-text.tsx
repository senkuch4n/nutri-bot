"use client";

import { AnimatePresence, m } from "motion/react";
import { springs } from "@/lib/motion";

/** Texto que, al cambiar, sube y deja entrar al nuevo desde abajo. */
export function RollingText({ text }: { text: string }) {
  return (
    <span className="relative inline-flex">
      <AnimatePresence initial={false} mode="popLayout">
        <m.span
          key={text}
          className="whitespace-nowrap"
          initial={{ opacity: 0, y: "50%" }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: "-50%" }}
          transition={springs.standard}
        >
          {text}
        </m.span>
      </AnimatePresence>
    </span>
  );
}
