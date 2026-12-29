// Una receta del recetario como ficha del lienzo: título, foto, ingredientes y pasos, cada uno suelto para moverlo y editarlo.
// Es una copia: lo que se cambia acá no toca la receta. La letra es la más grande con la que entra en una hoja; si ni la más
// chica alcanza, sigue en otra.
import {
  FREE_LIMITS, FREE_LIST_INDENT, FREE_PAGE, cleanFreeText, layoutFreeText,
  type FreeBackground, type FreeElement, type FreeText, type HexColor,
} from "@nutri-bot/core/document-design";
import { formatIngredientAmount, portionSizeText, recipePhotoCreditText, recipeSourceText, recipeSteps, recipeYieldText } from "@nutri-bot/core";
import { INK, paperDraft, textDraft } from "./presets";

export type SheetRecipe = {
  name: string;
  yieldPortions: number | null;
  portionHousehold: string | null;
  ingredients: readonly { name: string; household: string | null; grams: number | null; noQuantity: boolean }[];
  preparation: string | null;
  tips: string | null;
  sourceName: string | null;
  photoCredit: string | null;
};
export type SheetPhoto = { id: string; width: number; height: number };
/** Ancho de un texto en la letra de la ficha. */
export type SheetMeasure = (text: string, size: number, bold: boolean) => number;

const MARGIN = 36;
const WIDTH = FREE_PAGE.width - MARGIN * 2;
const BOTTOM = FREE_PAGE.height - 52;
const BETWEEN = 22;
/** Lo que la cinta sobresale de su papel. */
const TAPE_OVER = 17;
const NOTE_WIDTH = 262;
const SIZES = [15, 14, 13, 12, 11] as const;
const SPLIT_SIZE = 14;
/** Mejor en un renglón, aunque sea algo más chico. */
const TITLE_SIZES = [[44, 1], [40, 1], [36, 1], [44, 2], [38, 2], [32, 2], [27, 2], [23, 2]] as const;
/** Donde empieza a escribirse en la hoja de renglones: pasado el margen, con el número antes. */
const LINED_TEXT = 41;

type Place = { x: number; y: number; w: number; size: number };
type Card = {
  lines: readonly string[];
  /** Lo que ocupa el papel sin renglones escritos, y el ancho que queda para escribir. */
  frame: (size: number) => { top: number; bottom: number; row: number };
  textWidth: (w: number, size: number) => number;
  list: FreeText["list"];
  /** `from`: por qué renglón va, cuando la tarjeta se reparte en varias hojas. */
  draw: (at: Place, lines: readonly string[], rows: number, from: number) => FreeElement[];
};

const oneLine = (value: string) => cleanFreeText(value).replace(/[^\S\u00A0]+/g, " ").trim();
/** «320 g» no se corta entre el número y su medida. */
const together = (amount: string) => amount.replace(/(\p{N}) (?=\p{L})/gu, "$1\u00A0");
/** Un renglón larguísimo se parte: tiene que entrar en una hoja. */
const clean = (lines: readonly string[]) => lines.map(oneLine).filter(Boolean).flatMap((line) => line.match(/.{1,1200}/gu) ?? []);

/** Tinta que se lee sobre el color de la hoja. */
function inkOn(hex: HexColor): HexColor {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.299 * r! + 0.587 * g! + 0.114 * b! < 140 ? "#FFFFFF" : INK;
}

/** Lo que va en cada hoja, en orden: la primera es la del título. */
export function recipeSheet(recipe: SheetRecipe, photo: SheetPhoto | null, background: FreeBackground, measure: SheetMeasure, newId: () => string): FreeElement[][] {
  const ink = background.assetId ? INK : inkOn(background.color);
  const text = (x: number, y: number, w: number, value: string, over: Partial<FreeText>, group?: string): FreeText => ({ ...textDraft(value, w, over), id: newId(), x, y, ...(group && { group }) });
  const paper = (kind: Parameters<typeof paperDraft>[0], x: number, y: number, w: number, h: number, group: string, over: object = {}): FreeElement => ({ ...paperDraft(kind), ...over, id: newId(), x, y, w, h, group });
  const rowsOf = (lines: readonly string[], w: number, size: number, list: FreeText["list"], bold = false) =>
    lines.length ? layoutFreeText({ text: lines.join("\n"), size, list, align: "left", w }, (t) => measure(t, size, bold)).length : 0;

  // ─── Tarjetas ────────────────────────────────────────────────────────────────
  const ingredients: Card = {
    lines: clean(recipe.ingredients.map((i) => {
      const amount = i.noQuantity ? "a gusto" : formatIngredientAmount(i);
      return amount ? `${oneLine(i.name)}: ${together(amount)}` : i.name;
    })),
    list: "bullet",
    frame: (size) => ({ top: TAPE_OVER + 32, bottom: 26, row: size * 1.5 }),
    textWidth: (w) => w - 48,
    draw({ x, y, w, size }, lines, rows, from) {
      const group = newId();
      const { top, bottom, row } = this.frame(size);
      const h = rows * row;
      const label = from ? "Ingredientes (sigue)" : "Ingredientes";
      const tape = Math.min(w - 40, measure(label, 17, true) + 44);
      const tapeX = x + (w - tape) / 2;
      return [
        paper("note", x, y + TAPE_OVER, w, top - TAPE_OVER + h + bottom, group),
        paper("tape", tapeX, y, tape, 34, group, { rotation: -2 }),
        text(tapeX, y + 5, tape, label, { size: 17, bold: true, align: "center", lineHeight: 1.4 }, group),
        { ...text(x + 24, y + top, w - 48, lines.join("\n"), { size, list: "bullet", lineHeight: 1.5 }, group), h },
      ];
    },
  };
  const lined = (size: number) => Math.round(size * 1.57 * 2) / 2;
  const steps: Card = {
    lines: clean(recipeSteps(recipe.preparation)),
    list: "number",
    // Los renglones del papel empiezan en el segundo; lo escrito apoya en ellos desde el tercero.
    frame: (size) => ({ top: lined(size) * 2.5 - 3.5 - size * 0.388, bottom: lined(size) * 1.3 + size * 0.388, row: lined(size) }),
    textWidth: (w, size) => w - LINED_TEXT - 22 + FREE_LIST_INDENT.number * size,
    draw({ x, y, w, size }, lines, rows, from) {
      const group = newId();
      const { top, bottom, row } = this.frame(size);
      const h = rows * row;
      const indent = FREE_LIST_INDENT.number * size;
      // Lo que sigue en otra hoja no puede ser una lista: volvería a empezar en 1.
      const body = from
        ? { ...text(x + LINED_TEXT, y + top, this.textWidth(w, size) - indent, lines.map((line, i) => `${from + i + 1}. ${line}`).join("\n"), { size, lineHeight: row / size }, group), h }
        : { ...text(x + LINED_TEXT - indent, y + top, this.textWidth(w, size), lines.join("\n"), { size, list: "number", lineHeight: row / size }, group), h };
      return [
        paper("lined", x, y, w, top + h + bottom, group, { gap: row }),
        text(x + LINED_TEXT, y + row * 2 - 31, w - LINED_TEXT - 22, from ? "Preparación (sigue)" : "Preparación", { size: 19, bold: true }, group),
        body,
      ];
    },
  };
  const tips: Card = {
    lines: clean((recipe.tips ?? "").split(/\r?\n/)),
    list: "none",
    frame: (size) => ({ top: 42, bottom: 28, row: size * 1.45 }),
    textWidth: (w) => w - 44,
    draw({ x, y, w, size }, lines, rows, from) {
      const group = newId();
      const { top, bottom, row } = this.frame(size);
      const h = rows * row;
      return [
        paper("torn", x, y, w, top + h + bottom, group, { color: "#FBF6E9" }),
        text(x + 22, y + 14, w - 44, from ? "Tips (sigue)" : "Tips", { size: 16, bold: true }, group),
        { ...text(x + 22, y + top, w - 44, lines.join("\n"), { size, lineHeight: 1.45 }, group), h },
      ];
    },
  };
  const heightOf = (card: Card, w: number, size: number) => {
    const { top, bottom, row } = card.frame(size);
    return top + rowsOf(card.lines, card.textWidth(w, size), size, card.list) * row + bottom;
  };

  // ─── Encabezado ──────────────────────────────────────────────────────────────
  const title = oneLine(recipe.name) || "Receta";
  const [titleSize] = TITLE_SIZES.find(([size, rows]) => rowsOf([title], WIDTH, size, "none", true) <= rows) ?? TITLE_SIZES.at(-1)!;
  const titleHeight = rowsOf([title], WIDTH, titleSize, "none", true) * titleSize * 1.05;
  const head: FreeElement[] = [{ ...text(MARGIN, 32, WIDTH, title, { size: titleSize, bold: true, lineHeight: 1.05, color: ink }), h: titleHeight }];
  let start = 32 + titleHeight + 8;
  const about = oneLine([recipeYieldText(recipe.yieldPortions), portionSizeText(recipe.portionHousehold)].filter(Boolean).join(" · "));
  if (about) {
    const rows = rowsOf([about], WIDTH, 14, "none");
    head.push({ ...text(MARGIN, start, WIDTH, about, { size: 14, color: ink }), h: rows * 14 * 1.4 });
    start += rows * 14 * 1.4;
  }
  start += 14;

  const picture = (x: number, y: number, w: number, maxH: number): Extract<FreeElement, { type: "image" }> => {
    const k = Math.min(w / photo!.width, maxH / photo!.height);
    const [pw, ph] = [photo!.width * k, photo!.height * k];
    return { id: newId(), type: "image", assetId: photo!.id, x: x + (w - pw) / 2, y, w: pw, h: ph, rotation: 2, opacity: 1, radius: 6, flip: false };
  };

  // ─── Reparto ─────────────────────────────────────────────────────────────────
  /** Sin foto y con poco texto: los ingredientes al lado de los pasos. */
  function sideBySide(size: number): FreeElement[][] | null {
    const left = 208;
    const right = WIDTH - left - 16;
    const h = Math.max(heightOf(ingredients, left, size), TAPE_OVER + heightOf(steps, right, size));
    const tipsHeight = tips.lines.length ? BETWEEN + heightOf(tips, WIDTH, size) : 0;
    if (start + h + tipsHeight > BOTTOM) return null;
    const put = (card: Card, x: number, y: number, w: number) => card.draw({ x, y, w, size }, card.lines, rowsOf(card.lines, card.textWidth(w, size), size, card.list), 0);
    return [[...head, ...put(ingredients, MARGIN, start, left), ...put(steps, MARGIN + left + 16, start + TAPE_OVER, right), ...(tipsHeight ? put(tips, MARGIN, start + h + BETWEEN, WIDTH) : [])]];
  }

  /** Una tarjeta abajo de la otra; la que no entra sigue en otra hoja. */
  function stacked(size: number): FreeElement[][] {
    const pages: FreeElement[][] = [[...head]];
    let y = start;
    /** Cuántos renglones de la lista entran en ese alto. Los pasos que siguen de otra hoja llevan el número escrito. */
    const fit = (card: Card, w: number, from: number, room: number): { count: number; rows: number } => {
      const { top, bottom, row } = card.frame(size);
      let [count, rows, chars] = [0, 0, 0];
      for (const [i, line] of card.lines.slice(from).entries()) {
        const manual = from > 0 && card.list === "number";
        const value = manual ? `${from + i + 1}. ${line}` : line;
        const width = card.textWidth(w, size) - (manual ? FREE_LIST_INDENT.number * size : 0);
        const more = rowsOf([value], width, size, manual ? "none" : card.list);
        if (top + (rows + more) * row + bottom > room || chars + value.length + 1 > FREE_LIMITS.textMax) break;
        [count, rows, chars] = [count + 1, rows + more, chars + value.length + 1];
      }
      return { count, rows };
    };
    const place = (card: Card, w: number, from: number): { count: number; height: number } => {
      const { count, rows } = fit(card, w, from, BOTTOM - y);
      if (!count) return { count, height: 0 };
      const { top, bottom, row } = card.frame(size);
      pages.at(-1)!.push(...card.draw({ x: MARGIN, y, w, size }, card.lines.slice(from, from + count), rows, from));
      return { count, height: top + rows * row + bottom };
    };
    const next = () => {
      pages.push([]);
      y = MARGIN;
    };
    const flow = (card: Card, from = 0) => {
      // Si entera entra en una hoja nueva, no se la corta.
      const { count: here } = fit(card, WIDTH, from, BOTTOM - y);
      if (here < card.lines.length - from && y > MARGIN && fit(card, WIDTH, from, BOTTOM - MARGIN).count === card.lines.length - from) next();
      while (from < card.lines.length) {
        const { count, height } = place(card, WIDTH, from);
        from += count;
        if (count) y += height + BETWEEN;
        else if (y === MARGIN) break;
        if (from < card.lines.length) next();
      }
    };

    let done = 0;
    if (photo && ingredients.lines.length) {
      const { count, height } = place(ingredients, NOTE_WIDTH, 0);
      const shot = picture(MARGIN + NOTE_WIDTH + 18, y, WIDTH - NOTE_WIDTH - 18, 260);
      shot.y = y + Math.max(8, (Math.max(height, shot.h) - shot.h) / 2);
      pages[0]!.push(shot);
      y += Math.max(height, shot.h + 14) + BETWEEN;
      done = count;
      if (done < ingredients.lines.length) next();
    } else if (photo) {
      const shot = picture(MARGIN, y, WIDTH, 260);
      pages[0]!.push(shot);
      y += shot.h + BETWEEN;
    }
    flow(ingredients, done);
    flow(steps);
    flow(tips);
    return pages;
  }

  const beside = !photo && ingredients.lines.length > 0 && steps.lines.length > 0;
  let pages: FreeElement[][] | null = null;
  for (const size of SIZES) {
    pages = beside ? sideBySide(size) : null;
    if (!pages) {
      const down = stacked(size);
      if (down.length === 1) pages = down;
    }
    if (pages) break;
  }
  pages ??= stacked(SPLIT_SIZE);

  const credits = oneLine([recipeSourceText(recipe.sourceName), photo && recipePhotoCreditText(recipe.photoCredit)].filter(Boolean).join(" · "));
  if (credits) pages.at(-1)!.push(text(MARGIN, FREE_PAGE.height - 34, WIDTH, credits.slice(0, 300), { size: 9.5, color: ink }));
  return pages.map((els) => els.map((el) => ({ ...el, x: r2(el.x), y: r2(el.y), w: r2(el.w), h: r2(el.h) })));
}

const r2 = (v: number) => Math.round(v * 100) / 100;
