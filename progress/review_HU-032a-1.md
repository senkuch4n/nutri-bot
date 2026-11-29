# Review — HU-032a-1

**Veredicto:** APPROVED (aprobada)

Diff revisado: `1a5207a..267c41c` (7 commits). Verificado por mí en el worktree: `npm run typecheck` exit 0
(core, db, bot, web); `npm run test` exit 0 (286 archivos, 4841 tests, 2 salteados); `./ops/harness/verify.sh`
exit 0 ("Arnés OK"; avisa que no hay cambios sin commitear y saltea typecheck, pero lo corrí aparte).

## Checkpoints
- C1: [x] `verify.sh` OK; backlog válido; el diff no toca archivos de HU de imleticio ni backlog/bitácoras.
- C2: [x] `docs/hu-nutribot-studio.md` y `Refactorizaciones/nutribot-studio.md` existen; firmas del diff coinciden con §5–7 (extensiones compatibles declaradas en impl: subpath `document-design/text`, `createBlock(..., opts?)`, `patient.whatsappJid` en `generatePlanPdf`).
- C3: [x]
  - Migración `20261128191955_document_designs/migration.sql`: solo aditiva (3 CREATE TYPE, 3 CREATE TABLE, índices, FK, 2 `ADD COLUMN` nullable en `NutritionPlan`); sin DROP/ALTER COLUMN; ninguna `NOT NULL` sin default en tabla con filas (las nuevas tablas nacen vacías). Índice parcial (L95-96) y los 10 CHECK (L98-116) idénticos a SDD §4.2; FK compuestas con `tenantId` y `ON UPDATE NO ACTION` coinciden con §4.1.
  - Aislamiento por tenant: todas las funciones de `packages/db/domain/documentDesigns.ts` llevan `tenantId` en el `where` (L97, 109, 119, 142, 195, 222-223, 233, 246, 260, 265, 275, 284-294, 321, 356, 368, 379); ajeno = inexistente; `ownedAssetIds` (L139) + FK compuesta como segunda barrera; `savePlanPdf` (nutritionPlans.ts) con FK `(pdfDesignId, tenantId)`.
  - Bot: `apps/bot` sin cambios y sin referencias a `document-design`/`documentDesigns`/zod; `domain/index.ts` no reexporta `documentDesigns`; `getPlanPdfDesignInfo` consulta el predeterminado sin importar el contrato, así el bot no carga zod. El cliente usa el subpath `core/document-design/text` (sin zod).
  - Dormido en producción: `generatePlanPdf` (plan-pdf-generation.ts L48) sin predeterminado cae al camino legacy con las mismas entradas de antes; `savePlanPdf(design: null)`. Sin diseños, la tarjeta del plan no muestra nada nuevo (`plan-pdf-design.tsx` L21 devuelve null).
  - Si el diseño falla al renderizar, no se llama a `savePlanPdf` (L73-78) y `sendPlanWhatsAppAction` no encola (actions.ts, test que lo cubre).
  - El diseño usado sale siempre del servidor (tenant de la sesión); ninguna acción recibe `designId`.
  - Sin 032a-2: no hay galería, editor, rutas `/plantillas/disenos`, ni dnd-kit. Sin `console.log`/TODO de debug (solo `console.error` sin PII, según §7.6).
  - Archivos de Leo: cambios mínimos (`plan-pdf.tsx`: solo usa `plan-pdf-text.ts`, salida idéntica con `plan-pdf.test.tsx` verde; `actions.ts`: reemplaza `buildAndSavePdf`; `plan-detail.tsx`: 1 consulta + 1 prop; `plan-pdf-actions.tsx`: prop opcional `design`, botón "Generar con Clásico"); lo nuevo vive en archivos propios.
- C4: [x] typecheck y tests propios verdes; core con tests vitest (contract, migrate, catalog, helpers, image); hay tests de render real de PDF (`render-plan-design.test.tsx`, `render-samples.test.tsx`) y probe en Postgres descartable (`test:design-tenants`, según impl; no lo re-ejecuté).
- C5: [x] `progress/impl_HU-032a-1.md` existe y es consistente con el diff; no hay scripts sueltos; el impl declara que no se escribió en la base de desarrollo salvo aplicar migraciones con backup.

## Cambios requeridos
Ninguno.

## Dudas (no bloqueantes)
- Pendiente fuera del agente: la medición en el VPS (A7.2, umbral p95 ≤ 2,5 s para el plan largo); la corre Joel. Los tiempos locales dentro de vitest (2–3 s) no son representativos. Conviene registrarlo antes de aceptar el ADR-032-001 definitivamente.
- El link "Cambiar" apunta a `/plantillas/disenos`, que existe recién en 032a-2; no se ve en producción mientras no haya predeterminado. Aceptable, pero 032a-2 debe mergearse junto o poco después.
- La generación legacy ahora pasa por `runPdfRender` (1 concurrente, 4 en espera, 20 s): según §7.5, pero es un cambio de comportamiento bajo carga (puede devolver "busy") en el camino legacy.
- No volví a ejecutar el probe de dos consultorios ni la migración en un Postgres descartable; me apoyé en la lectura del SQL contra §4.2 y en el reporte del impl.
