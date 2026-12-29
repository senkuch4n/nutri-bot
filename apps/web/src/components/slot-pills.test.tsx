import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { SlotPills } from "./slot-pills";

const tz = "America/Argentina/Buenos_Aires";
const slots = ["2026-11-05T12:00:00.000Z", "2026-11-05T12:30:00.000Z", "2026-11-05T17:45:00.000Z"];

const render = (value: string, disabled = false) =>
  renderToStaticMarkup(<SlotPills slots={slots} value={value} onChange={vi.fn()} tz={tz} labelledBy="x" disabled={disabled} />);

describe("SlotPills", () => {
  it("muestra solo los horarios libres, en la zona de la profesional, con el elegido marcado", () => {
    const pills = render(slots[1]!).match(/<button[^>]*>[^<]*/g) ?? [];
    expect(pills.map((p) => p.replace(/<[^>]*>/, ""))).toEqual(["9:00", "9:30", "14:45"]);
    expect(pills.map((p) => p.includes('aria-checked="true"'))).toEqual([false, true, false]);
  });

  it("mientras se guarda no se puede cambiar", () => {
    expect(render(slots[0]!, true).match(/ disabled=""/g)).toHaveLength(3);
  });
});
