import type { ReactNode } from "react";

/** La píldora de las porciones: al leer cambia las cantidades y, al crear la receta, dice cuánto rinde. */
export const stepperClass = "flex items-center rounded-full bg-secondary p-0.5 more-contrast:outline more-contrast:outline-1 more-contrast:outline-input";

export function StepButton({ label, atLimit, onClick, children }: { label: string; atLimit: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={atLimit || undefined}
      onClick={onClick}
      className="press relative grid size-11 place-items-center rounded-full touch-target hover:bg-background focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring aria-disabled:opacity-40 aria-disabled:hover:bg-transparent lg:size-9 [&_svg]:size-4"
    >
      {children}
    </button>
  );
}
