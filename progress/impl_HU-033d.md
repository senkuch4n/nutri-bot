# impl HU-033 · entrega 025d: acceso de soporte de plataforma (`SupportGrant`)

**Estado:** done
**Worktree:** `/Users/joelmiguelserrudo/Projects/Nutri-Bot-HU033d`
**Rama:** `feat/HU-033-025d-soporte`. No hice rebase ni push. Hay 18 commits sobre `7b5161f`: 52 archivos, +2703/−131.
**Spec:** `Refactorizaciones/autenticacion-permisos-tenant.md` §16, con Q1–Q7 aceptadas.
**Skills:** usé `skills/migracion-prisma.md` y, para la UI, `ui-ux-pro-max`, `ui-styling` y `web-design-guidelines` (este último como autochequeo).

## Commits (uno por ítem del checklist 16.10)

| Commit | Ítem |
|---|---|
| 5de12fd | core: rama de soporte en `decideTenantAccess`. Se borró el test de 025a "hechos de plataforma sin membresía". |
| 7ff6b94 | core: `supportGrantWindow`, `validateSupportReason`, `auditPath`, `SUPPORT_BLOCKED_PATH_PREFIXES`, `isSupportBlockedPath`, `decideSupportRequest` y `MUTATING_GET_PATHS` (suma el callback de Google Calendar) |
| 6e537d8 | core: textos de soporte, `SUPPORT_TEXT`, `formatSupportUntil` |
| b9719ff | db: schema y migración `20261129174833_platform_support_access` |
| db101f6 | db: `loadAccessFacts` con operador y permisos, `recordSupportRequest`, `listActiveSupportGrants` |
| 13c46eb | db: `createOrResumeTenantOnboarding` rechaza a los operadores activos |
| f22c084 | db: script `tenant-access.ts`. Suma `optional` en `FLAGS` y 6 subcomandos. Cambia `grant`, `pending` y `forget-pending`, y suma el lock de las 4 tablas. |
| 5cfc600 | db: `test-support-access.sh`, `support-access.integration.ts` y `test:support-access` |
| d34605c | web: `onboarding-access-adapter.ts` (16.5.5) |
| ef2b36f | web: `tenant-context.ts` audita los rechazos de soporte y suma `requireMemberContext`. `guard-coverage` suma `ACTION_GUARDS` y la regla (d). |
| 7011676 | web: `asistente/actions.ts` pasa a `"write"` (Δ9) |
| 715517f | web: `middleware.ts` (16.6.1) |
| f330d2a | web: `inicio/actions.ts` (Δ5 a) |
| 541bc65 | web: firma. Toca `signature-actions` (`requireMemberContext`), `professional-pdf`, `design-branding`, `SignatureForm hiddenInSupport` y una barrera nueva en `/api/professional/signature`. |
| 21f6301 | web: `findTenantProfessionalSummary` + `timezone`, `getSupportBannerData`, `SupportModeBanner` + `SupportDeniedNotice`, los layouts `(panel)` y `(suscripcion)`, y `PanelShell` |
| 61207ac | web: Ajustes → Equipo con `listActiveSupportGrants` |
| da0e890 | web: la franja no desborda en pantallas angostas (salió del autochequeo de `web-design-guidelines`) |
| 0c5b064 | docs: `deploy/README.md`, fase 5 |

## Archivos

**Nuevos**
- `packages/db/prisma/migrations/20261129174833_platform_support_access/migration.sql`
- `packages/db/scripts/test-support-access.sh`
- `packages/db/scripts/support-access.integration.ts`
- `apps/web/src/components/shell/support-mode-banner.tsx` (+ `.test.tsx`)
- `apps/web/src/components/shell/support-denied-notice.tsx`
- `apps/web/src/lib/professional-pdf.test.ts`
- `apps/web/src/app/(panel)/ajustes/signature-form.test.tsx`
- `apps/web/src/app/(panel)/ajustes/team-section.test.tsx`

**Modificados**
- core: `tenant-access.ts`, `access-text.ts` (+ tests)
- db:
  - `prisma/schema.prisma`, `package.json`
  - `domain/tenantAccess.ts`, `domain/tenantOnboarding.ts`, `domain/tenantScope.ts` (+ tests)
  - `scripts/tenant-access.ts` (+ test)
- web:
  - `lib/`: `onboarding-access-adapter.ts`, `tenant-context.ts`, `shell.ts`, `professional-pdf.ts`, `document-design/design-branding.ts`
  - `middleware.ts`, `guard-coverage.test.ts`
  - `app/inicio/actions.ts`, `app/(panel)/asistente/actions.ts`
  - `app/(panel)/ajustes/`: `signature-actions.ts`, `signature-form.tsx`, `page.tsx`, `team-section.tsx`
  - `app/api/professional/signature/route.ts`
  - `app/(panel)/layout.tsx`, `app/(suscripcion)/layout.tsx`
  - `components/shell/panel-shell.tsx`, `components/shell/sidebar-layout.css`
  - los tests de cada uno
- `deploy/README.md`
- bot: sin cambios.

## Migración

- **Respaldo:** antes de aplicar hice `pg_dump -Fc` de la base de desarrollo. Está en `/private/tmp/claude-501/-Users-joelmiguelserrudo-Projects-Nutri-Bot/a371f6e4-4187-4970-bc7b-91b3ba1822ca/scratchpad/nutribot-pre-025d.dump` (4,1 MB, 53 tablas con datos).
- **Creación:** `prisma migrate dev --create-only --name platform_support_access`. El SQL generado tiene 4 `CREATE TYPE`, 3 `CREATE TABLE`, índices, el unique `(id, tenantId)` y las FKs `RESTRICT/CASCADE`. No tiene ningún `DROP` ni ningún `ALTER` de tablas existentes, salvo las FKs nuevas.
- **Bloque a mano:** agregué al final el bloque SQL de §16.4 tal cual: CHECKs, forma del evento, `path_check`, FK compuesta y triggers append-only y revoke-only.
- **Aplicación:** con `npm run db:migrate` (`prisma migrate dev`). La migración se aplicó y quedó registrada, pero después `migrate dev` se quedó pidiendo el nombre de una migración nueva. Era la FK compuesta (ver la decisión 1). Corté el proceso sin crear nada; no hubo reset ni drift.
- **Estado final:**
  - `prisma migrate status`: "48 migrations found… Database schema is up to date!".
  - `migrate diff --from-schema-datasource … --to-schema-datamodel` (solo lectura contra la base de desarrollo, sin shadow): "This is an empty migration."
  - La base de desarrollo tiene 0 filas en las 3 tablas nuevas. Ninguna prueba escribió en ella: todas las escrituras de prueba fueron en Postgres descartable.

## Verificación (desde el worktree)

| Comando | Resultado observado |
|---|---|
| `npm ci` | exit 0 |
| `npm run db:generate` | "Generated Prisma Client (v5.22.0)" |
| `npm run typecheck` | exit 0 (core, db, bot y web) |
| `npm run test` | exit 0. Test Files: 290 passed, 2 skipped. Tests: 5038 passed, 2 skipped. |
| `npm run build --workspace apps/web` | exit 0, "Compiled successfully" |
| `bash packages/db/scripts/test-support-access.sh` | exit 0: 20 pass, 0 fail, "test-support-access: OK" |
| `bash packages/db/scripts/test-tenant-access.sh` | exit 0: 12 pass, 0 fail, OK |
| `bash packages/db/scripts/test-tenant-isolation.sh` | exit 0: 13 + 14 pass, 0 fail, OK |
| `bash packages/db/scripts/test-tenant-onboarding.sh` | exit 0: 8 pass, 0 fail |
| `prisma migrate status` | up to date (48) |
| `./ops/harness/verify.sh` | exit 0, "Arnés OK". Salteó el typecheck porque no había cambios sin commitear; lo corrí aparte, ver arriba. |

**Qué cubre `test-support-access.sh`:**
- Upgrade con datos previos e instalación desde cero.
- Compara triggers y constraints esperados.
- `prisma migrate diff --from-url <base fresca descartable> --to-schema-datamodel --exit-code` = 0: el schema describe exactamente la base migrada.
- Las 20 pruebas de integración de §16.9.4. Incluyen las 5 invariantes, los `42501` de UPDATE/DELETE/TRUNCATE y cada CHECK y FK.

No quedaron contenedores del probe (`docker ps -a | grep hu025` = 0).

## Contrato compartido (16.5): firmas confirmadas

- **core:** coinciden exactamente con la SDD:
  - `decideTenantAccess`, `SUPPORT_GRANT_DEFAULT_HOURS`, `SUPPORT_GRANT_MAX_HOURS`, `supportGrantWindow`, `validateSupportReason`, `auditPath`
  - `SUPPORT_BLOCKED_PATH_PREFIXES`, `isSupportBlockedPath`, `SupportRequestKind`, `decideSupportRequest`
  - `ACCESS_TEXT.supportNoGrantTitle/Body`, `SUPPORT_TEXT`, `formatSupportUntil`
- **db:** también coinciden:
  - `loadAccessFacts(userId, now, db?)`; `AccessFactsClient` sigue siendo `Pick<TransactionClient, "user">`.
  - `SupportAuditClient`, `recordSupportRequest(p, db?) → Promise<boolean>`, `listActiveSupportGrants(tenantId, now, db?)`.
  - `createOrResumeTenantOnboarding`, con la firma sin cambios.
- **web:** también coinciden:
  - `requireTenantContext(mode?)`, `requireOwnerContext()`, `requireMemberContext(mode?)`.
  - `TenantAccessError("blocked_in_support")`, que ya existía como código.
  - `loadProfessionalPdfBranding(t: TenantRef & { access?: AccessGrant })`.
- **Diferencia mínima:** `getSupportBannerData(ctx)` devuelve `… | null`; `null` = contexto que no es de soporte, para no tirar desde un layout.
- **Nombres nuevos fuera del contrato:**
  - `SupportGrantView` (prop de `TeamSection`).
  - `PanelShell` prop `supportBanner`.
  - En el schema, la relación `grantTenant`/`auditEventsInTenant` (ver la decisión 1).

## Decisiones no obvias

1. **FK compuesta modelada en Prisma.**
   - **El problema:** la SDD asumía que Prisma no borra en migraciones futuras lo que no modela. Es cierto para CHECKs y triggers, pero **no para FKs**. Con la FK compuesta solo en SQL, `migrate diff` proponía `DROP CONSTRAINT "PlatformAuditEvent_grant_tenant_fkey"`, y `migrate dev` lo pedía como migración nueva.
   - **La solución:** la modelé como una segunda relación con nombre: `grantTenant SupportGrant? @relation("PlatformAuditEventGrantTenant", fields: [grantId, tenantId], references: [id, tenantId], onDelete: Restrict, onUpdate: Restrict, map: "PlatformAuditEvent_grant_tenant_fkey")`, con su inversa `auditEventsInTenant`. La relación `grant` y el SQL quedan iguales. Con esto el diff da vacío; el probe lo verifica sobre una base fresca.
2. **Reloj de la base en el script.** `tenant-access.ts` usa el `now()` de la transacción como `now`, el mismo reloj de los defaults y los CHECK. Así `startsAt`/`createdAt` y `revokedAt >= createdAt` no dependen de la diferencia de reloj entre la máquina y Docker.
3. **El dry-run de `support-grant`** imprime `dry-run grant=- tenant=… mode=… expiresAt=…`; con `--apply`, `applied grant=<id> …`.
   - Mensajes fijos que no estaban en la tabla de la SDD: `User is not an active operator.`, `Grant not found.`, `Grant already revoked.`, `Invalid mode.`, `Invalid grant id.`, `Invalid since.`.
   - `forget-pending` rechaza a cualquier operador, también a uno revocado: `PlatformOperator` tiene FK RESTRICT sobre `User`.
4. **Firma en los PDF con diseño (HU-032a).** Además de `loadProfessionalPdfBranding`, apliqué la misma regla de Q5 a `loadDesignBranding` (`lib/document-design/design-branding.ts`). Ese camino llegó después de la SDD y también dibuja la firma.
5. **Segunda barrera en `/api/professional/signature`:** un contexto de soporte recibe `403 blocked_in_support`. El middleware ya lo corta; esto es defensa en profundidad.
6. **Acciones de firma con soporte:** devuelven `SUPPORT_TEXT.blockedDenied` en vez de "sesión vencida". Cualquier otro error sigue como antes.
7. **Franja de soporte.** `PanelShell` acepta `supportBanner`. Con franja, el shell va en un marco `h-dvh` debajo de ella, para que la sidebar (desktop, `height: 100dvh`) y la topbar sticky (celular) no la tapen. Sin franja, el HTML de los miembros no cambia. La franja también aparece en `(suscripcion)/layout.tsx` para un soporte operativo, porque esa pantalla usa el mismo `PanelShell`.
   - Como efecto, el layout de suscripción ahora llama a `getTenantAccess()` (cacheado) también cuando el consultorio opera; ajusté su test.
8. **Regla (d) de guard-coverage:** usa la clave `archivo#función` y verifica las dos direcciones: no hay llamadas `"read"` fuera de la lista ni entradas viejas en ella. Los nombres reales que reemplazan a los que la SDD dejó sin nombre: `getRescheduleSlotsAction` y `getRecipePreviewAction`.
9. **Test de `inicio/actions` ajustado.** Dos tests suponían que `resolve()` devolvía siempre `operational`/`onboarding`, también antes del alta. Ahora la primera llamada devuelve `no_membership`, porque Δ5 (a) rechaza el alta en cualquier otro estado.
10. **`.env`:** lo copié al worktree (está ignorado por git) para generar y migrar, y lo borré al terminar.

## Observaciones fuera de alcance (no las cambié)

- **Reenvío de planes por WhatsApp:** `sendPlanWhatsAppAction` (plan → WhatsApp al paciente) usa `requireTenantContext` en modo escritura. Un soporte `READ_WRITE` podría encolar un `OutboundMessage` al paciente. C2 en la SDD solo veda `/ajustes/whatsapp`. Si "nunca WhatsApp" incluye enviar a pacientes, hace falta una tarea que pase esas acciones a `requireMemberContext`.
- **Refresh de la suscripción:** `requireSubscriptionReadContext` (refresh de `/ajustes/suscripcion`) deja pasar a un soporte operativo, aunque sea `READ_ONLY`. Si el refresh escribe (sincroniza con Mercado Pago), no queda cubierto por `READ_ONLY`.

## Bloqueos

Ninguno.

## Reintento 1 (review de Leo en #108)

**Rebase sobre `origin/develop`** (24 commits). Dos conflictos, resueltos preservando ambos lados; no se tocó `schema.prisma` ni la migración `20261129174833_platform_support_access` (sin migraciones nuevas).
- `apps/web/src/lib/onboarding-access-adapter.ts`: develop extrajo la decisión a helpers de `@nutri-bot/core` (`decidePreClinicOnboardingAccess` deniega todo lo que no es `member`). Se mantuvo la rama de soporte (025d: entra solo a un consultorio con alta completa y suscripción que permite operar) **antes** del helper, que sigue decidiendo para miembros.
- `apps/web/src/app/inicio/actions.ts`: se tomó la versión de develop (switch por `current.kind`; solo `denied/no_membership` crea consultorio, el resto redirige sin llamar a `submit`). Ya cubre la garantía 025d (soporte/miembro nunca crean consultorio). El test "Δ5 a" se adaptó: ahora verifica que `submit` y `revalidatePath` nunca se llaman (en vez del error genérico, que develop reemplazó por redirect).

**Bloqueante (C2/Q5).** `.../antropometria/informe/pdf/route.ts`: después del 404 de consulta ajena y antes de leer el PDF, si `ctx.access?.kind === "support"` (READ_ONLY y READ_WRITE) responde `403` con `private, no-store` y sin bytes. No hay variante sin firma confiable, así que se bloquea la descarga. El filtro de `loadProfessionalPdfBranding` queda y solo cubre generación.
**No bloqueante.** `SubscriptionContext` gana `supportMode?: "READ_ONLY"|"READ_WRITE"|null` (de `getSubscriptionAccess`, reusando `ctx.access`); `refreshSubscriptionAction` devuelve `{status:null, authorized:false}` sin invocar `refreshTenantSubscription` cuando es `READ_ONLY`. READ_WRITE sigue sincronizando (desvío menor: Leo mencionó solo READ_ONLY).

**Tests nuevos (RED observado antes de implementar):** route.test.ts (PDF firmado preexistente: 403 x2 modos sin bytes ni llamada a `getAnthropometricReportPdf`; miembro 200 `application/pdf` con bytes originales; soporte + consulta ajena 404); actions.test.ts de suscripción (READ_ONLY no invoca refresh). Ajustes: `tenant-context.test.ts` (`supportMode: null`), `inicio/actions.test.ts`.

**Verificación:** `npm install` en el worktree (faltaba `@dnd-kit` de HU-032 en node_modules; sin cambios al lockfile). `npm run typecheck` OK; `npm run test`: 295 archivos / 5181 tests passed (2 skipped); `./ops/harness/verify.sh`: "Arnés OK".

## Renombre de la migración (orquestador, 2026-12-05)
`20261129174833_platform_support_access` → `20261205170000_platform_support_access`, mismo SQL. Motivo: la HU-034 (#112) mergeó `20261205162000_agenda_absences`, ya aplicada en producción; regla de AGENTS.md (el segundo regenera). En la base de dev se actualizó el nombre en `_prisma_migrations` (respaldo previo en `~/backups/`).
