import { describe, expect, it } from "vitest";
import { blockHeightPt, dropPlace, imageWidthPct, type ZoneBox } from "./canvas-geometry";

const header: ZoneBox = {
  zone: "header",
  row: true,
  box: { left: 0, top: 0, right: 500, bottom: 40 },
  blocks: [
    { left: 0, top: 5, right: 100, bottom: 35 },
    { left: 400, top: 5, right: 500, bottom: 35 },
  ],
};
const body: ZoneBox = {
  zone: "body",
  row: false,
  box: { left: 0, top: 60, right: 500, bottom: 300 },
  blocks: [
    { left: 0, top: 60, right: 500, bottom: 100 },
    { left: 0, top: 110, right: 500, bottom: 300 },
  ],
};
const footer: ZoneBox = { zone: "footer", row: true, box: { left: 0, top: 700, right: 500, bottom: 720 }, blocks: [] };
const all = [header, body, footer];

describe("dropPlace", () => {
  it("marks the gap between two blocks of the body", () => {
    expect(dropPlace({ x: 50, y: 95 }, all)).toEqual({ zone: "body", index: 1, line: { x: 0, y: 105, length: 500, vertical: false } });
  });
  it("places before the first and after the last", () => {
    expect(dropPlace({ x: 50, y: 70 }, all)).toMatchObject({ zone: "body", index: 0, line: { y: 55 } });
    expect(dropPlace({ x: 50, y: 290 }, all)).toMatchObject({ zone: "body", index: 2, line: { y: 305 } });
  });
  it("uses a vertical line in the header, by the horizontal position", () => {
    expect(dropPlace({ x: 200, y: 20 }, all)).toEqual({ zone: "header", index: 1, line: { x: 250, y: 5, length: 30, vertical: true } });
  });
  it("the empty space of the page belongs to the body, even near the footer", () => {
    expect(dropPlace({ x: 200, y: 650 }, all)).toMatchObject({ zone: "body", index: 2 });
  });
  it("an empty footer takes the block when the pointer is on it", () => {
    expect(dropPlace({ x: 200, y: 710 }, all)).toMatchObject({ zone: "footer", index: 0 });
  });
  it("goes to the closest zone that accepts the block when the body does not", () => {
    expect(dropPlace({ x: 200, y: 600 }, [header, footer])?.zone).toBe("footer");
    expect(dropPlace({ x: 200, y: 200 }, [header, footer])?.zone).toBe("header");
    expect(dropPlace({ x: 200, y: 200 }, [])).toBeNull();
  });
});

describe("imageWidthPct", () => {
  const base = { start: 40, available: 500, align: "left", side: "right" } as const;
  it("follows the edge that was grabbed", () => {
    expect(imageWidthPct({ ...base, dx: 20 })).toBe(44);
    expect(imageWidthPct({ ...base, align: "right", side: "left", dx: -20 })).toBe(44);
  });
  it("a centered image grows on both sides", () => {
    expect(imageWidthPct({ ...base, align: "center", dx: 10 })).toBe(44);
  });
  it("snaps to the usual widths and stays in range", () => {
    expect(imageWidthPct({ ...base, dx: 46 })).toBe(50);
    expect(imageWidthPct({ ...base, dx: 900 })).toBe(100);
    expect(imageWidthPct({ ...base, dx: -900 })).toBe(10);
    expect(imageWidthPct({ ...base, available: 0, dx: 10 })).toBe(40);
  });
});

describe("blockHeightPt", () => {
  it("converts pixels to points with the zoom and stays in range", () => {
    expect(blockHeightPt({ start: 16, dy: 30, scale: 1.5, min: 4, max: 120 })).toBe(36);
    expect(blockHeightPt({ start: 16, dy: -300, scale: 1.5, min: 4, max: 120 })).toBe(4);
  });
});
