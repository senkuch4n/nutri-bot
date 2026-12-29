import { cn } from "@/lib/utils";

/** Prefijo del país (con el 9 de los celulares argentinos), el medio y los últimos cuatro dígitos. */
const PARTS = /^(\+\d{1,3} (?:9 )?)?(.+)(\d{4})$/;

/** Teléfono con el medio desenfocado, para que no se lea de pasada en la pantalla; se enfoca al apuntarlo.
 *  Es solo visual: el número completo sigue en el HTML (los lectores de pantalla lo leen entero). */
export function BlurredPhone({ label, className }: { label: string; className?: string }) {
  const [, prefix = "", middle, end] = PARTS.exec(label) ?? [];
  if (!middle) return <span className={cn("whitespace-nowrap tabular-nums", className)}>{label}</span>;
  return (
    <span className={cn("group/phone whitespace-nowrap tabular-nums", className)}>
      {prefix}
      <span className="inline-block whitespace-pre blur-[4px] transition-[filter] duration-300 ease-out-soft group-hover/phone:blur-none motion-reduce:transition-none">
        {middle}
      </span>
      {end}
    </span>
  );
}
