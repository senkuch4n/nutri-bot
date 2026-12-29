/** El editor de diseños de PDF y la receta de muestra. Los trazos son los que dibuja el editor del panel. */
interface Drawing {
  d: string;
  fill?: string;
  stroke?: string;
  width?: number;
  opacity?: number;
}

interface Piece {
  /** x, y, ancho, alto (puntos del PDF) y giro. */
  box: readonly [x: number, y: number, w: number, h: number, turn: number];
  paths?: Drawing[];
  text?: string[];
  /** Con la letra manuscrita, como lista. */
  hand?: boolean;
}

/** En el orden en que caen sobre la hoja. */
const pieces: Piece[] = [
  {
    box: [250, 262, 330, 330, 0],
    paths: [
      { d: "M188.1 6.6C260.7 16.5 320.1 62.7 326.7 141.9C333.3 224.4 287.1 310.2 198 323.4C118.8 336.6 29.7 297 9.9 214.5C-9.9 138.6 16.5 79.2 69.3 42.9C105.6 16.5 141.9 0 188.1 6.6Z", fill: "#E9A15B" },
    ],
  },
  {
    box: [356, 186, 150, 190, 25],
    paths: [
      { d: "M0 190C-3 76 45 0 150 0C150 133 90 193.8 0 190Z", fill: "#3F7D4E" },
    ],
  },
  { box: [48, 50, 470, 176, 0], text: ["Ensalada tibia de verano"] },
  {
    box: [44, 330, 320, 460, -2],
    paths: [
      { d: "M0 0H320C322.76 0 325 2.24 325 5V465C325 467.76 322.76 470 320 470H0C-2.76 470 -5 467.76 -5 465V5C-5 2.24 -2.76 0 0 0Z", fill: "#1C1A14", opacity: 0.025 },
      { d: "M0 0.5H320C321.66 0.5 323 1.84 323 3.5V463.5C323 465.16 321.66 466.5 320 466.5H0C-1.66 466.5 -3 465.16 -3 463.5V3.5C-3 1.84 -1.66 0.5 0 0.5Z", fill: "#1C1A14", opacity: 0.035 },
      { d: "M0 1H320C320.55 1 321 1.45 321 2V462C321 462.55 320.55 463 320 463H0C-0.55 463 -1 462.55 -1 462V2C-1 1.45 -0.55 1 0 1Z", fill: "#1C1A14", opacity: 0.06 },
      { d: "M0 0.5H320C320.14 0.5 320.25 0.61 320.25 0.75V460.75C320.25 460.89 320.14 461 320 461H0C-0.14 461 -0.25 460.89 -0.25 460.75V0.75C-0.25 0.61 -0.14 0.5 0 0.5Z", fill: "#1C1A14", opacity: 0.1 },
      { d: "M0 0H320V460H0Z", fill: "#FFFFFF" },
      { d: "M0 76H320M0 114H320M0 152H320M0 190H320M0 228H320M0 266H320M0 304H320M0 342H320M0 380H320M0 418H320M0 456H320", stroke: "#C9BFE0", width: 0.7 },
      { d: "M38 0V460", stroke: "#C77FC4", width: 1.2 },
    ],
  },
  {
    box: [120, 312, 150, 42, -4],
    paths: [
      { d: "M0 0L3 2.63L0 5.25L3 7.88L0 10.5L3 13.13L0 15.75L3 18.38L0 21L3 23.63L0 26.25L3 28.88L0 31.5L3 34.13L0 36.75L3 39.38L0 42L150 42L147 39.38L150 36.75L147 34.13L150 31.5L147 28.88L150 26.25L147 23.63L150 21L147 18.38L150 15.75L147 13.13L150 10.5L147 7.88L150 5.25L147 2.63L150 0Z", fill: "#9CCDBF" },
      { d: "M3 12.6H147M3 28.56H147", stroke: "#FFFFFF", width: 2.1, opacity: 0.22 },
    ],
  },
  { box: [92, 402, 270, 200, -2], text: ["Rúcula", "Tomates asados", "Queso fresco", "Nueces"], hand: true },
];

export const designer = {
  name: "Ensalada tibia",
  page: { width: 595, height: 842 },
  pieces,
  tools: {
    tabs: ["Agregar", "Fotos", "Hoja", "Capas"],
    /** Clases de styles/materials.css. */
    papers: ["paper-lined", "paper-grid", "paper-tape"],
    shapes: [
      "M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3z",
      "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z",
      "M12 21S2 14.5 2 8.2A5.2 5.2 0 0 1 12 6a5.2 5.2 0 0 1 10 2.2C22 14.5 12 21 12 21z",
      "M4 20C3 10 9 3 20 3c1 11-6 18-16 17z",
    ],
  },
};
