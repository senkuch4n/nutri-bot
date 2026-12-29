// HU-032a (NutriBot Studio): contrato de diseños de documentos. Subpath `@nutri-bot/core/document-design`:
// no se reexporta desde src/index.ts (el bot no carga zod ni el contrato).
export * from "./contract";
export * from "./text";
export * from "./migrate";
export { CLASSIC_PLAN_DESIGN } from "./classic";
export * from "./numa";
export * from "./catalog";
export * from "./helpers";
export * from "./image";
export * from "./design-content";
export * from "./free/contract";
export * from "./free/drawing";
export * from "./free/text-layout";
