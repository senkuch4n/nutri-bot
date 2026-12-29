import { readFoodName } from "./food-reading";

/** Une los pasos de una receta con sus ingredientes, para decir cuánto va de cada uno donde se lo usa. */

/** Un pedazo del paso. `ingredient`: el lugar en la lista del que se nombra ahí, si corresponde decir su cantidad. */
export interface RecipeStepPart {
  text: string;
  ingredient: number | null;
}
export interface LinkedRecipeStep {
  parts: RecipeStepPart[];
  /** Todos los ingredientes que nombra el paso, en el orden de la lista. Vacío si no se sabe: "mezclar todo". */
  uses: number[];
}

/** Dicen cómo viene, no qué es: solas no alcanzan para reconocerlo. */
const NOT_ALONE =
  /^(?:de|con|al|en|y|rallad[oa]s?|cocid[oa]s?|picad[oa]s?|crud[oa]s?|enter[oa]s?|integral(?:es)?|descremad[oa]s?|arrollada|natural|amargo|fresc[oa]s?|light|girasol|oliva|parcialmente|pechuga|filetes?|jugo|semillas?|cherry|trigo|sin|para|piel)$/;
/** Se usa una parte, o el paso ya dice cuánto: el total estaría mal. */
const PARTIAL = /(?:(?:mitad|resto|parte|poco|pizca|chorrito)|[\d½¼¾⅓⅔]\s*[a-z]*\.?) de(?:l| la| los| las)? $/;

/** Nombra varios sin decir cuáles. */
const VAGUE = /(?<![a-z])(?:verduras|vegetales|frutas|semillas|ingredientes|tod[oa]s?)(?![a-z])/;
const SEASONING = /(?<![a-z])(?:condiment|especias)/;

/** Sin tildes ni mayúsculas, letra por letra: las posiciones siguen siendo las del texto. */
const plain = (text: string) =>
  text.replace(/[^\x00-\x7f]/g, (c) => {
    const base = c.normalize("NFD").charAt(0);
    return base.length === c.length ? base : c;
  }).toLowerCase();

/** Lo que queda igual en singular y en plural. */
const stem = (key: string) => key.replace(/([nlrd])es$/, "$1").replace(/s$/, "");

/** Las formas de nombrarlo. */
function keysOf(name: string): { phrases: string[]; words: string[] } {
  const all = plain(readFoodName(name).main.normalize("NFC")).match(/[a-z0-9]+/g) ?? [];
  const phrases = [all.length, 3, 2]
    .map((n) => all.slice(0, n).join(" ").replace(/(?: (?:de|del|la|el|en|con|al|y|a))+$/, ""))
    // Acortado a una sola palabra ya no es el nombre: va con las palabras sueltas.
    .filter((key, i) => key.length > 2 && !NOT_ALONE.test(key) && (i === 0 || key.includes(" ")));
  return { phrases: [...new Set(phrases.map(stem))], words: [...new Set(all.filter((w) => w.length > 3 && !NOT_ALONE.test(w)).map(stem))] };
}

/** Cómo se busca cada ingrediente, del nombre más largo al más corto. `sure`: no podría ser otro. */
function searches(names: readonly string[]): { key: string; at: number; sure: boolean }[] {
  const keys = names.map(keysOf);
  const count = (key: string, of: "phrases" | "words") => keys.filter((k) => k[of].includes(key)).length;
  return keys
    .flatMap(({ phrases, words }, at) => {
      const sure = (key: string) => (phrases.includes(key) ? count(key, "phrases") === 1 : count(key, "words") === 1);
      return [...new Set([...phrases, ...words])].map((key) => ({ key, at, sure: sure(key) }));
    })
    .sort((a, b) => b.key.length - a.key.length || Number(b.sure) - Number(a.sure));
}

export function linkRecipeSteps(
  steps: readonly string[],
  ingredients: readonly { name: string; grams: number | null; noQuantity: boolean }[],
): LinkedRecipeStep[] {
  const wanted = searches(ingredients.map(({ name }) => name)).map(({ key, at, sure }) => ({
    at,
    sure,
    // Solo letras, números y espacios: no hay nada que escapar.
    pattern: new RegExp(`(?<![a-z0-9])${key.replaceAll(" ", "\\s+")}(?:es|s|e)?(?![a-z0-9])`, "g"),
  }));
  const named = new Set<number>();
  return steps.map((raw) => {
    const step = raw.normalize("NFC");
    const text = plain(step);
    const hits: { from: number; to: number; at: number }[] = [];
    /** Lo que podría ser de cualquiera de los que comparten el nombre: cuenta para `uses`, sin cantidad. */
    const maybe: typeof hits = [];
    for (const { at, sure, pattern } of wanted) {
      for (const match of text.matchAll(pattern)) {
        const [from, to] = [match.index, match.index + match[0].length];
        if (!hits.some((hit) => from < hit.to && to > hit.from)) (sure ? hits : maybe).push({ from, to, at });
      }
    }
    hits.sort((a, b) => a.from - b.from);

    const parts: RecipeStepPart[] = [];
    let done = 0;
    for (const { from, to, at } of hits) {
      if (named.has(at)) continue;
      named.add(at);
      const { grams, noQuantity } = ingredients[at]!;
      if (noQuantity || !grams || PARTIAL.test(text.slice(0, from))) continue;
      if (from > done) parts.push({ text: step.slice(done, from), ingredient: null });
      parts.push({ text: step.slice(from, to), ingredient: at });
      done = to;
    }
    if (done < step.length) parts.push({ text: step.slice(done), ingredient: null });
    const uses = new Set([...hits, ...maybe].map(({ at }) => at));
    if (SEASONING.test(text)) ingredients.forEach(({ noQuantity }, at) => noQuantity && uses.add(at));
    return { parts, uses: VAGUE.test(text) ? [] : [...uses].sort((a, b) => a - b) };
  });
}
