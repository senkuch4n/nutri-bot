/**
 * Recetas ficticias para ver Recetas con contenido. Los ingredientes son alimentos de SARA 2, así que los macros salen
 * calculados de verdad; la base SARA 2 tiene que estar cargada.
 *
 *   npm run seed:recetas --workspace packages/db                 # carga (o vuelve a cargar) las recetas
 *   npm run seed:recetas --workspace packages/db -- --borrar     # las borra
 *
 * Todas las filas propias tienen un id que empieza con "demo-recetas-": solo toca esas. Si alguna ya se usa en un plan o
 * en una plantilla, no toca nada. Van sin foto. Solo corre contra localhost.
 */
import { pathToFileURL } from "node:url";
import type { Prisma, RecipeMoment, RecipeStatus, RecipeTag, RecipeType } from "@prisma/client";
import { prisma } from "../index";
import { resolveLegacySchedulingScope } from "../domain/legacySchedulingScope";
import { assertLocalDatabase } from "./seed-panel";

const PREFIX = "demo-recetas-";

/** Clave de SARA 2 sin "sara2:" (null = texto libre), cómo se lee, gramos (null = cantidad necesaria) y medida casera. */
type DemoIngredient = [food: string | null, label: string, grams: number | null, household?: string];

export type DemoRecipe = {
  name: string;
  status?: RecipeStatus;
  type: RecipeType | null;
  moments: RecipeMoment[];
  tags?: RecipeTag[];
  yields: number | null;
  portion: string | null;
  ingredients: DemoIngredient[];
  steps: string[];
  tips?: string;
};

const OIL: DemoIngredient = ["t10:aceite-de-oliva", "Aceite de oliva", 15, "1 cda"];
const ONION: DemoIngredient = ["t01:cebolla-cruda", "Cebolla", 150, "1 unidad"];
const EGG = (n: number): DemoIngredient => ["t08:huevo-de-gallina-entero-crudo", n === 1 ? "Huevo" : "Huevos", n * 50, `${n} ${n === 1 ? "unidad" : "unidades"}`];
const SPICES = (label: string): DemoIngredient => [null, label, null];

export const RECIPES: DemoRecipe[] = [
  {
    name: "Tarta de zapallitos y ricota", type: "MAIN_DISH", moments: ["LUNCH", "DINNER"], tags: ["VEGETARIAN", "MEAL_PREP"], yields: 6, portion: "1 porción (1/6 de tarta)",
    ingredients: [
      ["t03:harina-de-trigo-integral-cruda", "Harina integral", 200, "1 ½ tazas"], ["t01:zapallito-crudo", "Zapallitos", 800, "4 unidades"], ["t06:ricota-descremada", "Ricota descremada", 300, "1 ¼ tazas"],
      ["t06:queso-muzzarella", "Muzzarella", 80, "4 fetas"], EGG(3), ONION, ["t10:aceite-de-girasol", "Aceite de girasol", 40, "4 cdas"], SPICES("Sal, pimienta y nuez moscada"),
    ],
    steps: ["Mezclar la harina con el aceite, una pizca de sal y agua tibia hasta formar una masa lisa. Dejar descansar 20 minutos.", "Rehogar la cebolla y los zapallitos en cubos hasta que pierdan el agua. Dejar entibiar.", "Mezclar las verduras con la ricota, los huevos y los condimentos.", "Estirar la masa en una tartera, sumar el relleno y cubrir con la muzzarella.", "Hornear a 180 °C durante 40 minutos."],
    tips: "Se conserva 3 días en la heladera o 2 meses en el freezer, ya porcionada.",
  },
  {
    name: "Albóndigas de lentejas", type: "MAIN_DISH", moments: ["LUNCH", "DINNER"], tags: ["VEGETARIAN", "MEAL_PREP"], yields: 4, portion: "5 albóndigas",
    ingredients: [["t03:lentejas-hervidas", "Lentejas cocidas", 500, "2 ½ tazas"], ["t03:avena-arrollada-cruda", "Avena arrollada", 80, "1 taza"], ["t01:zanahoria-cruda", "Zanahoria rallada", 120, "1 unidad"], ONION, EGG(1), ["t01:tomate-pure-de-tomate", "Puré de tomate", 400, "2 tazas"], OIL, SPICES("Ajo, perejil y comino")],
    steps: ["Pisar las lentejas y mezclarlas con la avena, la zanahoria, el huevo y los condimentos.", "Formar 20 albóndigas y llevarlas 30 minutos a la heladera.", "Dorar la cebolla, sumar el puré de tomate y cocinar 10 minutos.", "Cocinar las albóndigas en la salsa durante 15 minutos."],
    tips: "Se pueden freezar crudas, separadas entre sí.",
  },
  {
    name: "Pollo al limón con batatas", type: "MAIN_DISH", moments: ["LUNCH", "DINNER"], tags: ["GLUTEN_FREE", "MEAL_PREP"], yields: 4, portion: "1 pechuga chica y 1 taza de batatas",
    ingredients: [["t07:pollo-pechuga-sin-piel-crudo", "Pechuga de pollo", 600, "4 unidades chicas"], ["t03:batata-cruda", "Batatas", 700, "3 unidades"], ["t02:limon", "Limón", 100, "1 unidad"], ["t10:aceite-de-oliva", "Aceite de oliva", 30, "2 cdas"], SPICES("Romero, ajo y sal")],
    steps: ["Marinar el pollo con el jugo de limón, el ajo y el romero durante 30 minutos.", "Cortar las batatas en cubos y hornearlas con la mitad del aceite a 200 °C por 20 minutos.", "Sumar el pollo a la placa con el resto del aceite y cocinar 25 minutos más."],
  },
  {
    name: "Merluza al horno con puré de zapallo", type: "MAIN_DISH", moments: ["LUNCH", "DINNER"], tags: ["GLUTEN_FREE"], yields: 2, portion: "2 filetes y 1 taza de puré",
    ingredients: [["t09:merluza-cruda", "Filetes de merluza", 400, "4 unidades"], ["t01:zapallo-crudo", "Zapallo", 600, "½ unidad"], ["t01:tomate-crudo", "Tomate", 150, "1 unidad"], OIL, SPICES("Limón, perejil y sal")],
    steps: ["Hervir o cocinar al vapor el zapallo y pisarlo con la mitad del aceite.", "Disponer la merluza en una fuente con el tomate en rodajas, limón y perejil.", "Hornear a 200 °C durante 15 minutos y servir con el puré."],
  },
  {
    name: "Wok de arroz integral y vegetales", type: "MAIN_DISH", moments: ["LUNCH", "DINNER"], tags: ["VEGETARIAN", "GLUTEN_FREE", "MEAL_PREP"], yields: 3, portion: "1 plato hondo",
    ingredients: [["t03:arroz-integral-crudo", "Arroz integral", 210, "1 taza"], ["t01:brocoli-crudo", "Brócoli", 300, "1 planta"], ["t01:zanahoria-cruda", "Zanahoria", 150, "1 unidad"], ["t01:aji-rojo-morron-rojo-crudo", "Morrón rojo", 150, "1 unidad"], EGG(3), ["t10:aceite-de-girasol", "Aceite de girasol", 20, "2 cdas"], ["t11:semilla-de-sesamo", "Semillas de sésamo", 15, "1 cda"], SPICES("Jengibre y salsa de soja sin TACC")],
    steps: ["Cocinar el arroz y dejarlo enfriar.", "Saltear los vegetales a fuego fuerte con el jengibre durante 6 minutos.", "Correrlos a un costado, revolver los huevos y sumar el arroz.", "Terminar con la salsa de soja y el sésamo."],
  },
  {
    name: "Fideos integrales con salsa de espinaca", type: "MAIN_DISH", moments: ["LUNCH"], tags: ["VEGETARIAN"], yields: 2, portion: "1 plato",
    ingredients: [["t03:fideos-secos-integrales-fideos-secos-de-semola-y-harina-de-legumbres-crudos", "Fideos integrales", 160, "2 puñados"], ["t01:espinaca-cruda", "Espinaca", 300, "1 atado"], ["t06:queso-blanco-descremado-untable", "Queso blanco descremado", 100, "4 cdas"], ["t11:nuez", "Nueces", 20, "4 unidades"], ["t06:queso-reggianito", "Queso reggianito rallado", 15, "1 cda"], SPICES("Ajo y nuez moscada")],
    steps: ["Cocinar los fideos al dente y reservar un poco del agua.", "Saltear la espinaca con el ajo y procesarla con el queso blanco.", "Mezclar con los fideos y terminar con las nueces y el reggianito."],
  },
  {
    name: "Ensalada de quinoa, palta y tomates cherry", type: "SALAD", moments: ["LUNCH", "DINNER"], tags: ["VEGETARIAN", "GLUTEN_FREE"], yields: 2, portion: "1 bowl",
    ingredients: [["t03:quinoa-semilla-cruda", "Quinoa", 120, "¾ taza"], ["t02:palta", "Palta", 150, "1 unidad"], ["t01:tomates-cherry-crudos", "Tomates cherry", 200, "15 unidades"], ["t01:rucula-cruda", "Rúcula", 60, "2 puñados"], ["t10:aceite-de-oliva", "Aceite de oliva", 10, "2 cditas"], SPICES("Jugo de limón y sal")],
    steps: ["Lavar bien la quinoa, hervirla 15 minutos y dejarla enfriar.", "Mezclar con los tomates y la rúcula.", "Sumar la palta y condimentar recién al servir."],
    tips: "La quinoa cocida dura 4 días en la heladera.",
  },
  {
    name: "Ensalada tibia de garbanzos", type: "SALAD", moments: ["LUNCH", "DINNER"], tags: ["VEGETARIAN", "GLUTEN_FREE", "MEAL_PREP"], yields: 3, portion: "1 plato",
    ingredients: [["t03:garbanzos-hervidos", "Garbanzos cocidos", 450, "3 tazas"], ["t01:berenjena-cruda", "Berenjena", 300, "1 unidad"], ["t01:aji-rojo-morron-rojo-crudo", "Morrón", 150, "1 unidad"], ["t06:queso-de-cabra", "Queso de cabra", 60, "3 rodajas"], ["t10:aceite-de-oliva", "Aceite de oliva", 20, "4 cditas"], SPICES("Pimentón y comino")],
    steps: ["Asar la berenjena y el morrón en cubos a 200 °C por 25 minutos.", "Saltear los garbanzos con el pimentón y el comino.", "Mezclar todo y sumar el queso desgranado."],
  },
  {
    name: "Brócoli gratinado", type: "SIDE_DISH", moments: ["LUNCH", "DINNER"], tags: ["VEGETARIAN", "GLUTEN_FREE"], yields: 4, portion: "1 taza",
    ingredients: [["t01:brocoli-crudo", "Brócoli", 700, "2 plantas"], ["t06:queso-crema-entero-untable", "Queso crema", 100, "4 cdas"], ["t06:queso-en-hebras-light", "Queso en hebras light", 60, "½ taza"], SPICES("Nuez moscada y pimienta")],
    steps: ["Cocinar el brócoli al vapor durante 5 minutos.", "Mezclarlo con el queso crema y los condimentos.", "Cubrir con el queso en hebras y gratinar 10 minutos."],
  },
  {
    name: "Panqueques de avena y banana", type: "BREAKFAST", moments: ["BREAKFAST", "AFTERNOON_SNACK"], tags: ["VEGETARIAN"], yields: 2, portion: "3 panqueques",
    ingredients: [["t03:avena-arrollada-cruda", "Avena arrollada", 80, "1 taza"], ["t02:banana", "Banana", 120, "1 unidad"], EGG(2), ["t02:frutilla", "Frutillas", 150, "8 unidades"], SPICES("Canela y esencia de vainilla")],
    steps: ["Procesar la avena, la banana, los huevos y la canela.", "Cocinar porciones chicas en una sartén antiadherente, 2 minutos de cada lado.", "Servir con las frutillas."],
  },
  {
    name: "Avena nocturna con chía y arándanos", type: "BREAKFAST", moments: ["BREAKFAST"], tags: ["VEGETARIAN", "MEAL_PREP"], yields: 1, portion: "1 frasco",
    ingredients: [["t03:avena-arrollada-cruda", "Avena arrollada", 40, "½ taza"], ["t04:leche-parcialmente-descremada-fluida-sin-fortificacion", "Leche parcialmente descremada", 150, "¾ taza"], ["t05:yogur-entero-natural", "Yogur natural", 80, "3 cdas"], ["t11:semilla-de-chia", "Semillas de chía", 10, "1 cda"], ["t02:arandanos", "Arándanos", 60, "1 puñado"]],
    steps: ["Mezclar la avena, la leche, el yogur y la chía en un frasco.", "Dejar toda la noche en la heladera.", "Sumar los arándanos antes de comer."],
    tips: "Dura 3 días en la heladera: se pueden preparar varios frascos juntos.",
  },
  {
    name: "Hummus con bastones de zanahoria", type: "SNACK", moments: ["SNACK", "AFTERNOON_SNACK"], tags: ["VEGETARIAN", "GLUTEN_FREE"], yields: 4, portion: "3 cdas de hummus y 1 zanahoria",
    ingredients: [["t03:garbanzos-hervidos", "Garbanzos cocidos", 300, "2 tazas"], ["t01:zanahoria-cruda", "Zanahorias", 400, "4 unidades"], ["t10:aceite-de-oliva", "Aceite de oliva", 20, "4 cditas"], ["t11:semilla-de-sesamo", "Semillas de sésamo", 20, "2 cdas"], SPICES("Limón, ajo y comino")],
    steps: ["Procesar los garbanzos con el sésamo, el aceite, el limón y el ajo.", "Agregar agua de a poco hasta que quede cremoso.", "Servir con las zanahorias en bastones."],
  },
  {
    name: "Barritas de avena y maní", type: "SNACK", moments: ["SNACK"], tags: ["VEGETARIAN", "MEAL_PREP"], yields: 10, portion: "1 barrita",
    // Con un ingrediente en gramos y sin alimento: así se ve una receta con los macros incompletos.
    ingredients: [["t03:avena-arrollada-cruda", "Avena arrollada", 200, "2 ½ tazas"], ["t11:mantequilla-de-mani", "Mantequilla de maní", 100, "5 cdas"], ["t12:miel", "Miel", 80, "4 cdas"], ["t11:almendra", "Almendras picadas", 50, "½ taza"], [null, "Proteína de suero", 30, "1 medida"]],
    steps: ["Entibiar la miel con la mantequilla de maní.", "Mezclar con el resto de los ingredientes y presionar en un molde.", "Hornear 15 minutos a 170 °C, enfriar y cortar en 10."],
  },
  {
    name: "Pan integral de semillas", type: "BREAD_DOUGH", moments: ["BREAKFAST", "AFTERNOON_SNACK"], tags: ["VEGETARIAN", "MEAL_PREP"], yields: 14, portion: "1 rodaja",
    ingredients: [["t03:harina-de-trigo-integral-cruda", "Harina integral", 350, "2 ¾ tazas"], ["t03:harina-de-trigo-cruda", "Harina de trigo", 150, "1 ¼ tazas"], ["t03:levadura-fresca", "Levadura fresca", 20, "1 cubito"], ["t11:semilla-de-girasol", "Semillas de girasol", 30, "3 cdas"], ["t11:semilla-de-lino", "Semillas de lino", 30, "3 cdas"], ["t10:aceite-de-girasol", "Aceite de girasol", 20, "2 cdas"], SPICES("Sal y agua tibia")],
    steps: ["Disolver la levadura en agua tibia y esperar 10 minutos.", "Mezclar con las harinas, el aceite, la sal y las semillas. Amasar 10 minutos.", "Dejar levar 1 hora, dar forma y levar 30 minutos más.", "Hornear a 190 °C durante 35 minutos."],
    tips: "Freezar en rodajas y tostar directo del freezer.",
  },
  {
    name: "Mousse de cacao y palta", type: "DESSERT", moments: ["AFTERNOON_SNACK", "SNACK"], tags: ["VEGETARIAN", "GLUTEN_FREE"], yields: 3, portion: "1 vasito",
    ingredients: [["t02:palta", "Palta", 200, "1 unidad grande"], ["t02:banana", "Banana", 120, "1 unidad"], ["t13:cacao-amargo", "Cacao amargo", 25, "3 cdas"], ["t12:miel", "Miel", 20, "1 cda"], SPICES("Esencia de vainilla")],
    steps: ["Procesar todos los ingredientes hasta que quede una crema lisa.", "Repartir en 3 vasitos y enfriar 1 hora."],
  },
  {
    name: "Guiso de porotos y calabaza", status: "DRAFT", type: "MAIN_DISH", moments: ["LUNCH"], yields: null, portion: null,
    ingredients: [["t03:porotos-hervidos", "Porotos cocidos", 400, "2 tazas"], ["t01:zapallo-crudo", "Calabaza", 500, "½ unidad"], ONION, ["t01:tomate-pure-de-tomate", "Puré de tomate", 200, "1 taza"]],
    steps: ["Rehogar la cebolla, sumar la calabaza y el tomate.", "Agregar los porotos y cocinar 25 minutos."],
  },
  {
    name: "Muffins de manzana y canela", status: "DRAFT", type: "DESSERT", moments: [], tags: ["VEGETARIAN"], yields: 8, portion: "1 muffin",
    ingredients: [["t03:harina-de-trigo-integral-cruda", "Harina integral", 180, "1 ½ tazas"], ["t02:manzana-con-piel", "Manzana", 200, "1 unidad"], EGG(2), ["t12:azucar-morena-azucar-mascabo", "Azúcar mascabo", 60, "4 cdas"], ["t10:aceite-de-girasol", "Aceite de girasol", 40, "4 cdas"], SPICES("Canela y polvo de hornear")],
    steps: ["Batir los huevos con el azúcar y el aceite.", "Sumar la harina, la canela y la manzana en cubos.", "Hornear 25 minutos a 180 °C."],
  },
  {
    name: "Sopa crema de zanahoria", status: "ARCHIVED", type: "MAIN_DISH", moments: ["DINNER"], tags: ["VEGETARIAN", "GLUTEN_FREE"], yields: 4, portion: "1 plato hondo",
    ingredients: [["t01:zanahoria-cruda", "Zanahorias", 600, "5 unidades"], ["t03:papa-cruda", "Papa", 200, "1 unidad"], ONION, OIL, SPICES("Jengibre y sal")],
    steps: ["Rehogar la cebolla, sumar las verduras y cubrir con agua.", "Cocinar 25 minutos y procesar."],
  },
];

async function removeDemo(tx: Prisma.TransactionClient) {
  const own = { id: { startsWith: PREFIX } };
  const recipe = { recipe: own };
  const used = (await tx.planMealItem.count({ where: recipe })) + (await tx.templateMealItem.count({ where: recipe }));
  if (used > 0) throw new Error("Hay recetas de demo en planes o plantillas. Sacalas de ahí primero; no se tocó nada.");
  return (await tx.recipe.deleteMany({ where: own })).count;
}

async function writeRecipes(tx: Prisma.TransactionClient, now: Date) {
  const { tenantId } = (await resolveLegacySchedulingScope(tx)).scope;
  const keys = [...new Set(RECIPES.flatMap((r) => r.ingredients.flatMap(([food]) => (food ? [`sara2:${food}`] : []))))];
  const foods = await tx.food.findMany({ where: { sourceKey: { in: keys } }, select: { id: true, sourceKey: true } });
  const idByKey = new Map(foods.map((f) => [f.sourceKey, f.id]));
  const missing = keys.filter((k) => !idByKey.has(k));
  if (missing.length > 0) throw new Error(`Faltan alimentos de SARA 2: ${missing.join(", ")}`);

  for (const [i, r] of RECIPES.entries()) {
    const status = r.status ?? "PUBLISHED";
    await tx.recipe.create({
      data: {
        id: `${PREFIX}${String(i + 1).padStart(2, "0")}`,
        tenantId,
        name: r.name,
        status,
        type: r.type,
        moments: r.moments,
        tags: r.tags ?? [],
        yieldPortions: r.yields,
        portionHousehold: r.portion,
        preparation: r.steps.join("\n"),
        tips: r.tips ?? null,
        publishedAt: status === "DRAFT" ? null : now,
        ingredients: {
          create: r.ingredients.map(([food, label, grams, household], order) => ({
            order,
            foodId: food ? idByKey.get(`sara2:${food}`)! : null,
            label,
            grams,
            noQuantity: grams === null,
            household: household ?? null,
          })),
        },
      },
    });
  }
}

export async function seedRecetas(db: Pick<typeof prisma, "$transaction">, { remove = false, now = new Date() } = {}) {
  return db.$transaction(async (tx) => {
    const removed = await removeDemo(tx);
    if (!remove) await writeRecipes(tx, now);
    return removed;
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const remove = process.argv.includes("--borrar");
  Promise.resolve()
    .then(() => assertLocalDatabase(process.env.DATABASE_URL))
    .then(() => seedRecetas(prisma, { remove }))
    .then((removed) => console.log(remove ? `Se borraron ${removed} recetas de demo.` : `Listo: ${RECIPES.length} recetas de demo.`))
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
