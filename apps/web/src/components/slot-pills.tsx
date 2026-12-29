"use client";

import { formatInTimeZone } from "@nutri-bot/core";
import { ToggleGroup, ToggleGroupItem } from "@/components/primitives/toggle-group";
import { filledSurfaceClass } from "@/components/ui";

/** Horarios libres de un día, en píldoras. Los usan "Nuevo turno" y "Cambiar horario". */
export function SlotPills({
  slots,
  value,
  onChange,
  tz,
  labelledBy,
  disabled,
}: {
  /** Inicios libres (ISO), en orden. */
  slots: readonly string[];
  /** ISO elegido, o "" si ninguno. */
  value: string;
  onChange: (iso: string) => void;
  tz: string;
  labelledBy: string;
  disabled?: boolean;
}) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      value={value}
      // Tocar el elegido no lo suelta.
      onValueChange={(v) => {
        if (v) onChange(v);
      }}
      disabled={disabled}
      aria-labelledby={labelledBy}
      className="grid grid-cols-[repeat(auto-fill,minmax(4.25rem,1fr))] gap-1.5"
    >
      {slots.map((s) => (
        <ToggleGroupItem
          key={s}
          value={s}
          className={`${filledSurfaceClass} h-9 rounded-full border-transparent text-callout font-medium tabular-nums max-sm:h-11 data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground`}
        >
          {formatInTimeZone(new Date(s), tz, "H:mm")}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
