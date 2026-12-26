import { notFound } from "next/navigation";
import { AssistantDemo } from "./assistant-demo";

/** Vista de prueba del Asistente: respuestas de ejemplo, sin IA ni datos reales. Solo en desarrollo. */
export default function DevAsistentePage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <AssistantDemo />;
}
