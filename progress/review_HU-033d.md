# Review — HU-033d (025d · acceso de soporte con SupportGrant)

**Veredicto:** APPROVED (aprobada)

Rango revisado: `5de12fd`..`0c5b064` (`git diff origin/develop...HEAD`). Spec: `Refactorizaciones/autenticacion-permisos-tenant.md` §16, con Q1–Q7 aceptadas.

## Verificación propia (desde el worktree)
- `npm run typecheck`: exit 0 (core, db, bot y web).
- `npm run test`: exit 0. 290 archivos y 5038 tests pasan, 2 salteados. Coincide con el reporte.
- `./ops/harness/verify.sh`: exit 0, "Arnés OK".
- `bash packages/db/scripts/test-support-access.sh`: exit 0, 20 pass, 0 fail. Incluye "instalación desde cero y schema sin diferencias".
  - No quedan contenedores del probe: `docker ps -a` no muestra ninguno `hu025`.
  - No toqué la base de desarrollo ni mandé WhatsApp.
- `git status` del worktree: limpio.

## Checkpoints
- C1: [x] `verify.sh` en 0. El diff solo toca `backlog/HU-033.json` (HU propia).
- C2: [x] `docs/hu-autenticacion-permisos-tenant.md` y la SDD §16 existen. Las firmas del diff coinciden con 16.5 (núcleo, db y web). La diferencia `getSupportBannerData(): … | null` está declarada y es inocua.
- C3: [x]
  - Lógica pura en core: `decideTenantAccess`, `decideSupportRequest`, `auditPath`, etc. Las operaciones de base están en `packages/db/domain`.
  - El bot compila: `apps/bot` no tiene cambios y su typecheck pasa.
  - Migración: ver el análisis abajo.
  - Las rutas nuevas quedan detrás del middleware. El portal no se toca.
  - Sin `console.log` de debug ni TODOs sueltos.
- C4: [x] typecheck y tests en verde. La lógica nueva de core tiene tests (`tenant-access.test.ts`, `access-text.test.ts`). Hay tests de middleware, tenant-context, adapter y PDF. El bot no se tocó. El PDF con firma tiene test (`professional-pdf.test.ts`).
- C5: [x] `progress/impl_HU-033d.md` existe. No hay datos de prueba ni scripts sueltos. El implementer informa 0 filas en las tablas nuevas de la base de desarrollo, y el probe usa una Postgres descartable.

## Migración `20261129174833_platform_support_access`
- Es aditiva: 4 `CREATE TYPE`, 3 `CREATE TABLE`, índices y FKs nuevas. No tiene `DROP` ni `ALTER` de tablas existentes, y no agrega `NOT NULL` sobre tablas con filas.
- El bloque a mano (`migration.sql` desde el comentario "invariantes que Prisma no modela") es idéntico a §16.4:
  - los 5 CHECK de ventana, inicio, motivo y revocación;
  - `shape_check` y `path_check`;
  - la FK compuesta `PlatformAuditEvent_grant_tenant_fkey` con `RESTRICT/RESTRICT`;
  - los triggers append-only (UPDATE, DELETE y TRUNCATE) con `42501`;
  - `support_grant_revoke_only` y `SupportGrant_no_truncate`.
- `schema.prisma` modela la FK compuesta con la relación `grantTenant`/`auditEventsInTenant` y `map: "PlatformAuditEvent_grant_tenant_fkey"`, `onUpdate: Restrict`. Una migración futura no la borra. El probe lo prueba con `prisma migrate diff` sobre una base fresca. Esto resuelve bien la decisión 1 del reporte.

## Foco de seguridad (verificado contra el código)
- **Sin grant vigente no entra:**
  - `loadAccessFacts` (`packages/db/domain/tenantAccess.ts`) filtra `revokedAt null`, `startsAt <= now`, `expiresAt > now`, operador no revocado, con `take 2`.
  - `decideTenantAccess` (`packages/core/src/tenant-access.ts`) devuelve `support_no_grant` con 0 grants y `support_multiple_grants` con más de 1.
  - Se vuelve a leer en cada request, con `new Date()` en el middleware y en `getTenantAccess`. Un grant vencido o revocado corta en el siguiente request.
- **No elige el tenant:** `tenantId` sale solo del grant leído en la base. No hay parámetro de request que lo determine. El `?soporte=` solo dispara un aviso de UI.
- **Consultorio que no opera:** `onboarding-access-adapter.ts` devuelve `tenant_not_enabled` si no hay alta completa o si `canOperate` es falso. Soporte nunca recibe `setup` ni `onboarding`.
- **`READ_ONLY` no escribe:**
  - El middleware (`decideSupportRequest`) rechaza con 403 las APIs y los métodos no-GET, y los GET mutantes (callbacks de Mercado Pago y Google Calendar).
  - `requireTenantContext("write")` rechaza las server actions con `read_only` y audita `DENIED_READ_ONLY`.
  - `guard-coverage` regla (d) cierra la lista de acciones `"read"`. Revisé `createOwnFoodAction`: no escribe.
  - El asistente de IA pasó a `"write"`.
- **Firma:**
  - Está bloqueada por prefijo en el middleware (`/api/professional/signature`), con segunda barrera en `route.ts`.
  - Las acciones usan `requireMemberContext` (`blocked_in_support`).
  - Los PDF omiten la imagen: `loadProfessionalPdfBranding` y `loadDesignBranding`.
  - `SignatureForm` recibe `hiddenInSupport`.
  - Nota: los PDF dependen de que el llamador pase el `TenantContext`, y el tipo `TenantRef` no lo fuerza. Hoy los dos llamadores lo pasan (`report-actions.ts:70`, `plan-pdf-generation.ts:52`). Va como seguimiento menor.
- **`/ajustes/whatsapp`:** `SUPPORT_BLOCKED_PATH_PREFIXES` coincide por segmento y vale en cualquier modo, para páginas y server actions. Además las acciones de esa carpeta usan `requireOwnerContext`, que rechaza a soporte (`ajustes/whatsapp/actions.ts:12,31`).
- **Mercado Pago, Google Calendar y Equipo:** siguen siendo owner-only y ahora auditan `DENIED_BLOCKED`.
- **Auditoría:**
  - El middleware registra cada request de soporte (`ALLOWED` y los dos `DENIED_*`) antes de decidir.
  - Si falla escribir, corta con 503 (falla cerrado, Q3).
  - El handler suma una fila `DENIED_*` en `requireTenantContext`, `requireOwnerContext` y `requireMemberContext`.
  - La tabla guarda solo ids, método, pathname sin query (`auditPath` y CHECK en la base) y resultado. El log no lleva path ni ids.
  - Es append-only por trigger. Los scripts auditan `OPERATOR_*` y `GRANT_*`.
- **Alta:** `inicio/actions.ts` solo permite un alta nueva si `current` es `denied/no_membership`. Además `createOrResumeTenantOnboarding` rechaza operadores activos. El alta de los miembros normales sigue funcionando (tests ajustados y en verde).
- **Miembros normales:** `PanelShell` sin franja renderiza el mismo árbol: `{shell}` sin marco extra. El middleware no cambia nada para miembros (`NextResponse.next()`).

## Los dos huecos que anotó el implementer: decisión
1. **`sendPlanWhatsAppAction` con soporte `READ_WRITE`: seguimiento, no cambio requerido.**
   - Cita: C2 (SDD §11, confirmada) veda "WhatsApp (**QR y vínculo**), Mercado Pago (conectar/desconectar), firma, Equipo". Eso es la configuración de la conexión, y está cubierto (`/ajustes/whatsapp`).
   - El envío de un plan es una escritura clínica que un `READ_WRITE` puede hacer. §16.4 dice que `READ_WRITE` es "explícito por permiso", y cada request queda auditada.
   - Ya hoy un `READ_WRITE` que crea o mueve turnos dispara avisos del bot al paciente. Es consistente con el modelo.
   - La frase "nunca WhatsApp" de §16.1 es un resumen; el texto normativo es C2.
   - Recomendación: tarea chica para pasar el envío por WhatsApp a `requireMemberContext`, si se quiere vetar también el envío a pacientes.
2. **`refreshSubscriptionAction` deja pasar a soporte `READ_ONLY`: seguimiento, no cambio requerido.**
   - Ninguna cláusula de la HU ni de la SDD lo nombra. §16.6.2 enumera los archivos que cambian y no lo incluye.
   - `refreshTenantSubscription` (`packages/db/domain/subscriptions.ts:1030`) es un sync idempotente con Mercado Pago. Tiene un throttle de 3 s y refleja la verdad externa, igual que el webhook. No cambia datos clínicos ni configuración, y el soporte no elige qué se escribe.
   - La acción pasa por el middleware (`ACTION`/`ALLOWED`), así que queda auditada. `start`, `continue` y `cancel` ya rechazan a soporte (`requireSubscriptionOwnerContext`).
   - Es una deriva menor respecto de la letra de Δ8 ("la barrera de escritura es `requireTenantContext('write')`"): este camino no pasa por la regla (d) de guard-coverage.
   - Recomendación: en `requireSubscriptionReadContext`, rechazar `access.kind === "support"` con `READ_ONLY`, o excluir soporte del refresh.

## Cambios requeridos
Ninguno.

## Dudas (no bloqueantes)
- `loadDesignBranding` y `loadProfessionalPdfBranding` aceptan `access?` como opcional. Un llamador futuro que pase solo un `TenantRef` mostraría la firma a soporte. Convendría un test de guard que lo verifique, o volver el parámetro obligatorio.
- Dos filas por server action rechazada en el handler (`ALLOWED` del middleware y `DENIED_*` del handler). Es lo que dice §16.5.6; el consumidor de la auditoría (HU-031) tiene que saberlo.
