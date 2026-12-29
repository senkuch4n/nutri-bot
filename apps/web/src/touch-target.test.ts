// Toques en el celular: `.touch-target` (globals.css) agranda el área de toque con un ::after absoluto. Si el
// elemento no está posicionado, esa área se mide contra un ancestro, tapa la primera pantalla y se queda con todos
// los toques (tocar "Nuevo servicio" abría "Editar"). Este test lee el código, junta las clases de cada elemento con
// `touch-target` y busca en el CSS compilado qué `position` le queda; si alguno queda sin posicionar, lo nombra.
import { readFileSync, readdirSync } from "node:fs";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import postcss, { type AtRule } from "postcss";
import tailwindcss from "tailwindcss";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import tailwindConfig from "../tailwind.config";
import { cn } from "./lib/utils";

const SRC = fileURLToPath(new URL(".", import.meta.url));
const POSITIONED = ["relative", "absolute", "fixed", "sticky"];

/** Clases de un elemento en una de sus ramas; `at` es dónde está escrito `touch-target`. */
type ClassList = { classes: string; at?: string };

const parse = (path: string, source: string) =>
  ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

function visit(node: ts.Node, fn: (node: ts.Node) => void): void {
  fn(node);
  ts.forEachChild(node, (child) => visit(child, fn));
}

const isText = (node: ts.Node): node is ts.StringLiteral | ts.TemplateLiteralToken =>
  ts.isStringLiteral(node) || ts.isTemplateLiteralToken(node);

/** Listas de clases que puede dar una expresión, una por rama. Sigue las constantes del archivo y cn(); lo que no
 *  se lee acá (props, constantes importadas) no suma clases. */
function classLists(node: ts.Node | undefined): ClassList[] {
  const none: ClassList[] = [{ classes: "" }];
  if (!node) return none;
  const file = node.getSourceFile();
  if (isText(node)) {
    const line = file.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    return [{ classes: node.text, at: /(^|\s)touch-target(\s|$)/.test(node.text) ? `${file.fileName}:${line}` : undefined }];
  }
  if (ts.isIdentifier(node)) {
    let value: ts.Node | undefined;
    visit(file, (n) => {
      if (ts.isVariableDeclaration(n) && n.name.getText() === node.text) value ??= n.initializer;
    });
    return classLists(value);
  }
  if (ts.isConditionalExpression(node)) return [...classLists(node.whenTrue), ...classLists(node.whenFalse)];
  if (ts.isBinaryExpression(node)) return [...none, ...classLists(node.right)]; // condición && "clases"
  if (ts.isJsxExpression(node) || ts.isParenthesizedExpression(node)) return classLists(node.expression);
  if (ts.isCallExpression(node) && node.expression.getText() === "cn") {
    return node.arguments.map((arg) => classLists(arg)).reduce(
      (all, next) => all.flatMap((a) => next.map((b) => ({ classes: `${a.classes} ${b.classes}`.trim(), at: a.at ?? b.at }))),
      none,
    );
  }
  return none;
}

/** Los elementos del archivo con `touch-target`. Un texto que ningún elemento usa ahí (cva, constante exportada) va solo. */
function touchTargets(file: ts.SourceFile): Required<ClassList>[] {
  const elements: ClassList[] = [];
  const texts: ClassList[] = [];
  visit(file, (node) => {
    if (ts.isJsxAttribute(node) && node.name.getText() === "className") elements.push(...classLists(node.initializer));
    if (isText(node)) texts.push(...classLists(node));
  });
  const used = new Set(elements.map((e) => e.at));
  return [...elements, ...texts.filter((t) => !used.has(t.at))].filter((l): l is Required<ClassList> => l.at !== undefined);
}

/** [clase, position] en el orden del CSS compilado con esas clases, para un celular (puntero grueso). */
async function compilePositions(classes: string[]): Promise<[string, string][]> {
  const path = join(SRC, "app", "globals.css");
  const content = [{ raw: classes.join(" ") }];
  const { root } = await postcss([tailwindcss({ ...tailwindConfig, content })]).process(readFileSync(path, "utf8"), { from: path });
  const found: [string, string][] = [];
  root.walkRules(/^\.[\w-]+$/, (rule) => {
    const media = rule.parent?.type === "atrule" ? (rule.parent as AtRule).params : "";
    if (media !== "" && media !== "(pointer: coarse)") return;
    rule.walkDecls("position", (decl) => void found.push([rule.selector.slice(1), decl.value]));
  });
  return found;
}

const uses = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((path) => /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path))
  .sort()
  .map((path) => [path.split(sep).join("/"), readFileSync(join(SRC, path), "utf8")] as const)
  .filter(([, source]) => source.includes("touch-target"))
  .flatMap(([path, source]) => touchTargets(parse(path, source)));

const compiled = await compilePositions([...uses.map((use) => use.classes), ...POSITIONED]);
/** La `position` que queda: son todas reglas de una clase, así que gana la que está después. */
const positionOf = (classes: string) => {
  const own = cn(classes).split(" ");
  return compiled.filter(([name]) => own.includes(name)).at(-1)?.[1] ?? "";
};

describe("touch-target: el área de toque no se sale de su control", () => {
  it("junta las clases de cada elemento: constantes, cn() y ramas (autoprueba)", () => {
    const found = touchTargets(parse("x.tsx", `
      const CHIP = "touch-target px-3";
      export const CLOSE = "touch-target absolute";
      const plain = <a className="touch-target" />;
      const chip = <a className={cn(CHIP, "relative")} />;
      const tab = <a className={cn("p-1", small ? "touch-target" : "relative", active && "fixed")} />;
    `));
    expect(found).toEqual([
      { at: "x.tsx:4", classes: "touch-target" },
      { at: "x.tsx:2", classes: "touch-target px-3 relative" },
      { at: "x.tsx:6", classes: "p-1 touch-target" },
      { at: "x.tsx:6", classes: "p-1 touch-target fixed" },
      { at: "x.tsx:3", classes: "touch-target absolute" },
    ]);
  });

  it("todo elemento con touch-target queda posicionado en el celular", () => {
    const unpositioned = uses.filter((use) => !POSITIONED.includes(positionOf(use.classes))).map((use) => use.at);
    expect([...new Set(unpositioned)], "su área de toque se mide contra un ancestro y tapa otros controles").toEqual([]);
  });

  it("la posición propia gana: la X de los diálogos sigue absolute", () => {
    const closeX = uses.find((use) => use.at.startsWith("components/primitives/dialog.tsx:"));
    expect(positionOf(closeX!.classes)).toBe("absolute");
    expect(POSITIONED.map((position) => positionOf(`touch-target ${position}`))).toEqual(POSITIONED);
  });
});
