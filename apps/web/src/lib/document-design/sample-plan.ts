// HU-032a (SDD A6): planes 100 % sintéticos ("Paciente de ejemplo"). SAMPLE_PLAN_INPUT es lo que ven
// el lienzo y la vista previa; SAMPLE_LONG_PLAN_INPUT, el plan largo de los tests (29 páginas aprox.).
// Nunca datos reales. Sin "server-only": lo usa el lienzo (032a-2).
import { WEEKDAYS, type Weekday } from "@nutri-bot/core";
import type { MealItemView, MealView } from "@/components/meals-editor";
import type { RecipeItemView } from "@/components/recipe-picker/types";
import type { DesignedPlanPdfInput } from "./types";

export type SamplePlanInput = Omit<DesignedPlanPdfInput, "issuedAt">;

const macros = (kcal: number, protein: number, carbs: number, fat: number) => ({ kcal, protein, carbs, fat, fiber: 2 });

let seq = 0;
const nextId = (p: string) => `${p}-${++seq}`;

function food(name: string, grams: string | null, weekday: Weekday | null, kcal: number | null, extra: Partial<MealItemView> = {}): MealItemView {
  return {
    id: nextId("item"),
    foodId: `food-${name}`,
    foodName: name,
    customLabel: null,
    quantityGrams: grams,
    notes: null,
    macros: kcal === null ? null : macros(kcal, kcal * 0.05, kcal * 0.12, kcal * 0.03),
    kcalBreakdown: null,
    weekday,
    ...extra,
  };
}

function recipe(name: string, weekday: Weekday | null): MealItemView {
  const r: RecipeItemView = {
    id: nextId("recipe"),
    name,
    status: "PUBLISHED" as RecipeItemView["status"],
    type: null,
    portions: 1,
    portionHousehold: "1 porción mediana",
    photoId: null,
    sourceName: "Recetario de ejemplo",
    macrosIncomplete: false,
  };
  return { ...food(name, null, weekday, 320), foodId: null, foodName: null, recipe: r };
}

const leche = (weekday: Weekday | null): MealItemView =>
  food("Leche descremada", "270", weekday, 95, { measure: { qty: 1.5, name: "taza", plural: "tazas", gramsPerUnit: 180 } });

const WEEKDAYS_MON_FRI: Weekday[] = ["MON", "TUE", "WED", "THU", "FRI"];

/** Datos ficticios; el próximo control, siempre de acá a cuatro semanas. */
const DAY_MS = 24 * 60 * 60 * 1000;
const PATIENT_DATA = { ageYears: 34, weightKg: 68.4, heightCm: 165, nextAppointment: new Date((Math.floor(Date.now() / DAY_MS) + 28) * DAY_MS + DAY_MS / 2) };

function buildSample(): SamplePlanInput {
  const meals: MealView[] = [
    {
      id: "meal-desayuno", name: "Desayuno", mode: "EVERY_DAY", isOptions: false,
      items: [food("Avena", "40", null, 150), leche(null), food("Fruta de estación", null, null, null, { foodId: null, foodName: null, customLabel: "Fruta de estación" })],
    },
    {
      id: "meal-colacion", name: "Colación", mode: "EVERY_DAY", isOptions: true,
      items: [food("Yogur natural", "125", null, 80), food("Almendras", "15", null, 90, { notes: "Sin sal" })],
    },
    {
      id: "meal-almuerzo", name: "Almuerzo", mode: "PER_DAY", isOptions: false,
      items: WEEKDAYS_MON_FRI.flatMap((d, i) => [
        i === 2 ? recipe("Tarta de zapallitos", d) : food("Arroz integral", "150", d, 180),
        food("Pechuga de pollo", "120", d, 190),
        food("Ensalada de hojas verdes", "100", d, 25),
      ]),
    },
    {
      id: "meal-cena", name: "Cena", mode: "PER_DAY", isOptions: false,
      items: WEEKDAYS_MON_FRI.flatMap((d) => [food("Merluza al horno", "150", d, 140), food("Puré de calabaza", "200", d, 90)]),
    },
  ];
  return {
    planTitle: "Plan de alimentación de ejemplo",
    planNotes: "Tomá entre 2 y 2,5 litros de agua por día. Ante cualquier duda, escribime.",
    patientName: "Paciente de ejemplo",
    meals,
    patientData: PATIENT_DATA,
    sections: [
      { title: "Recomendaciones", body: "Comé despacio, sin pantallas, y respetá los horarios de las comidas." },
      { title: "Reemplazos", body: "La merluza se puede cambiar por otro pescado blanco; el arroz, por quinoa o fideos integrales." },
    ],
  };
}

export const SAMPLE_PLAN_INPUT: SamplePlanInput = buildSample();

const MEALS_LONG = ["Desayuno", "Colación", "Almuerzo", "Merienda", "Colación tarde", "Cena"];
const LOREM =
  "Ñandú comió paté con azúcar y jamón; la cigüeña tocó el saxofón detrás del palenque de paja. Medio vaso (½) de jugo. ";

function buildLong(): SamplePlanInput {
  const meals: MealView[] = MEALS_LONG.map((name, m) => ({
    id: `long-meal-${m}`,
    name,
    mode: "PER_DAY",
    isOptions: false,
    items: WEEKDAYS.flatMap((d) =>
      Array.from({ length: 6 }, (_, i) => {
        if (i === 3) return recipe(`Receta de ${name.toLowerCase()} con ñoquis`, d);
        if (i === 5) return food(`Ítem sin gramos ${i}`, null, d, null, { foodId: null, foodName: null, customLabel: `Infusión a elección (${name})` });
        if (i === 1) return leche(d);
        return food(`Alimento ${i + 1} con tilde (ácido fólico)`, "40", d, 120, i === 2 ? { notes: "Preferentemente integral" } : {});
      }),
    ),
  }));
  return {
    planTitle: "Plan de alimentación — semana tipo",
    planNotes: `Notas del plan. ${LOREM.repeat(4)}`,
    patientName: "Paciente de ejemplo",
    meals,
    patientData: PATIENT_DATA,
    sections: Array.from({ length: 4 }, (_, i) => ({ title: `Recomendación ${i + 1}`, body: LOREM.repeat(42) })),
  };
}

/** 7 días × 6 comidas × 6 ítems, textos ≈ 20.000 caracteres con tildes/eñes/½, recetas, ítems sin gramos y notas. */
export const SAMPLE_LONG_PLAN_INPUT: SamplePlanInput = buildLong();
