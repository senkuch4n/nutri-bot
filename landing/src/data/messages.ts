import type { PersonId } from "./people.ts";

export const office = { name: "Consultorio Ferrari", owner: "Lic. Lucía Ferrari" };

/** El aviso masivo y los celulares donde llega. */
export const broadcast = {
  text: "La semana que viene estoy de vacaciones, retomo el lunes 22.",
  titles: ["Así les llega", "Sale en unos segundos", "En camino"],
  count: 21,
  shown: ["camila", "joaquin", "valeria", "martin", "paula", "emilia"] satisfies PersonId[] as PersonId[],
  /** Lo que cada paciente ya tenía en su chat, con los textos del bot. En el celular se ve solo el último. */
  inboxes: [
    [
      { from: "office", text: "Horarios disponibles:\n\n1. 10:00 hs\n2. 15:30 hs\n\nRespondé con el número." },
      { from: "patient", text: "1" },
      { from: "office", text: "✅ ¡Turno confirmado!\n\n📋 Control\n🗓️ viernes 5 de febrero, 10:00 hs" },
    ],
    [
      { from: "office", text: "¿Vas a poder venir a tu turno?\n\n📋 Control\n🗓️ viernes 5 de febrero, 11:30 hs" },
      { from: "patient", text: "sí" },
      { from: "office", text: "✅ ¡Gracias por confirmar!\n\nTe esperamos el viernes 5 de febrero, 11:30 hs." },
    ],
    [
      { from: "office", text: "⏰ Hola Valeria! Te recuerdo que tenés turno hoy, 10:30 hs." },
      { from: "patient", text: "Hola, voy en camino" },
      { from: "office", text: "¡Gracias, Valeria! 🙌" },
    ],
    [
      { from: "office", text: "Confirmás este turno?\n\n📋 Primera consulta\n🗓️ jueves 4 de febrero, 10:00 hs" },
      { from: "patient", text: "sí" },
      { from: "office", text: "✅ ¡Turno confirmado!\n\n📋 Primera consulta\n🗓️ jueves 4 de febrero, 10:00 hs" },
    ],
    [
      { from: "office", text: "¡Hola de nuevo, Paula! 👋" },
      { from: "patient", text: "Hola, ¿a qué hora es mi turno?" },
      { from: "office", text: "📋 Control\n🗓️ miércoles 3 de febrero, 09:30 hs" },
    ],
  ] satisfies Message[][] as Message[][],
};

interface Message {
  from: "office" | "patient";
  text: string;
}
