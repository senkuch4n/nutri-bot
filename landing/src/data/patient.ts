/** La ficha y el plan de Sofía: los mismos datos en el panel, en el PDF y en el portal del paciente. */
export const record = {
  stage: "En proceso",
  contact: "34 años · 11 5555-0142",
  tabs: [{ label: "Resumen", active: true }, { label: "Consultas", count: 5 }, { label: "Plan" }, { label: "Historial" }] as { label: string; count?: number; active?: boolean }[],
  weight: {
    current: "69,4",
    change: "Bajó 5,4 kg desde el 10/09",
    history: [
      { kg: 74.8, date: "10/09" },
      { kg: 73.6, date: "08/10" },
      { kg: 72.1, date: "05/11" },
      { kg: 70.9, date: "03/12" },
      { kg: 69.4, date: "07/01" },
    ],
  },
  consultation: { title: "Consulta del 07/01", note: "Bajó 1,5 kg. Cocina para toda la semana." },
  summary: [
    { label: "Última consulta", title: "Hace 4 semanas · 07/01", detail: "Mediciones, plan y notas" },
    { label: "Plan", title: "Descenso gradual", detail: "Desde el 10/09" },
  ],
  facts: [
    ["Nacimiento", "18/03/1992"],
    ["Altura", "1,65 m"],
    ["Cintura", "81 cm"],
  ],
  /** La columna de datos del PDF. */
  pdf: [
    ["Edad", "34 años"],
    ["Peso", "69,4 kg"],
    ["Altura", "1,65 m"],
  ],
};

export const plan = {
  name: "Plan sin lácteos",
  patient: "Sofía Romero, 34 años, 69,4 kg",
  /** La suma de las comidas. */
  energy: "1.234",
  macros: [
    ["Proteínas", "83 g"],
    ["Carbohidratos", "132 g"],
    ["Grasas", "44 g"],
  ],
  instructions: "sin lácteos",
  lead: "Cuatro comidas por día. Tomá agua entre comidas.",
  meals: [
    {
      name: "Desayuno",
      energy: "300 kcal",
      foods: [
        { name: "Pan integral", grams: "60 g", facts: "148 kcal · P 6 g · C 26 g · G 2 g" },
        { name: "Palta", grams: "50 g", facts: "80 kcal · P 1 g · C 4 g · G 7 g" },
        { name: "Huevo", grams: "50 g", facts: "72 kcal · P 6 g · C 0 g · G 5 g" },
      ],
    },
    {
      name: "Almuerzo",
      energy: "308 kcal",
      foods: [
        { name: "Lentejas, cocidas", grams: "150 g", facts: "174 kcal · P 14 g · C 30 g · G 1 g" },
        { name: "Arroz integral, cocido", grams: "100 g", facts: "112 kcal · P 3 g · C 24 g · G 1 g" },
        { name: "Tomate", grams: "120 g", facts: "22 kcal · P 1 g · C 5 g · G 0 g" },
      ],
    },
    {
      name: "Merienda",
      energy: "238 kcal",
      foods: [
        { name: "Banana", grams: "120 g", facts: "107 kcal · P 1 g · C 27 g · G 0 g" },
        { name: "Nueces", grams: "20 g", facts: "131 kcal · P 3 g · C 3 g · G 13 g" },
      ],
    },
    {
      name: "Cena",
      energy: "388 kcal",
      foods: [
        { name: "Pollo, pechuga", grams: "150 g", facts: "248 kcal · P 46 g · C 0 g · G 5 g" },
        { name: "Calabaza", grams: "200 g", facts: "52 kcal · P 2 g · C 13 g · G 0 g" },
        { name: "Aceite de oliva", grams: "10 g", facts: "88 kcal · P 0 g · C 0 g · G 10 g" },
      ],
    },
  ],
};
