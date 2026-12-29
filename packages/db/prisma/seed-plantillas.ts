/**
 * Plantillas de plan ficticias para ver Plantillas con contenido. Los ítems son alimentos de SARA 2, así que las kcal
 * salen calculadas de verdad; la base SARA 2 tiene que estar cargada. No usa recetas.
 *
 *   npm run seed:plantillas --workspace packages/db                 # carga las plantillas (si ya están, corta sin tocar nada)
 *   npm run seed:plantillas --workspace packages/db -- --borrar     # las borra
 *
 * Todas las filas propias tienen un id fijo que empieza con "demo-plantillas-": solo inserta y borra esos ids. Si a una
 * plantilla de demo le agregaron algo a mano, no la borra. Solo corre contra localhost.
 */
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import {
  WEEKDAYS, computeItemMacros, computeWeeklyTotals, measureItemGrams, pluralizeMeasureName,
  type TemplateImportHint, type Weekday,
} from "@nutri-bot/core";
import { planImportKey } from "@nutri-bot/core/plan-import";
import type { Food, MealMode, Prisma, TemplateOrigin, TemplateStatus } from "@prisma/client";
import { prisma } from "../index";
import { resolveLegacySchedulingScope } from "../domain/legacySchedulingScope";
import { assertLocalDatabase } from "./seed-panel";

const PREFIX = "demo-plantillas-";
const DAY = 86_400_000;

/** Claves de SARA 2 sin "sara2:". */
const FOODS = {
  acelga: "t01:acelga-hervida",
  morron: "t01:aji-rojo-morron-rojo-crudo",
  berenjena: "t01:berenjena-hervida",
  brocoli: "t01:brocoli-hervido",
  cebolla: "t01:cebolla-rehogada",
  chaucha: "t01:chaucha-fresca-hervida",
  espinaca: "t01:espinaca-hervida",
  lechuga: "t01:lechuga-cruda",
  pepino: "t01:pepino-crudo",
  rucula: "t01:rucula-cruda",
  tomate: "t01:tomate-crudo",
  pureTomate: "t01:tomate-pure-de-tomate-hervido",
  cherry: "t01:tomates-cherry-crudos",
  zanahoria: "t01:zanahoria-cruda",
  zapallito: "t01:zapallito-hervido",
  zapallo: "t01:zapallo-hervido",
  arandanos: "t02:arandanos",
  banana: "t02:banana",
  frutilla: "t02:frutilla",
  kiwi: "t02:kiwi",
  mandarina: "t02:mandarina",
  manzana: "t02:manzana-con-piel",
  naranja: "t02:naranja",
  palta: "t02:palta",
  pera: "t02:pera",
  arroz: "t03:arroz-blanco-hervido",
  arrozIntegral: "t03:arroz-integral-hervido",
  arrozYamani: "t03:arroz-yamani-hervido",
  avena: "t03:avena-arrollada-cruda",
  batata: "t03:batata-hervida",
  choclo: "t03:maiz-grano-entero-hervido",
  fideos: "t03:fideos-secos-hervidos",
  fideosArroz: "t03:fideos-de-arroz-sin-tacc-hervidos",
  fideosIntegrales: "t03:fideos-secos-integrales-fideos-secos-de-semola-y-harina-de-legumbres-hervidos",
  galletasArroz: "t03:galletas-de-arroz-sin-sal",
  garbanzos: "t03:garbanzos-hervidos",
  granola: "t03:granola",
  harinaMaiz: "t03:harina-de-maiz-cruda",
  lentejas: "t03:lentejas-hervidas",
  milanesaSoja: "t03:milanesa-de-soja-prefrita",
  noquis: "t03:noquis-de-papa-frescos-artesanal-hervidos",
  panSalvado: "t03:pan-de-salvado",
  panSemillas: "t03:pan-de-salvado-con-semillas",
  panSinSal: "t03:pan-frances-sin-sal",
  panSinTacc: "t03:pan-lactal-sin-tacc",
  papa: "t03:papa-hervida",
  porotos: "t03:porotos-hervidos",
  prepizza: "t03:masa-de-prepizza-de-panaderia-o-envasada",
  quinoa: "t03:quinoa-semilla-hervida",
  tofu: "t03:tofu",
  leche: "t04:leche-parcialmente-descremada-fluida-sin-fortificacion",
  yogur: "t05:yogur-entero-natural",
  yogurFrutasCereales: "t05:yogur-descremado-con-frutas-y-cereales",
  quesoBlanco: "t06:queso-blanco-descremado-untable",
  quesoFrescoSinSal: "t06:queso-fresco-sin-sal",
  muzzarella: "t06:queso-muzzarella",
  reggianito: "t06:queso-reggianito",
  ricota: "t06:ricota-descremada",
  cerdo: "t07:cerdo-promedio-horno-parrilla",
  carneMagra: "t07:vacuno-cortes-magros-promedio-horno-parrilla",
  pollo: "t07:pollo-pechuga-sin-piel-horno-parrilla",
  huevo: "t08:huevo-de-gallina-entero-hervido",
  atun: "t09:atun-enlatado-al-natural",
  merluza: "t09:merluza",
  salmon: "t09:salmon-rosado-crudo",
  oliva: "t10:aceite-de-oliva",
  almendra: "t11:almendra",
  mantequillaMani: "t11:mantequilla-de-mani",
  nuez: "t11:nuez",
  chia: "t11:semilla-de-chia",
  mermeladaLight: "t12:mermelada-de-frutas-light",
  miel: "t12:miel",
} as const;
type FoodName = keyof typeof FOODS;
const foodKey = (name: FoodName) => `sara2:${FOODS[name]}`;
export const FOOD_KEYS = (Object.keys(FOODS) as FoodName[]).map(foodKey);

type DemoItem = {
  food: FoodName | null;
  label: string | null;
  grams: number | null;
  notes: string | null;
  measure: { qty: number; name: string; grams: number } | null;
};
/** Alimento en gramos. */
const g = (food: FoodName, grams: number, notes: string | null = null): DemoItem => ({ food, label: null, grams, notes, measure: null });
/** Alimento en medida casera: cantidad, medida y gramos de una. */
const m = (food: FoodName, qty: number, name: string, grams: number, notes: string | null = null): DemoItem => ({
  food, label: null, grams: measureItemGrams(qty, grams), notes, measure: { qty, name, grams },
});
/** Texto libre, sin cantidades. */
const t = (label: string, notes: string | null = null): DemoItem => ({ food: null, label, grams: null, notes, measure: null });

const oliva = (qty: number) => m("oliva", qty, "cucharadita", 5);
const huevos = (qty: number) => m("huevo", qty, "unidad", 50);
const leche = (qty = 1) => m("leche", qty, "taza", 200);

/** `items`: igual todos los días. `options`: elegir una. `week`: por día, de lunes a domingo (puede faltar el final). */
type DemoMeal = { name: string } & ({ items: DemoItem[] } | { options: DemoItem[] } | { week: DemoItem[][] });

type DemoTemplate = {
  title: string;
  notes: string | null;
  status?: TemplateStatus;
  /** Importada de PDF. `reviewed`: ya revisada. */
  imported?: { reviewed: boolean; hints?: TemplateImportHint[] };
  /** Días desde la última edición. */
  editedDaysAgo: number;
  meals: DemoMeal[];
  sections?: { title: string; body: string }[];
};

const TEMPLATES: DemoTemplate[] = [
  {
    title: "Descenso gradual",
    notes: "Para arrancar: horarios ordenados, verduras en las dos comidas principales y una colación.",
    editedDaysAgo: 2,
    meals: [
      { name: "Desayuno", items: [leche(), m("panSalvado", 2, "rebanada", 25), m("quesoBlanco", 2, "cucharada", 20), m("manzana", 1, "unidad", 150)] },
      { name: "Almuerzo", items: [g("pollo", 150), g("papa", 150, "Con cáscara"), g("lechuga", 60), g("tomate", 120), oliva(2)] },
      { name: "Merienda", items: [leche(), m("galletasArroz", 3, "unidad", 8), m("quesoBlanco", 1.5, "cucharada", 20), m("mandarina", 1, "unidad", 120)] },
      { name: "Cena", items: [g("merluza", 180, "Al horno, con limón"), g("zapallo", 250, "En puré"), g("brocoli", 150), oliva(2), m("naranja", 1, "unidad", 160)] },
      { name: "Colación", items: [g("yogur", 150), g("frutilla", 100)] },
    ],
  },
  {
    title: "Vegetariana, semana completa",
    notes: "Ovolactovegetariana. Legumbres al menos tres veces por semana, siempre con una fruta cítrica.",
    editedDaysAgo: 5,
    meals: [
      { name: "Desayuno", items: [m("avena", 4, "cucharada", 10), leche(), m("banana", 1, "unidad", 100), g("nuez", 10)] },
      {
        name: "Almuerzo",
        week: [
          [g("lentejas", 250, "En ensalada tibia"), g("arrozIntegral", 120), g("tomate", 100), g("zanahoria", 80), oliva(2)],
          [g("fideosIntegrales", 240), g("espinaca", 120), g("ricota", 80), oliva(1)],
          [g("quinoa", 200), g("palta", 80), g("cherry", 120), huevos(1)],
          [g("garbanzos", 200, "Al horno, con pimentón"), g("berenjena", 150), g("morron", 80), oliva(2)],
          [g("harinaMaiz", 80, "Polenta: peso en crudo"), g("pureTomate", 150), g("muzzarella", 50)],
          [g("tofu", 150, "Salteado"), g("arrozYamani", 200), g("brocoli", 150), oliva(1)],
          [g("noquis", 260), g("pureTomate", 150), m("reggianito", 1, "cucharada", 15)],
        ],
      },
      { name: "Merienda", items: [m("panSemillas", 2, "rebanada", 30), m("quesoBlanco", 2, "cucharada", 20), g("frutilla", 150)] },
      {
        name: "Cena",
        week: [
          [huevos(2), g("acelga", 200), g("papa", 180), oliva(2)],
          [m("milanesaSoja", 1, "unidad", 120, "Al horno"), g("lechuga", 60), g("tomate", 150), oliva(1)],
          [g("zapallito", 300, "Rellenos"), g("ricota", 100), huevos(1), g("arrozIntegral", 120)],
          [g("papa", 200, "Tortilla al horno"), huevos(2), g("cebolla", 60), g("rucula", 50), oliva(1)],
          [g("porotos", 200), huevos(1), g("tomate", 150), g("cebolla", 40), oliva(1)],
          [g("prepizza", 110), g("muzzarella", 50), g("tomate", 100), g("rucula", 30)],
          [g("zapallo", 350, "Sopa crema"), g("quesoFrescoSinSal", 50), m("panSemillas", 2, "rebanada", 30), oliva(1)],
        ],
      },
      { name: "Colación", options: [g("almendra", 20), m("pera", 1, "unidad", 160), g("yogur", 150)] },
    ],
  },
  {
    title: "Baja en sodio",
    notes: "Hipertensión. Cocinar sin sal y no llevar el salero a la mesa.",
    editedDaysAgo: 9,
    meals: [
      { name: "Desayuno", items: [leche(), g("panSinSal", 60), m("mermeladaLight", 1, "cucharada", 20), m("kiwi", 1, "unidad", 80)] },
      { name: "Almuerzo", items: [g("carneMagra", 130, "A la plancha, con romero"), g("batata", 180), g("lechuga", 60), g("tomate", 120), oliva(2)] },
      { name: "Merienda", items: [g("yogur", 180), m("avena", 3, "cucharada", 10), g("arandanos", 60)] },
      { name: "Cena", items: [g("fideos", 200), g("tomate", 150, "En salsa casera, sin sal"), g("zapallito", 150), g("quesoFrescoSinSal", 40), oliva(1)] },
      { name: "Colación", items: [m("banana", 1, "unidad", 100), g("almendra", 15)] },
    ],
    sections: [
      { title: "Recomendaciones", body: "Usá hierbas, limón, ajo y vinagre para dar sabor.\nElegí pan, galletitas y quesos sin sal agregada.\nEnjuagá las legumbres y verduras en lata antes de usarlas.\nTomá agua durante el día y consultá antes de usar sal modificada." },
      { title: "Alimentos para evitar", body: "Fiambres, embutidos y salchichas.\nCaldos en cubo, sopas instantáneas y salsa de soja.\nSnacks salados, aceitunas y conservas en salmuera.\nQuesos duros y untables tipo procesado." },
      { title: "Cómo leer el rótulo", body: "Buscá productos con menos de 120 mg de sodio por porción.\nSi la sal figura entre los primeros tres ingredientes, elegí otro." },
    ],
  },
  {
    title: "Diabetes tipo 2, hidratos repartidos",
    notes: "Seis comidas chicas con hidratos parejos. Respetar los horarios si toma medicación.",
    editedDaysAgo: 14,
    meals: [
      { name: "Desayuno", items: [leche(), m("panSemillas", 1, "rebanada", 30), m("quesoBlanco", 2, "cucharada", 20)] },
      { name: "Colación de la mañana", items: [m("manzana", 1, "unidad", 150), g("nuez", 10)] },
      { name: "Almuerzo", items: [g("pollo", 130), g("lentejas", 120), g("morron", 80), g("rucula", 50), oliva(2)] },
      { name: "Merienda", items: [g("yogur", 150), m("avena", 2, "cucharada", 10), m("chia", 1, "cucharadita", 5), g("frutilla", 100)] },
      { name: "Cena", items: [g("salmon", 150, "Al horno; peso en crudo"), g("arrozIntegral", 100), g("chaucha", 150), g("tomate", 100), oliva(2)] },
      { name: "Colación de la noche", items: [leche(), g("almendra", 10)] },
    ],
    sections: [{ title: "Si baja la glucemia", body: "Con menos de 70 mg/dl: tomá medio vaso de jugo o 3 cucharaditas de azúcar.\nVolvé a medir a los 15 minutos y avisame si se repite." }],
  },
  {
    title: "Ganancia de masa muscular",
    notes: "Entrenamiento de fuerza 4 o 5 veces por semana. La merienda va una hora antes de entrenar.",
    editedDaysAgo: 1,
    meals: [
      { name: "Desayuno", items: [m("avena", 8, "cucharada", 10), leche(1.5), m("banana", 1, "unidad", 120), m("mantequillaMani", 1, "cucharada", 20)] },
      { name: "Colación", items: [g("yogur", 200), m("panSalvado", 2, "rebanada", 25), g("quesoFrescoSinSal", 40)] },
      { name: "Almuerzo", items: [g("carneMagra", 180), g("arroz", 250), g("brocoli", 150), oliva(2)] },
      { name: "Merienda", items: [m("panSalvado", 3, "rebanada", 25), huevos(2), m("quesoBlanco", 3, "cucharada", 20), m("naranja", 1, "unidad", 160)] },
      { name: "Cena", items: [g("pollo", 200), g("papa", 250), g("zanahoria", 100), oliva(2)] },
    ],
  },
  {
    title: "Sin TACC, semana completa",
    notes: "Celiaquía. Todos los envasados tienen que llevar el logo oficial Sin TACC.",
    editedDaysAgo: 21,
    meals: [
      { name: "Desayuno", items: [leche(), m("panSinTacc", 2, "rebanada", 25), m("quesoBlanco", 2, "cucharada", 20), m("mermeladaLight", 1, "cucharada", 20)] },
      {
        name: "Almuerzo",
        week: [
          [g("pollo", 150), g("arroz", 200), g("zanahoria", 100), oliva(2)],
          [g("carneMagra", 140), g("batata", 200), g("rucula", 50), oliva(2)],
          [g("fideosArroz", 300), g("pureTomate", 150), m("reggianito", 1.5, "cucharada", 15), g("atun", 120), oliva(1)],
          [g("cerdo", 140), g("choclo", 150), g("lechuga", 60), g("tomate", 100), oliva(1)],
          [g("merluza", 200), g("papa", 250), g("chaucha", 150), oliva(2)],
          [g("harinaMaiz", 80, "Polenta: peso en crudo"), g("pureTomate", 150), g("muzzarella", 50), g("pollo", 50)],
          [g("carneMagra", 160, "Asado magro"), g("papa", 180), g("tomate", 150), g("lechuga", 60), oliva(2)],
        ],
      },
      { name: "Merienda", items: [g("yogur", 180), m("galletasArroz", 3, "unidad", 8), m("miel", 1, "cucharadita", 7), g("frutilla", 120)] },
      {
        name: "Cena",
        week: [
          [huevos(2), g("zapallito", 250), g("quinoa", 150), oliva(1)],
          [g("lentejas", 220), g("arrozIntegral", 100), g("morron", 80), oliva(1)],
          [g("pollo", 150), g("zapallo", 300), g("brocoli", 100), oliva(2)],
          [g("salmon", 180, "Peso en crudo"), g("arrozYamani", 150), g("espinaca", 150), oliva(1)],
          [huevos(2), g("papa", 180, "Tortilla al horno"), g("cebolla", 60), g("tomate", 120), oliva(1)],
          [g("quinoa", 180), g("palta", 70), g("cherry", 120), g("quesoFrescoSinSal", 40)],
          [g("garbanzos", 180), g("berenjena", 200), g("morron", 80), oliva(2)],
        ],
      },
      { name: "Colación", options: [m("banana", 1, "unidad", 100), g("nuez", 15), huevos(1)] },
    ],
    sections: [{ title: "Contaminación cruzada", body: "Usá tostadora, colador y tablas exclusivas.\nGuardá los productos Sin TACC en el estante de arriba.\nAfuera, preguntá cómo cocinan antes de pedir." }],
  },
  {
    title: "Desayunos y meriendas para elegir",
    notes: null,
    editedDaysAgo: 33,
    meals: [
      {
        name: "Desayuno",
        options: [
          g("yogurFrutasCereales", 250), g("granola", 50, "Con un vaso de leche o yogur"), m("panSemillas", 3, "rebanada", 30, "Con tomate y orégano"),
          m("avena", 5, "cucharada", 10, "Cocida en agua, con canela"), t("Licuado de banana y leche", "1 vaso grande, sin azúcar"),
        ],
      },
      {
        name: "Merienda",
        options: [
          g("yogur", 250), m("galletasArroz", 5, "unidad", 8, "Con queso blanco"), m("banana", 1.5, "unidad", 120),
          huevos(2), t("Mate o té con una tostada integral", "Con mermelada light"),
        ],
      },
    ],
  },
  {
    title: "Día de competencia",
    notes: "Probar antes en un entrenamiento largo. Nada nuevo el día de la carrera.",
    editedDaysAgo: 0,
    meals: [
      { name: "Desayuno previo", items: [g("panSinSal", 80, "Tostado, 3 horas antes"), m("miel", 1, "cucharada", 20), m("banana", 1, "unidad", 120)] },
      { name: "Recuperación", items: [leche(1.5), m("panSalvado", 2, "rebanada", 25), g("quesoFrescoSinSal", 40), m("naranja", 1, "unidad", 160)] },
    ],
  },
  {
    // Como la deja el importador: ítems de texto (sin alimentos ni gramos), sin notas y con avisos.
    title: "Plan de descenso Dra. anterior",
    notes: null,
    status: "DRAFT",
    imported: {
      reviewed: false,
      hints: [
        { id: "h1", kind: "BREAKFAST_SNACK_SAME_CONTENT" },
        { id: "h2", kind: "PATIENT_NAME_REPLACED", count: 2 },
        { id: "h3", kind: "COVER_LINES_DROPPED", count: 3 },
        { id: "h4", kind: "MISSING_DAYS", mealName: "Cena", days: ["SAT", "SUN"] },
        { id: "h5", kind: "UNKNOWN_SECTION", heading: "PERMITIDOS DE LA SEMANA", page: 3 },
        { id: "h6", kind: "UNPLACED", text: "1 copa de vino tinto el sábado o el domingo", page: 3 },
        { id: "h7", kind: "UNPLACED", text: "2 cuadraditos de chocolate amargo, hasta 3 veces por semana", page: 3 },
      ],
    },
    editedDaysAgo: 3,
    meals: [
      { name: "Desayuno", options: [t("Té o café con leche descremada y 2 tostadas integrales con queso untable"), t("Yogur descremado con 2 cucharadas de avena y 1 fruta")] },
      {
        name: "Almuerzo",
        week: [
          [t("Pechuga de pollo a la plancha con ensalada mixta")], [t("Tarta de verdura", "Una sola tapa")], [t("Bife magro con puré de calabaza")], [t("Ensalada completa de arroz integral y atún")],
          [t("Filet de merluza con papa al natural")], [t("Fideos integrales con salsa de tomate")], [t("Asado magro con ensalada verde")],
        ],
      },
      { name: "Merienda", options: [t("Té o café con leche descremada y 2 tostadas integrales con queso untable"), t("Yogur descremado con 2 cucharadas de avena y 1 fruta")] },
      { name: "Cena", week: [[t("Omelette de espinaca")], [t("Sopa de verduras y milanesa de soja al horno")], [t("Zapallitos rellenos")], [t("Pollo al horno con brócoli")], [t("Revuelto de zapallitos con huevo")]] },
    ],
    sections: [{ title: "Recomendaciones generales", body: "[paciente], tomá 2 litros de agua por día.\nComé despacio y sin pantallas.\nCaminá 30 minutos, 5 veces por semana.\nCualquier duda, [paciente], anotala para la próxima consulta." }],
  },
  {
    title: "Hipercolesterolemia",
    notes: "Grasas saturadas bajas, fibra soluble todos los días y pescado dos veces por semana.",
    imported: { reviewed: true },
    editedDaysAgo: 48,
    meals: [
      { name: "Desayuno", items: [m("avena", 5, "cucharada", 10), leche(), m("manzana", 1, "unidad", 150), m("chia", 2, "cucharadita", 5)] },
      { name: "Almuerzo", items: [g("garbanzos", 180), g("arrozIntegral", 100), g("tomate", 120), g("pepino", 80), oliva(2)] },
      { name: "Merienda", items: [m("panSemillas", 2, "rebanada", 30), g("palta", 50), m("naranja", 1, "unidad", 160)] },
      { name: "Cena", items: [g("salmon", 160, "Al horno; peso en crudo"), g("batata", 180), g("brocoli", 150), oliva(2)] },
      { name: "Colación", items: [g("nuez", 20), m("pera", 1, "unidad", 150)] },
    ],
    sections: [{ title: "Reemplazos", body: "Manteca por aceite de oliva o palta.\nFiambre por pollo, atún o huevo duro.\nQueso duro por ricota o queso blanco descremado.\nGalletitas por frutos secos o fruta." }],
  },
  { title: "Plan nuevo", notes: null, editedDaysAgo: 60, meals: [] },
];

function mealItems(meal: DemoMeal): { weekday: Weekday | null; items: DemoItem[] }[] {
  if ("week" in meal) return meal.week.map((items, day) => ({ weekday: WEEKDAYS[day]!, items }));
  return [{ weekday: null, items: "options" in meal ? meal.options : meal.items }];
}

export function buildRows(tenantId: string, foodIds: Map<string | null, string>, now: Date) {
  const templates = TEMPLATES.map((template, i) => {
    const id = `${PREFIX}${String(i + 1).padStart(2, "0")}`;
    const updatedAt = new Date(now.getTime() - template.editedDaysAgo * DAY);
    const { imported } = template;
    return {
      id,
      tenantId,
      title: template.title,
      notes: template.notes,
      status: template.status ?? ("PUBLISHED" as TemplateStatus),
      origin: (imported ? "IMPORT" : "MANUAL") as TemplateOrigin,
      importKey: imported ? planImportKey(createHash("sha256").update(id).digest("hex")) : null,
      importHints: imported?.hints as Prisma.InputJsonValue | undefined,
      reviewedAt: imported?.reviewed ? updatedAt : null,
      createdAt: new Date(updatedAt.getTime() - 7 * DAY),
      updatedAt,
    };
  });

  const meals = TEMPLATES.flatMap((template, i) =>
    template.meals.map((meal, order) => ({
      id: `${templates[i]!.id}-m${order + 1}`,
      templateId: templates[i]!.id,
      name: meal.name,
      order,
      mode: ("week" in meal ? "PER_DAY" : "EVERY_DAY") as MealMode,
      isOptions: "options" in meal,
    })),
  );

  const items = TEMPLATES.flatMap((template, i) =>
    template.meals.flatMap((meal, mealOrder) => {
      const mealId = `${templates[i]!.id}-m${mealOrder + 1}`;
      return mealItems(meal).flatMap(({ weekday, items: list }) =>
        list.map((item, order) => ({
          id: `${mealId}-${weekday ? `${weekday.toLowerCase()}-` : ""}i${order + 1}`,
          mealId,
          weekday,
          order,
          foodId: item.food ? foodIds.get(foodKey(item.food))! : null,
          customLabel: item.label,
          quantityGrams: item.grams,
          notes: item.notes,
          measureQty: item.measure?.qty ?? null,
          measureName: item.measure?.name ?? null,
          measurePlural: item.measure ? pluralizeMeasureName(item.measure.name) : null,
          measureGrams: item.measure?.grams ?? null,
        })),
      );
    }),
  );

  const sections = TEMPLATES.flatMap((template, i) =>
    (template.sections ?? []).map((section, order) => ({ id: `${templates[i]!.id}-s${order + 1}`, templateId: templates[i]!.id, ...section, order })),
  );

  return { templates, meals, items, sections };
}

type Rows = ReturnType<typeof buildRows>;
type SeedFood = Pick<Food, "id" | "sourceKey" | "kcalPer100" | "proteinPer100" | "carbsPer100" | "fatPer100" | "fiberPer100">;

/** kcal por día de cada plantilla (mínimo y máximo de la semana), con las mismas cuentas que el panel. */
function summarize(rows: Rows, foods: SeedFood[]) {
  const foodById = new Map(foods.map((f) => [f.id, f]));
  const macros = (item: Rows["items"][number]) => {
    const food = item.foodId && foodById.get(item.foodId);
    if (!food) return null;
    return computeItemMacros(
      {
        kcalPer100: Number(food.kcalPer100), proteinPer100: Number(food.proteinPer100), carbsPer100: Number(food.carbsPer100),
        fatPer100: Number(food.fatPer100), fiberPer100: Number(food.fiberPer100 ?? 0),
      },
      item.quantityGrams!,
    );
  };
  return rows.templates.map(({ id, title }) => {
    const meals = rows.meals.filter((meal) => meal.templateId === id);
    const { days } = computeWeeklyTotals(
      meals.map((meal) => ({ ...meal, items: rows.items.filter((i) => i.mealId === meal.id).map((i) => ({ ...i, macros: macros(i) })) })),
    );
    const kcal = WEEKDAYS.map((day) => days[day].macros.kcal);
    return { id, title, meals: meals.length, minKcal: Math.min(...kcal), maxKcal: Math.max(...kcal) };
  });
}

const idsOf = (list: { id: string }[]) => list.map(({ id }) => id);

export async function seedPlantillas(db: Pick<typeof prisma, "$transaction">, now = new Date()) {
  return db.$transaction(async (tx) => {
    const { tenantId } = (await resolveLegacySchedulingScope(tx)).scope;
    const foods: SeedFood[] = await tx.food.findMany({
      where: { sourceKey: { in: FOOD_KEYS } },
      select: { id: true, sourceKey: true, kcalPer100: true, proteinPer100: true, carbsPer100: true, fatPer100: true, fiberPer100: true },
    });
    const foodIds = new Map(foods.map((f) => [f.sourceKey, f.id]));
    const missing = FOOD_KEYS.filter((key) => !foodIds.has(key));
    if (missing.length > 0) throw new Error(`Faltan alimentos de SARA 2: ${missing.join(", ")}`);

    const rows = buildRows(tenantId, foodIds, now);
    const taken =
      (await tx.planTemplate.count({ where: { id: { in: idsOf(rows.templates) } } })) +
      (await tx.templateMeal.count({ where: { id: { in: idsOf(rows.meals) } } })) +
      (await tx.templateMealItem.count({ where: { id: { in: idsOf(rows.items) } } })) +
      (await tx.planTemplateSection.count({ where: { id: { in: idsOf(rows.sections) } } }));
    if (taken > 0) throw new Error("Las plantillas de demo ya están cargadas; no se tocó nada. Para volver a cargarlas, primero corré con --borrar.");

    await tx.planTemplate.createMany({ data: rows.templates });
    await tx.templateMeal.createMany({ data: rows.meals });
    await tx.templateMealItem.createMany({ data: rows.items });
    await tx.planTemplateSection.createMany({ data: rows.sections });
    return summarize(rows, foods);
  });
}

/** Comidas, ítems y textos se van en cascada: por eso antes verifica que no haya ninguno cargado a mano. */
export async function removePlantillas(db: Pick<typeof prisma, "$transaction">) {
  return db.$transaction(async (tx) => {
    const rows = buildRows("", new Map(), new Date());
    const templateId = { in: idsOf(rows.templates) };
    const foreign =
      (await tx.templateMeal.count({ where: { templateId, id: { notIn: idsOf(rows.meals) } } })) +
      (await tx.templateMealItem.count({ where: { meal: { templateId }, id: { notIn: idsOf(rows.items) } } })) +
      (await tx.planTemplateSection.count({ where: { templateId, id: { notIn: idsOf(rows.sections) } } }));
    if (foreign > 0) throw new Error("Hay comidas, alimentos o textos cargados a mano en plantillas de demo. Borrá esas plantillas desde el panel; no se tocó nada.");
    return (await tx.planTemplate.deleteMany({ where: { id: templateId } })).count;
  });
}

async function main() {
  assertLocalDatabase(process.env.DATABASE_URL);
  if (process.argv.includes("--borrar")) {
    console.log(`Se borraron ${await removePlantillas(prisma)} plantillas de demo.`);
    return;
  }
  const summary = await seedPlantillas(prisma);
  console.table(summary);
  console.log(`Listo: ${summary.length} plantillas de demo.`);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main()
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
