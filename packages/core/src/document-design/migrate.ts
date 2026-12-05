// HU-032a (SDD 5.3): parseo y migración perezosa de versiones del contrato. Al leer de la base se
// migra en memoria; al guardar se escribe la versión vigente. Nunca se loguea el contenido: quien
// llama ve solo `reason` e `issueCount`.
import type { z } from "zod";
import {
  DOCUMENT_DESIGN_LIMITS,
  DOCUMENT_DESIGN_SCHEMA_VERSION,
  designContentBytes,
  documentDesignV1Schema,
  hasControlChars,
  type DocumentDesignContent,
} from "./contract";
import { DESIGN_TEXT } from "./text";

export type DesignMigrationStep = (doc: Record<string, unknown>) => Record<string, unknown>;
/** Registro de pasos: steps[n] lleva de la versión n a n+1. Hoy vacío (solo v1). */
export const DESIGN_MIGRATIONS: Readonly<Record<number, DesignMigrationStep>> = {};

const CURRENT_SCHEMAS: Readonly<Record<number, z.ZodTypeAny>> = { 1: documentDesignV1Schema };

export type ParseDesignResult =
  | { ok: true; content: DocumentDesignContent; migratedFrom: number | null }
  | { ok: false; reason: "invalid" | "unsupported_version" | "too_large"; issueCount: number };

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Inyectable para tests (simular "el sistema ya usa v2"). */
export function migrateDocumentDesign(
  raw: unknown,
  opts: {
    current: number;
    steps: Readonly<Record<number, DesignMigrationStep>>;
    schemas: Readonly<Record<number, z.ZodTypeAny>>;
  },
): ParseDesignResult {
  const bytes = designContentBytes(raw);
  if (bytes === null) return { ok: false, reason: "invalid", issueCount: 1 };
  if (bytes > DOCUMENT_DESIGN_LIMITS.maxContentBytes) return { ok: false, reason: "too_large", issueCount: 1 };
  if (!isPlainObject(raw)) return { ok: false, reason: "invalid", issueCount: 1 };

  const version = raw.schemaVersion;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1 || version > opts.current) {
    return { ok: false, reason: "unsupported_version", issueCount: 1 };
  }

  let doc: Record<string, unknown> = raw;
  for (let v = version; v < opts.current; v++) {
    const step = opts.steps[v];
    if (!step) return { ok: false, reason: "unsupported_version", issueCount: 1 };
    try {
      // Copia profunda: un paso nunca muta lo que llegó (p. ej. el objeto de Prisma).
      doc = step(structuredClone(doc));
    } catch {
      return { ok: false, reason: "invalid", issueCount: 1 };
    }
  }

  const schema = opts.schemas[opts.current];
  if (!schema) return { ok: false, reason: "unsupported_version", issueCount: 1 };
  const parsed = schema.safeParse(doc);
  if (!parsed.success) return { ok: false, reason: "invalid", issueCount: parsed.error.issues.length };
  return {
    ok: true,
    content: parsed.data as DocumentDesignContent,
    migratedFrom: version === opts.current ? null : version,
  };
}

/** Para usar desde la base y desde el cliente: lee schemaVersion, aplica pasos hasta la vigente y valida. */
export function parseDocumentDesign(raw: unknown): ParseDesignResult {
  return migrateDocumentDesign(raw, {
    current: DOCUMENT_DESIGN_SCHEMA_VERSION,
    steps: DESIGN_MIGRATIONS,
    schemas: CURRENT_SCHEMAS,
  });
}

/** Igual que parseDocumentDesign, pero exige schemaVersion === vigente (lo que manda el editor al guardar). */
export function parseDocumentDesignForSave(raw: unknown): ParseDesignResult {
  const bytes = designContentBytes(raw);
  if (bytes !== null && bytes > DOCUMENT_DESIGN_LIMITS.maxContentBytes) {
    return { ok: false, reason: "too_large", issueCount: 1 };
  }
  if (isPlainObject(raw) && raw.schemaVersion !== DOCUMENT_DESIGN_SCHEMA_VERSION) {
    return { ok: false, reason: "unsupported_version", issueCount: 1 };
  }
  return parseDocumentDesign(raw);
}

/** Nombre de un diseño: 1..80 caracteres después de recortar, sin caracteres de control. */
export function validateDesignName(raw: unknown): { ok: true; name: string } | { ok: false; error: string } {
  if (typeof raw !== "string") return { ok: false, error: DESIGN_TEXT.nameInvalid };
  const name = raw.trim();
  if (
    name.length < DOCUMENT_DESIGN_LIMITS.nameMin ||
    name.length > DOCUMENT_DESIGN_LIMITS.nameMax ||
    hasControlChars(name) ||
    name.includes("\n") ||
    name.includes("\t")
  ) {
    return { ok: false, error: DESIGN_TEXT.nameInvalid };
  }
  return { ok: true, name };
}
