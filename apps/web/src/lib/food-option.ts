import type { FoodOption } from "@/components/food-catalog";

type Row = Pick<FoodOption, "id" | "name" | "group" | "source"> & Record<"kcalPer100" | "proteinPer100" | "carbsPer100" | "fatPer100", unknown>;

/** Un alimento de la base como lo usan los buscadores de planes y plantillas. */
export const toFoodOption = ({ id, name, group, source, kcalPer100, proteinPer100, carbsPer100, fatPer100 }: Row): FoodOption => ({
  id, name, group, source, kcalPer100: Number(kcalPer100),
  macrosPer100: { protein: Number(proteinPer100), carbs: Number(carbsPer100), fat: Number(fatPer100) },
});
