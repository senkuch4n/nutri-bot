/** La ficha y el plan de Sofía: los mismos datos en el panel y en el portal del paciente. */
export const record = {
  stage: "En proceso",
  summary: ["Femenino · 34 años", "Nació el 18/03/1992 · 11 5555-0142"],
  tabs: [{ label: "Resumen" }, { label: "Consultas", count: 5 }, { label: "Plan" }, { label: "Historial", active: true }],
  weight: {
    current: "69,4",
    change: "1,5 kg",
    /** `height` en px: la barra con el peso más alto mide 153. */
    history: [
      { value: "74,8", date: "08/10", height: 153 },
      { value: "73,6", date: "05/11", height: 151 },
      { value: "72,1", date: "03/12", height: 148 },
      { value: "70,9", date: "07/01", height: 145 },
      { value: "69,4", date: "04/02", height: 142, latest: true },
    ],
  },
  perimeters: [
    { label: "Cintura", value: "81", width: 79 },
    { label: "Cadera", value: "102", width: 92 },
    { label: "Brazo relajado", value: "29,5", width: 34 },
    { label: "Muslo medio", value: "54", width: 56 },
  ],
  measurements: {
    columns: ["Fecha", "Peso", "IMC", "Cintura", "Cadera", "ICC", "Grasa"],
    rows: [
      ["04/02/2027", "69,4 kg", "25,5", "81 cm", "102 cm", "0,79", "29,8 %"],
      ["07/01/2027", "70,9 kg", "26", "82,5 cm", "102,5 cm", "0,8", "30,9 %"],
      ["03/12/2026", "72,1 kg", "26,5", "84 cm", "103,5 cm", "0,81", "32 %"],
      ["05/11/2026", "73,6 kg", "27", "86,5 cm", "105 cm", "0,82", "33,2 %"],
    ],
  },
};

export const plan = {
  name: "Plan sin lácteos",
  patient: "Sofía Romero · 34 años · 69,4 kg",
  instructions: "sin lácteos",
  aiNote: "Usa la ficha clínica y la base de alimentos para armar un borrador. Revisalo y ajustalo antes de enviarlo al paciente.",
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
