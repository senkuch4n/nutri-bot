# impl HU-032a-1 · Contrato, modelo, dominio y render (NutriBot Studio)

Estado: **done** (ver "Pendientes" para lo que no corrió el agente). Este reporte queda sin commitear
(archivo del arnés: lo commitea el orquestador). Tiempo de la sesión del implementer: ≈ 1 h 10 min.
Worktree `/Users/joelmiguelserrudo/Projects/Nutri-Bot-HU032`, rama `feat/HU-032-nutribot-studio`
(sin rebase ni push). SDD: `Refactorizaciones/nutribot-studio.md` §2, §4–7, A8, checklist 032a-1.
Skills: `skills/migracion-prisma.md`, `skills/ui.txt`, `apple-design`, `ui-styling` y `web-design-guidelines`
(autochequeo de la tarjeta del plan). No se tocó nada de 032a-2 (galería, editor, vista previa).

## Commits (uno por tarea, conventional, sin atribución)

| Commit | Tarea |
|---|---|
| `c24578f` feat(core) | contrato v1 (Zod), Clásico, catálogo, helpers, imagen, textos + tests |
| `9e10c19` feat(db) | `schema.prisma` + migración `20261128191955_document_designs` |
| `ec9e301` feat(db) | `domain/documentDesigns.ts`, `media/design-image.ts`, `savePlanPdf(design?)`, `getPlanPdfDesignInfo` + tests |
| `14d5b91` test(db) | probe Postgres descartable `test:design-tenants` |
| `45f45e3` feat(web) | `plan-pdf-text.ts`, renderer react-pdf de diseños, fuentes OFL, cola de render + tests |
| `4f4f22c` feat(web) | `plan-pdf-generation.ts`, acciones del plan, tarjeta "Enviar al paciente" + tests |
| `267c41c` test(web) | mock de `getPlanPdfDesignInfo` en `food-policy.test.ts` (renderiza la página del plan) |

## Archivos

**packages/core**
- `package.json`: `exports["./document-design"]`, `exports["./document-design/text"]` (nuevo, ver decisiones), dependencia `zod` (`^3.25.76`, la que ya resolvía el lockfile; compatible con `^3.24.1`).
- `src/document-design/{contract,text,migrate,classic,catalog,helpers,image,index}.ts` + tests `{contract,migrate,catalog,helpers,image}.test.ts` y fixture `test-fixtures.test-data.ts`. No se reexporta desde `src/index.ts`.

**packages/db**
- `prisma/schema.prisma` (3 enums, 3 modelos, relaciones en `Tenant`, `pdfDesignId`/`pdfDesignRevision`/`pdfDesign` en `NutritionPlan`).
- `prisma/migrations/20261128191955_document_designs/migration.sql`.
- `domain/documentDesigns.ts` (+ `.test.ts`), subpath `./domain/documentDesigns` (no está en `domain/index.ts`).
- `domain/nutritionPlans.ts` (`savePlanPdf` con `design?`, `getPlanPdfDesignInfo`) y `domain/plans-tenant.test.ts` (2 tests nuevos).
- `media/design-image.ts` (+ `.test.ts` con sharp real), subpath `./media/design-image`.
- `scripts/test-document-designs-per-tenant.sh`, `scripts/document-designs-per-tenant.integration.ts`, script `test:design-tenants`, `tsconfig.json` (incluye el probe en el typecheck).

**apps/web**
- `src/lib/plan-pdf-text.ts` (+ test); `src/lib/plan-pdf.tsx` lo usa (salida idéntica: `plan-pdf.test.tsx` verde sin cambiar expectativas).
- `src/lib/document-design/{types.ts, pdf-fonts.ts, sample-plan.ts, pdf-blocks.tsx, render-plan-design.tsx, design-render-error.ts, design-branding.ts}` + `render-plan-design.test.tsx`, `render-samples.test.tsx`, `test-helpers.test-data.tsx`.
- `src/lib/pdf-render-queue.ts` (+ test), `src/lib/plan-pdf-generation.ts` (+ test).
- `public/fonts/{lora,nunito}-latin-{400,500,600}-normal.woff`, `merriweather-latin-{400,700}-normal.woff`, `OFL-{lora,nunito,merriweather}.txt` (@fontsource v5.3.0, OFL-1.1, bajados con `npm pack` en una carpeta temporal ya borrada; no se agregó dependencia).
- Archivos de Leo (HU-017e), cambio mínimo:
  - `planes/[planId]/actions.ts`: `buildAndSavePdf` se mudó a `plan-pdf-generation.ts`; `generatePlanPdfAction(planId, opts?)` y `sendPlanWhatsAppAction(planId, opts?)` devuelven `PlanPdfGenerationResult` (la segunda solo encola si `ok`).
  - `planes/[planId]/plan-pdf-actions.tsx`: prop opcional `design`, línea de diseño, aviso "El diseño cambió…", `FormError` + "Generar con Clásico" que repite la misma acción con `{ useLegacy: true }`.
  - `planes/[planId]/plan-detail.tsx` (no `page.tsx`: la página solo delega en `PlanDetail`, que es quien dibuja `PlanPdfActions`; así cubre la página y el modal): una llamada a `getPlanPdfDesignInfo` y el prop `design`.
  - Nuevos propios: `planes/[planId]/plan-pdf-design.tsx` (piezas presentacionales), `plan-pdf-design-view.ts` (+ test), `actions.test.ts`.
  - `plan-pdf.tsx`: solo usa `plan-pdf-text.ts`. `plantillas/page.tsx`: sin tocar (es de 032a-2).
- `src/lib/food-policy.test.ts`: +1 línea de mock (la página del plan ahora llama `getPlanPdfDesignInfo`).

**apps/bot**: sin cambios.

## Migración

`20261128191955_document_designs` — creada con `prisma migrate dev --create-only --name document_designs`
desde `packages/db` con el `.env` copiado al worktree (gitignored, no commiteado).

- SQL generado revisado: **solo aditivo** — 3 `CREATE TYPE`, 3 `CREATE TABLE`, índices, FK, `ALTER TABLE
  "NutritionPlan" ADD COLUMN "pdfDesignId" TEXT, ADD COLUMN "pdfDesignRevision" INTEGER` (nullable) y la FK
  compuesta `(pdfDesignId, tenantId) → DocumentDesign(id, tenantId)`. Ningún `DROP` ni `ALTER COLUMN`.
- Agregado a mano al final: el bloque de §4.2 tal cual (índice único parcial
  `DocumentDesign_default_per_tenant_kind_key` y 10 CHECK).
- Sin columnas `NOT NULL` nuevas en tablas con filas; sin backfill. Producción: `prisma migrate deploy`.
- Backup previo: `pg_dump -Fc` de la base de desarrollo en
  `/private/tmp/claude-501/-Users-joelmiguelserrudo-Projects-Nutri-Bot/a371f6e4-4187-4970-bc7b-91b3ba1822ca/scratchpad/nutribot-pre-032a-202611281616.dump` (4,1 MB).
- **Ojo:** la base de desarrollo no tenía aplicada `20261128132852_bot_status_auto_id` (HU-027, ya en
  `develop`). `migrate dev --create-only` la aplicó primero (es como lo haría cualquiera tras traer
  `develop`). Esa migración agrega `BotStatus.sessionKey` y hace `UPDATE "BotStatus" SET "sessionKey" =
  'legacy' WHERE "tenantId" = 'legacy-tenant'`. No hubo drift ni oferta de reset.
- Aplicada con `npm run db:migrate`; `npm run db:generate`; `prisma migrate status` → "Database schema is up to date!" (47 migraciones).
- `rebase origin/develop` no se hizo (instrucción del orquestador: la rama ya tenía mergeado `develop`, con 028c, 029b y HU-027).

## Verificación (resultado observado)

| Comando (desde la raíz del worktree) | Resultado |
|---|---|
| `npm run typecheck` | exit 0 en `core`, `db`, `bot` y `web` |
| `npx vitest run packages/core/src/document-design` | 5 archivos, 74 tests ✓ |
| `npx vitest run packages/db/domain/documentDesigns.test.ts packages/db/domain/plans-tenant.test.ts packages/db/media/design-image.test.ts` | 31 tests ✓ |
| `npx vitest run apps/web/src/lib/document-design` | 14 tests ✓ (`render-samples` se saltea sin la variable) |
| `npx vitest run apps/web/src/lib/pdf-render-queue.test.ts` / `plan-pdf-generation.test.ts` / `plan-pdf-text.test.ts` / `plan-pdf.test.tsx` | 4 / 5 / 4 / 8 ✓ |
| `npx vitest run "apps/web/src/app/(panel)/pacientes/[id]/planes/[planId]"` | 17 ✓ (incluye el `ai-actions.test.ts` existente) |
| `npm run test` (1ª corrida) | 1 falla: `food-policy.test.ts` (mock sin `getPlanPdfDesignInfo`); corregido en `267c41c` (23 ✓) |
| `npm run test` (2ª corrida, después de `267c41c`) | exit 0: 286 archivos ✓ (2 salteados), 4841 tests ✓ (2 salteados) |
| `npm run test:design-tenants --workspace packages/db` | exit 0. Postgres descartable (`postgres:16-alpine`, tmpfs, puerto aleatorio, sin `.env`): todas las migraciones en base vacía, 7/7 escenarios ✓ (aislamiento A/B, imagen ajena por dominio y por FK, plan de A con diseño de B rechazado con `pdfData` intacto, predeterminado único + CHECK de archivado + CHECK de nombre, conflicto, cuota 30 + reuso, imagen en uso), drift vacío |
| `prisma migrate status` | "Database schema is up to date!" |
| `./ops/harness/verify.sh` | exit 0, "Arnés OK" |
| `npm run build --workspace apps/web` | exit 0, "Compiled successfully in 3.0min" (standalone) |

Notas del probe: `prisma migrate diff --from-migrations … --shadow-database-url <dd_shadow descartable>` da
"empty migration" (Prisma 5 no compara índices parciales ni CHECK), así que además el script verifica en
`pg_indexes`/`pg_constraint` que el índice parcial (con `WHERE "isDefault"`) y los 10 CHECK existen.

### Muestras de PDF (14.2) y medición local (13.4 / A7.2)

`DESIGN_PDF_SAMPLES_DIR=<scratch> npx vitest run apps/web/src/lib/document-design/render-samples.test.tsx`
(con `cwd` = `apps/web` para usar las fuentes reales):

| Archivo | Páginas | Tamaño |
|---|---|---|
| `clasico-corto.pdf` (Clásico + `SAMPLE_PLAN_INPUT`) | 4 | A4 595.28 × 841.89 |
| `diseno-largo.pdf` (cabecera en cada página con fondo, logo, imagen, firma "No disponible", pie largo) | 29 | A4 |
| `legacy-largo.pdf` (`renderPlanPdf` con el plan largo) | 29 | A4 |

- `pdffonts diseno-largo.pdf`: Inter-Regular, Inter-Medium y Lora-SemiBold embebidas (no cae a Helvetica).
- `pdftotext`: "Paciente de ejemplo" seleccionable; títulos `Desayuno`/`Almuerzo`/`Cena` repetidos al cruzar página (P5).
- Rasterizado (`pdftoppm`) y revisado a ojo pág. 1–3: nada superpuesto ni recortado; Clásico ≈ legacy (barra de acento, regla de 2 pt, caja de totales), sin "NutriBot".

Tiempos y RSS (Mac Apple Silicon, Node v24.15.0, **dentro de vitest**, 4 corridas: fría y 3 calientes):

| Render | ms (fría, calientes) | Pico RSS |
|---|---|---|
| Clásico corto | 450, 264, 279, 347 | 432 MB |
| Diseño largo (29 pág.) | 3093, 2494, 2411, 2017 | 432 MB |
| Legacy largo (29 pág.) | 2394, 2154, 2487, 2112 | 400 MB |

RSS base del worker de vitest: 405 MB (el render suma ≈ 27 MB). Los tiempos dentro de vitest salen ≈ 3×
los del PoC con `tsx` (A3: 0,6–0,8 s); el legacy da lo mismo en el mismo entorno, así que la diferencia
es del entorno de test y no del renderer de diseños (el diseño largo cuesta ≈ lo mismo que el legacy). En
`render-plan-design.test.tsx` el plan largo tardó 2,9–4,4 s (con Helvetica). **Falta la medición del VPS
(A7.2, umbral p95 ≤ 2,5 s)**: la corre Joel en el contenedor de producción con el mismo test y
`DESIGN_PDF_SAMPLES_DIR` (escribe `medicion.json`).

## Decisiones no obvias

1. **`@nutri-bot/core/document-design/text`** (subpath extra, solo `text.ts`): la tarjeta del plan es un
   componente cliente; importar `DESIGN_TEXT` desde el índice metía `zod` en el bundle del cliente.
2. **`getPlanPdfDesignInfo`** lee el predeterminado con su propia consulta (sin `content`) en vez de llamar
   `getDefaultDocumentDesign`: `nutritionPlans.ts` está en `domain/index.ts`, que carga el bot, y no debe
   arrastrar zod ni el contrato. Mismo `where` (`tenantId, kind: "PLAN", isDefault, status: ACTIVE`).
3. **`createBlock(type, id, opts?: { assetId })`**: parámetro opcional extra. `image` sin `assetId` tira
   `document_design:image_needs_asset` (la SDD dice que la imagen se crea desde "Imágenes"); así el test
   "createBlock de cada tipo parsea" cubre también `image`.
4. **`generatePlanPdf` devuelve `patient: { phone, whatsappJid }`** (la SDD dice `{ phone }`):
   `sendPlanWhatsAppAction` necesita el JID para encolar. Las acciones lo quitan antes de responder al cliente.
5. **Espía de `renderToBuffer`**: `render-plan-design.tsx` llama `designPdfRenderer.renderToBuffer` (objeto
   exportado) para que el test lo espíe; `vi.mock` parcial de `@react-pdf/renderer` no era necesario.
6. **`maxLines`** del pie va en `style` (en react-pdf 4.9 es propiedad de estilo, no prop).
7. **`restoreDocumentDesign`** es idempotente sobre uno ya activo (`where: { id, tenantId }`); `not_found`
   solo si no existe en el consultorio.
8. **`saveDocumentDesign`** valida contenido y nombre antes de abrir la transacción (no cambia el
   resultado: inválido → `invalid` sin `updateMany`).
9. **Logo en el diseño**: ancho = alto del bloque × proporción real (leída del encabezado con
   `readImageDimensions`), en vez del cuadrado 40 × 40 `contain` del legacy.
10. **Tarjeta del plan**: el link "Cambiar" apunta a `/plantillas/disenos`, que existe recién en 032a-2. En
    producción no se ve (sin diseños, `current` es null).
11. **Log de fuentes**: si falta un `.woff` se escribe una vez `[design] fonts_missing families=…` (sección 15).

## Contrato compartido (SDD §5–7)

Las firmas coinciden con el contrato: `DOCUMENT_DESIGN_SCHEMA_VERSION`, `DOCUMENT_DESIGN_LIMITS`, tipos de
bloques y `DocumentDesignV1`/`DocumentDesignContent`, `DESIGN_TEXT`, `parseDocumentDesign`,
`parseDocumentDesignForSave`, `migrateDocumentDesign`, `DESIGN_MIGRATIONS`, `validateDesignName`,
`CLASSIC_DESIGN_ID`, `CLASSIC_PLAN_DESIGN`, `DESIGN_BLOCK_CATALOG`, `canPlaceBlock`, `createBlock`,
`blankPlanDesign`, los helpers de 5.6, el dominio de 6.1 (nombres, parámetros y códigos de error),
`savePlanPdf(t, planId, { data, fileName, design? })`, `getPlanPdfDesignInfo`, `normalizeDesignImage` /
`InvalidDesignImageError`, `DesignBranding`, `DesignedPlanPdfInput`, `DesignAssets`, `DesignedPlanDocument`,
`renderDesignedPlanPdf`, `loadDesignBranding`, `DesignRenderError` (4 razones), `PdfRenderBusyError`,
`PDF_RENDER_LIMITS`, `runPdfRender`, `PlanPdfGenerationResult`, `generatePlanPdf`, las acciones con `opts?` y
el prop `design` de 7.8. Las únicas extensiones (compatibles) son las de "Decisiones" 1, 3, 4 y 5.

## Datos de desarrollo y WhatsApp

- No se escribió ni borró nada de negocio en la base de desarrollo: los tests de dominio y web van
  mockeados y el probe usa un Postgres descartable propio. La única escritura en la base de desarrollo fue
  aplicar migraciones (la de HU-027 que faltaba y la de 032a), con backup previo.
- Ningún mensaje de WhatsApp; nada se encoló en `OutboundMessage` (el test de `sendPlanWhatsAppAction` mockea `enqueuePlanPdfMessage`).
- No quedaron scripts sueltos: la carpeta de fuentes temporal y los scratch se borraron. Las muestras de PDF
  están en el scratchpad de la sesión (fuera del repo).

## Pendientes / bloqueos

- Medición en el VPS (A7.2): manual, la corre Joel.
- `npm run build --workspace packages/core` (14.1) no existe: `packages/core` no tiene script `build`.
- `git rebase origin/develop` no se corrió (instrucción del orquestador).
