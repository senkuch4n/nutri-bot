#!/usr/bin/env bash
# HU-025 / 025d (16.9.4): probe de platform_support_access, acceso de soporte y scripts/tenant-access.ts.
# Solo Postgres descartable: contenedor y red propios, tmpfs, puerto 127.0.0.1 aleatorio, password aleatoria,
# copia del schema fuera del repo. Nunca carga el .env del repo ni toca la base de desarrollo.
# Usa el contexto de Docker del entorno (`docker` a secas, o DOCKER_HOST/DOCKER_CONTEXT si están definidos).
set -euo pipefail
umask 077

root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
source_schema="$root/packages/db/prisma"
prisma_cli="$root/node_modules/.bin/prisma"
tsx_cli="$root/node_modules/.bin/tsx"
[[ -x $prisma_cli && -x $tsx_cli ]] || { echo 'Local prisma and tsx CLIs are required (npm install).' >&2; exit 2; }
docker info >/dev/null 2>&1 || { echo 'Docker is not available in this environment.' >&2; exit 3; }
docker image inspect postgres:16-alpine >/dev/null 2>&1 ||
  { echo 'Image postgres:16-alpine is not present locally (this probe never pulls).' >&2; exit 3; }

new_migration=$(cd "$source_schema/migrations" && ls -d *_platform_support_access 2>/dev/null | head -n 1)
[[ -n $new_migration ]] || { echo 'Migration *_platform_support_access not found.' >&2; exit 2; }

scratch=$(mktemp -d "${TMPDIR:-/tmp}/hu025d-support-access.XXXXXXXXXX")
name="hu025d-support-access-$(openssl rand -hex 6)"
container= network=
cleanup() {
  if [[ -n $container ]]; then docker stop -t 1 "$container" >/dev/null 2>&1 || true; fi
  if [[ -n $network ]]; then docker network rm "$network" >/dev/null 2>&1 || true; fi
  rm -rf -- "$scratch"
}
trap cleanup EXIT

mkdir -p "$scratch"/{home,tmp,prisma/migrations}
cp "$source_schema/schema.prisma" "$scratch/prisma/"
cp "$source_schema/migrations/migration_lock.toml" "$scratch/prisma/migrations/"
for path in "$source_schema"/migrations/*/; do
  [[ $(basename "$path") == "$new_migration" ]] || cp -R "${path%/}" "$scratch/prisma/migrations/"
done
cd "$scratch"

network=$(docker network create --label "hu025d.support-access=$name" "$name")
pass=$(openssl rand -hex 18)
container=$(docker run --pull never --rm -d --name "$name" --network "$network" --label "hu025d.support-access=$name" \
  --tmpfs /var/lib/postgresql/data:rw -e POSTGRES_PASSWORD="$pass" -e POSTGRES_DB=support_access \
  -p 127.0.0.1::5432 postgres:16-alpine)
for attempt in $(seq 1 60); do
  docker exec "$container" pg_isready -h 127.0.0.1 -U postgres -d support_access >/dev/null 2>&1 && break
  [[ $attempt != 60 ]] || { echo 'Disposable PostgreSQL did not start.' >&2; exit 2; }
  sleep 0.2
done
binding=$(docker port "$container" 5432/tcp | head -n 1)
[[ $binding =~ ^127\.0\.0\.1:[0-9]+$ ]] || { echo 'Unexpected port binding.' >&2; exit 2; }

unset DIRECT_URL SHADOW_DATABASE_URL
export DATABASE_URL="postgresql://postgres:$pass@$binding/support_access"
# Toda escritura exige una URL descartable de este probe.
[[ $DATABASE_URL =~ ^postgresql://postgres:[a-f0-9]{36}@127\.0\.0\.1:[0-9]+/support_access$ ]] || exit 2

prisma() {
  env -u NODE_OPTIONS HOME="$scratch/home" TMPDIR="$scratch/tmp" NO_UPDATE_NOTIFIER=1 \
    PRISMA_HIDE_UPDATE_MESSAGE=1 "$prisma_cli" migrate deploy --schema "$scratch/prisma/schema.prisma" >/dev/null
}
psql_db() { docker exec -i "$container" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d "$1"; }

echo '1/4 upgrade: migraciones previas + fixture'
prisma
psql_db support_access <<'SQL'
-- Desde cero no hay profesional, así que la fundación no creó legacy-agenda: se la agrega acá.
INSERT INTO "Professional" (id, name, email, "tenantId", "updatedAt")
  VALUES (1, 'Prof Legacy', 'legacy-prof@example.test', 'legacy-tenant', now());
INSERT INTO "Agenda" (id, "tenantId", "professionalId", "isPrimary") VALUES ('legacy-agenda', 'legacy-tenant', 1, true);
INSERT INTO "Tenant" (id) VALUES ('tenant-b'), ('tenant-no-agenda');
INSERT INTO "Professional" (id, name, email, "tenantId", "updatedAt")
  VALUES (2, 'Prof B', 'b-prof@example.test', 'tenant-b', now());
INSERT INTO "Agenda" (id, "tenantId", "professionalId", "isPrimary") VALUES ('agenda-b', 'tenant-b', 2, true);
INSERT INTO "User" (id, email, "googleSubject", "lastSignInAt") VALUES
  ('owner-legacy', 'owner-legacy@example.test', '100000000000000000001', now()),
  ('owner-b', 'owner-b@example.test', '100000000000000000002', now()),
  ('op', 'op@arzium.test', '100000000000000000003', now()),
  ('op2', 'op2@arzium.test', '100000000000000000004', now()),
  ('staff', 'staff@example.test', '100000000000000000005', now()),
  ('unlinked', 'unlinked@example.test', NULL, NULL);
INSERT INTO "TenantMembership" ("tenantId", "userId", role) VALUES
  ('legacy-tenant', 'owner-legacy', 'OWNER'), ('tenant-b', 'owner-b', 'OWNER'), ('legacy-tenant', 'staff', 'STAFF');
SQL

echo "2/4 upgrade: aplica $new_migration"
cp -R "$source_schema/migrations/$new_migration" "$scratch/prisma/migrations/"
prisma

echo '3/4 instalación desde cero (todas las migraciones) y schema sin diferencias'
psql_db support_access <<<'CREATE DATABASE fresh;'
DATABASE_URL="postgresql://postgres:$pass@$binding/fresh" prisma
fresh_objects=$(docker exec "$container" psql -X -At -U postgres -d fresh -c "SELECT (SELECT string_agg(tgname, ',' ORDER BY tgname) FROM pg_trigger WHERE NOT tgisinternal AND tgrelid IN ('\"SupportGrant\"'::regclass, '\"PlatformAuditEvent\"'::regclass)) || '|' || (SELECT string_agg(conname, ',' ORDER BY conname) FROM pg_constraint WHERE contype IN ('c','f') AND conrelid IN ('\"SupportGrant\"'::regclass, '\"PlatformAuditEvent\"'::regclass, '\"PlatformOperator\"'::regclass))")
expected_objects='PlatformAuditEvent_no_truncate,PlatformAuditEvent_no_update_delete,SupportGrant_no_truncate,SupportGrant_revoke_only|PlatformAuditEvent_actorUserId_fkey,PlatformAuditEvent_grantId_fkey,PlatformAuditEvent_grant_tenant_fkey,PlatformAuditEvent_path_check,PlatformAuditEvent_shape_check,PlatformAuditEvent_tenantId_fkey,PlatformOperator_revoked_check,PlatformOperator_userId_fkey,SupportGrant_reason_check,SupportGrant_revoked_check,SupportGrant_starts_check,SupportGrant_tenantId_fkey,SupportGrant_userId_fkey,SupportGrant_window_check'
[[ $fresh_objects == "$expected_objects" ]] || { echo "Fresh install objects mismatch: $fresh_objects" >&2; exit 1; }
# El schema.prisma describe exactamente la base migrada (incluida la FK compuesta): una migración futura no la borra.
schema_diff=$(env -u NODE_OPTIONS HOME="$scratch/home" TMPDIR="$scratch/tmp" NO_UPDATE_NOTIFIER=1 PRISMA_HIDE_UPDATE_MESSAGE=1 \
  "$prisma_cli" migrate diff --from-url "postgresql://postgres:$pass@$binding/fresh" \
  --to-schema-datamodel "$scratch/prisma/schema.prisma" --exit-code >/dev/null 2>&1; echo $?)
[[ $schema_diff == 0 ]] || { echo "schema.prisma differs from the migrated database (exit $schema_diff)." >&2; exit 1; }

echo '4/4 integración (soporte de plataforma + tenant-access)'
cd "$root/packages/db"
SUPPORT_ACCESS_DISPOSABLE=1 VITEST= env -u NODE_OPTIONS HOME="$scratch/home" \
  "$tsx_cli" --test "$root/packages/db/scripts/support-access.integration.ts"
echo 'test-support-access: OK'
